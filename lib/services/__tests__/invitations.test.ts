import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  acceptInvitation,
  createCompanyInvitation,
  hashInvitationToken,
  revokeCompanyInvitation,
  type InvitationDb,
  type InvitationRecord,
} from '../invitations';
import {
  canInviteRole,
  canManageBilling,
  canManageCompanySettings,
  canRemoveMember,
  sanitizeRelativeRedirect,
} from '@/lib/security/roles';

const COMP_A = '10000000-0000-4000-8000-00000000000a';
const COMP_B = '10000000-0000-4000-8000-00000000000b';
const USER_OWNER = '20000000-0000-4000-8000-000000000001';
const USER_INVITEE = '20000000-0000-4000-8000-000000000002';

function makeFakeInvitationDb(companyOverrides?: { isDemo?: boolean }): InvitationDb & {
  invitations: InvitationRecord[];
  members: { id: string; companyId: string; userId: string; role: 'OWNER' | 'ADMIN' | 'MEMBER' }[];
} {
  const invitations: InvitationRecord[] = [];
  const members: { id: string; companyId: string; userId: string; role: 'OWNER' | 'ADMIN' | 'MEMBER' }[] = [];

  const tx: InvitationDb = {
    companyInvitation: {
      findFirst: async (args) => {
        const where = args.where as { tokenHash?: string; id?: string; companyId?: string };
        const found = invitations.find(
          (i) =>
            (!where.tokenHash || i.tokenHash === where.tokenHash) &&
            (!where.id || i.id === where.id) &&
            (!where.companyId || i.companyId === where.companyId)
        );
        if (!found) return null;
        return {
          ...found,
          company: {
            id: found.companyId,
            name: found.companyId === COMP_A ? 'Acme Logistics' : 'Other Co',
            isDemo: companyOverrides?.isDemo ?? false,
            subscriptionStatus: 'PILOT',
          },
        };
      },
      findMany: async () => invitations,
      create: async (args) => {
        const d = args.data as Record<string, unknown>;
        const rec: InvitationRecord = {
          id: `30000000-0000-4000-8000-00000000000${invitations.length + 1}`,
          companyId: String(d.companyId),
          email: String(d.email),
          role: d.role as 'OWNER' | 'ADMIN' | 'MEMBER',
          tokenHash: String(d.tokenHash),
          tokenPreview: String(d.tokenPreview),
          status: 'PENDING',
          expiresAt: d.expiresAt as Date,
          acceptedAt: null,
          acceptedByUserId: null,
          revokedAt: null,
          invitedByUserId: (d.invitedByUserId as string) ?? null,
          invitedByEmail: (d.invitedByEmail as string) ?? null,
          accessRequestId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        invitations.push(rec);
        return rec;
      },
      updateMany: async (args) => {
        const where = args.where as {
          id?: string;
          companyId?: string;
          email?: string;
          status?: string;
          expiresAt?: { gt?: Date };
        };
        const data = args.data as Partial<InvitationRecord>;
        let count = 0;
        for (const inv of invitations) {
          if (where.id && inv.id !== where.id) continue;
          if (where.companyId && inv.companyId !== where.companyId) continue;
          if (where.email && inv.email !== where.email) continue;
          if (where.status && inv.status !== where.status) continue;
          if (where.expiresAt?.gt && inv.expiresAt.getTime() <= where.expiresAt.gt.getTime()) continue;
          Object.assign(inv, data, { updatedAt: new Date() });
          count++;
        }
        return { count };
      },
      update: async () => {
        throw new Error('Not needed');
      },
    },
    companyMember: {
      findFirst: async (args) => {
        const where = args.where as { companyId: string; userId: string };
        return (
          members.find((m) => m.companyId === where.companyId && m.userId === where.userId) ?? null
        );
      },
      create: async (args) => {
        const d = args.data as { companyId: string; userId: string; role: 'OWNER' | 'ADMIN' | 'MEMBER' };
        const rec = { id: `40000000-0000-4000-8000-00000000000${members.length + 1}`, ...d };
        members.push(rec);
        return rec;
      },
    },
    company: {
      findUnique: async () => ({ id: COMP_A, name: 'Acme Logistics' }),
      update: async () => ({}),
    },
    activityEvent: {
      createMany: async () => ({ count: 1 }),
    },
    $transaction: async (fn) => fn(tx),
  };

  return Object.assign(tx, { invitations, members });
}

describe('Sprint 20 — Invitations & Role Enforcement', () => {
  it('hashes raw tokens, binds to email + company + role, and enforces single-use acceptance', async () => {
    const db = makeFakeInvitationDb();
    const now = new Date('2026-11-26T10:00:00Z');

    const created = await createCompanyInvitation(db, {
      companyId: COMP_A,
      actorUserId: USER_OWNER,
      actorEmail: 'owner@acme.example',
      actorRole: 'OWNER',
      email: 'Dispatcher@Acme.Example',
      role: 'MEMBER',
      now,
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;

    const { rawToken, invitation } = created.data;
    assert.equal(invitation.email, 'dispatcher@acme.example');
    assert.equal(invitation.tokenHash, hashInvitationToken(rawToken));
    assert.notEqual(invitation.tokenHash, rawToken);

    // Wrong email cannot accept
    const wrongEmail = await acceptInvitation(db, {
      rawToken,
      userId: USER_INVITEE,
      userEmail: 'intruder@other.example',
      now,
    });
    assert.equal(wrongEmail.ok, false);
    if (!wrongEmail.ok) assert.equal(wrongEmail.code, 'EMAIL_MISMATCH');

    // Exact email succeeds and joins COMP_A as MEMBER
    const accepted = await acceptInvitation(db, {
      rawToken,
      userId: USER_INVITEE,
      userEmail: 'dispatcher@acme.example',
      now,
    });
    assert.equal(accepted.ok, true);
    if (accepted.ok) {
      assert.equal(accepted.data.companyId, COMP_A);
      assert.equal(accepted.data.role, 'MEMBER');
    }
    assert.equal(db.members.length, 1);

    // Second acceptance attempt is blocked (single-use)
    const replay = await acceptInvitation(db, {
      rawToken,
      userId: USER_INVITEE,
      userEmail: 'dispatcher@acme.example',
      now,
    });
    assert.equal(replay.ok, false);
    if (!replay.ok) assert.equal(replay.code, 'ALREADY_USED');
  });

  it('rejects expired invitations and cross-company revocation attempts', async () => {
    const db = makeFakeInvitationDb();
    const createdAt = new Date('2026-11-01T10:00:00Z');

    const created = await createCompanyInvitation(db, {
      companyId: COMP_A,
      actorUserId: USER_OWNER,
      actorEmail: 'owner@acme.example',
      actorRole: 'OWNER',
      email: 'alex@acme.example',
      role: 'MEMBER',
      now: createdAt,
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;

    // Cross-company revocation returns 404
    const crossRevoke = await revokeCompanyInvitation(db, {
      companyId: COMP_B,
      invitationId: created.data.invitation.id,
      actorUserId: USER_OWNER,
      actorEmail: 'attacker@other.example',
      actorRole: 'OWNER',
    });
    assert.equal(crossRevoke.ok, false);
    if (!crossRevoke.ok) assert.equal(crossRevoke.status, 404);

    // 10 days later (past 7-day TTL) fails as EXPIRED
    const expired = await acceptInvitation(db, {
      rawToken: created.data.rawToken,
      userId: USER_INVITEE,
      userEmail: 'alex@acme.example',
      now: new Date('2026-11-11T10:00:00Z'),
    });
    assert.equal(expired.ok, false);
    if (!expired.ok) assert.equal(expired.code, 'EXPIRED');
  });

  it('enforces OWNER/ADMIN/MEMBER authorization matrix and safe redirect checks', () => {
    assert.equal(canInviteRole('OWNER', 'OWNER'), false);
    assert.equal(canInviteRole('OWNER', 'ADMIN'), true);
    assert.equal(canInviteRole('OWNER', 'MEMBER'), true);
    assert.equal(canInviteRole('ADMIN', 'ADMIN'), false);
    assert.equal(canInviteRole('ADMIN', 'MEMBER'), true);
    assert.equal(canInviteRole('MEMBER', 'MEMBER'), false);

    assert.equal(canManageCompanySettings('MEMBER'), false);
    assert.equal(canManageCompanySettings('ADMIN'), true);
    assert.equal(canManageBilling('ADMIN'), false);
    assert.equal(canManageBilling('OWNER'), true);

    // Cannot remove self or last owner
    assert.equal(canRemoveMember('OWNER', USER_OWNER, 'OWNER', USER_OWNER, 1), false);
    assert.equal(canRemoveMember('ADMIN', USER_INVITEE, 'OWNER', USER_OWNER, 2), false);
    assert.equal(canRemoveMember('OWNER', USER_OWNER, 'MEMBER', USER_INVITEE, 1), true);

    // Open-redirect sanitization
    assert.equal(sanitizeRelativeRedirect('/invite/abc123'), '/invite/abc123');
    assert.equal(sanitizeRelativeRedirect('https://evil.example'), '/dashboard');
    assert.equal(sanitizeRelativeRedirect('//evil.example/phish'), '/dashboard');
    assert.equal(sanitizeRelativeRedirect('/\\evil.example'), '/dashboard');
  });
});

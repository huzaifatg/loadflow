import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  submitAccessRequest,
  reviewAccessRequest,
  validateAccessRequestInput,
  type AccessRequestDb,
  type AccessRequestRecord,
} from '../access-requests';
import { isPlatformAdminEmail } from '@/lib/security/platform-admin';
import { checkRateLimit, resetRateLimitStore } from '@/lib/security/rate-limit';

function makeFakeAccessRequestDb(initial: AccessRequestRecord[] = []): AccessRequestDb & {
  companiesCreated: Record<string, unknown>[];
  invitationsCreated: Record<string, unknown>[];
  requests: AccessRequestRecord[];
} {
  const requests = [...initial];
  const companiesCreated: Record<string, unknown>[] = [];
  const invitationsCreated: Record<string, unknown>[] = [];

  const tx: AccessRequestDb = {
    accessRequest: {
      findFirst: async (args) => {
        const where = args.where as { businessEmail?: string; status?: { in?: string[] } };
        return (
          requests.find(
            (r) =>
              r.businessEmail === where.businessEmail &&
              (!where.status?.in || where.status.in.includes(r.status))
          ) ?? null
        );
      },
      findUnique: async (args) => {
        const where = args.where as { id: string };
        return requests.find((r) => r.id === where.id) ?? null;
      },
      findMany: async () => requests,
      create: async (args) => {
        const data = args.data as Record<string, unknown>;
        const rec: AccessRequestRecord = {
          id: `10000000-0000-4000-8000-00000000000${requests.length + 1}`,
          fullName: String(data.fullName),
          businessEmail: String(data.businessEmail),
          companyName: String(data.companyName),
          jobRole: String(data.jobRole),
          fleetSize: String(data.fleetSize),
          planningMethod: String(data.planningMethod),
          message: (data.message as string | null) ?? null,
          status: 'PENDING',
          reviewNotes: null,
          reviewedAt: null,
          reviewedByUserId: null,
          reviewedByEmail: null,
          provisionedCompanyId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        requests.push(rec);
        return rec;
      },
      update: async (args) => {
        const where = args.where as { id: string };
        const data = args.data as Partial<AccessRequestRecord>;
        const target = requests.find((r) => r.id === where.id);
        if (!target) throw new Error('Not found');
        Object.assign(target, data, { updatedAt: new Date() });
        return target;
      },
    },
    company: {
      create: async (args) => {
        const data = args.data as Record<string, unknown>;
        companiesCreated.push(data);
        return {
          id: '20000000-0000-4000-8000-000000000001',
          name: String(data.name),
        };
      },
    },
    companyInvitation: {
      create: async (args) => {
        const data = args.data as Record<string, unknown>;
        invitationsCreated.push(data);
        return {
          id: '30000000-0000-4000-8000-000000000001',
          tokenPreview: String(data.tokenPreview),
          expiresAt: data.expiresAt as Date,
        };
      },
    },
    activityEvent: {
      createMany: async () => ({ count: 1 }),
    },
    $transaction: async (fn) => fn(tx),
  };

  return Object.assign(tx, { companiesCreated, invitationsCreated, requests });
}

describe('Sprint 20 — Access Requests & Platform Admin Review', () => {
  it('validates input, strips HTML tags, and rejects invalid fleet sizes', () => {
    const valid = validateAccessRequestInput({
      fullName: '<b>Jordan</b> Alvarez',
      businessEmail: 'Jordan@Northwind.com',
      companyName: 'Northwind Foods',
      jobRole: 'Dispatch Lead',
      fleetSize: '3-10',
      planningMethod: 'spreadsheets',
      message: '<script>x</script>Daily 12 stops',
    });
    assert.equal(valid.ok, true);
    if (valid.ok) {
      assert.equal(valid.data.fullName, 'Jordan Alvarez');
      assert.equal(valid.data.businessEmail, 'jordan@northwind.com');
      assert.equal(valid.data.message, 'xDaily 12 stops');
    }

    const invalid = validateAccessRequestInput({
      fullName: 'J',
      businessEmail: 'not-an-email',
      companyName: 'A',
      jobRole: '',
      fleetSize: 'invalid-size',
      planningMethod: 'magic',
    });
    assert.equal(invalid.ok, false);
    if (!invalid.ok) {
      assert.ok(invalid.fieldErrors.businessEmail);
      assert.ok(invalid.fieldErrors.fleetSize);
      assert.ok(invalid.fieldErrors.planningMethod);
    }
  });

  it('silently drops honeypot submissions and suppresses 24h duplicate pending requests', async () => {
    const db = makeFakeAccessRequestDb();

    const spam = await submitAccessRequest(db, {
      fullName: 'Bot',
      businessEmail: 'bot@spam.example',
      companyName: 'Spam Co',
      jobRole: 'Bot',
      fleetSize: '3-10',
      planningMethod: 'spreadsheets',
      website: 'https://spam.example',
    });
    assert.equal(spam.ok, true);
    assert.equal(db.requests.length, 0);

    const first = await submitAccessRequest(db, {
      fullName: 'Jordan Alvarez',
      businessEmail: 'jordan@northwind.example',
      companyName: 'Northwind Foods',
      jobRole: 'Ops Manager',
      fleetSize: '3-10',
      planningMethod: 'spreadsheets',
    });
    assert.equal(first.ok, true);
    if (first.ok) assert.equal(first.data.deduplicated, false);

    const second = await submitAccessRequest(db, {
      fullName: 'Jordan Alvarez',
      businessEmail: 'jordan@northwind.example',
      companyName: 'Northwind Foods',
      jobRole: 'Ops Manager',
      fleetSize: '3-10',
      planningMethod: 'spreadsheets',
    });
    assert.equal(second.ok, true);
    if (second.ok) assert.equal(second.data.deduplicated, true);
    assert.equal(db.requests.length, 1);
  });

  it('enforces platform-admin allowlist fail-closed and blocks demo email', () => {
    assert.equal(isPlatformAdminEmail('founder@loadflow.app', undefined), false);
    assert.equal(isPlatformAdminEmail('user@company.com', 'founder@loadflow.app'), false);
    assert.equal(
      isPlatformAdminEmail('demo@loadflow.app', 'demo@loadflow.app,founder@loadflow.app', 'demo@loadflow.app'),
      false
    );
    assert.equal(
      isPlatformAdminEmail('FOUNDER@loadflow.app', 'founder@loadflow.app', 'demo@loadflow.app'),
      true
    );
  });

  it('provisions a PILOT non-demo company + hashed OWNER invite once upon approval', async () => {
    const db = makeFakeAccessRequestDb();
    const submitted = await submitAccessRequest(db, {
      fullName: 'Samira Chen',
      businessEmail: 'samira@kestrelsupply.example',
      companyName: 'Kestrel Supply',
      jobRole: 'Operations Director',
      fleetSize: '11-30',
      planningMethod: 'paper_whiteboard',
    });
    assert.equal(submitted.ok, true);
    if (!submitted.ok) return;

    const approved = await reviewAccessRequest(db, {
      requestId: submitted.data.id,
      decision: 'APPROVED',
      reviewNotes: 'Pilot cohort #1',
      adminUserId: '99999999-0000-4000-8000-000000000001',
      adminEmail: 'founder@loadflow.app',
    });
    assert.equal(approved.ok, true);
    if (!approved.ok) return;

    assert.ok(approved.data.rawInviteToken);
    assert.equal(db.companiesCreated.length, 1);
    assert.equal(db.companiesCreated[0].isDemo, false);
    assert.equal(db.companiesCreated[0].subscriptionStatus, 'PILOT');
    assert.equal(db.invitationsCreated.length, 1);
    assert.equal(db.invitationsCreated[0].role, 'OWNER');
    assert.notEqual(db.invitationsCreated[0].tokenHash, approved.data.rawInviteToken);

    // Finalized request cannot be re-approved or rejected
    const replay = await reviewAccessRequest(db, {
      requestId: submitted.data.id,
      decision: 'APPROVED',
      adminUserId: '99999999-0000-4000-8000-000000000001',
      adminEmail: 'founder@loadflow.app',
    });
    assert.equal(replay.ok, false);
    if (!replay.ok) assert.equal(replay.status, 409);
  });

  it('rate limiter blocks bursts over threshold and resets cleanly', () => {
    resetRateLimitStore();
    for (let i = 0; i < 5; i++) {
      const r = checkRateLimit('ip:1.2.3.4', 5, 60_000, 1_000 + i);
      assert.equal(r.allowed, true);
    }
    const blocked = checkRateLimit('ip:1.2.3.4', 5, 60_000, 2_000);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSeconds > 0);
    resetRateLimitStore();
  });
});

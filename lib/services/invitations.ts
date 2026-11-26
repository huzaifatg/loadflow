// ─── Company Invitation Service (Sprint 20) ─────────────────────────────────
// Cryptographically hashed, single-use, expiring invitations bound strictly to
// an email address, company workspace, and server-authorized role.

import crypto from 'node:crypto';
import type { InvitationStatus, Prisma, PrismaClient, Role } from '@prisma/client';
import { isValidUuid } from '@/lib/security/constants';
import { canInviteRole, canRevokeInvitation } from '@/lib/security/roles';
import { recordActivity, type ActivityActor } from './activity';

export const INVITATION_TTL_DAYS = 7;

const TOKEN_FORMAT_REGEX = /^[A-Za-z0-9_-]{32,128}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function generateRawInvitationToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function isValidInvitationTokenFormat(token: unknown): token is string {
  return typeof token === 'string' && TOKEN_FORMAT_REGEX.test(token.trim());
}

export function hashInvitationToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken.trim(), 'utf8').digest('hex');
}

export function maskInvitationToken(rawToken: string): string {
  if (rawToken.length < 12) return '••••••';
  return `${rawToken.slice(0, 6)}…${rawToken.slice(-4)}`;
}

export function normalizeInviteEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function computeInvitationExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000);
}

export interface InvitationRecord {
  id: string;
  companyId: string;
  email: string;
  role: Role;
  tokenHash: string;
  tokenPreview: string;
  status: InvitationStatus;
  expiresAt: Date;
  acceptedAt: Date | null;
  acceptedByUserId: string | null;
  revokedAt: Date | null;
  invitedByUserId: string | null;
  invitedByEmail: string | null;
  accessRequestId: string | null;
  createdAt: Date;
  updatedAt: Date;
  company?: {
    id: string;
    name: string;
    isDemo: boolean;
    subscriptionStatus: string;
  };
}

export type InvitationServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code: string; error: string };

export interface InvitationTx {
  companyInvitation: {
    findFirst(args: Record<string, unknown>): Promise<InvitationRecord | null>;
    findMany(args: Record<string, unknown>): Promise<InvitationRecord[]>;
    create(args: Record<string, unknown>): Promise<InvitationRecord>;
    updateMany(args: Record<string, unknown>): Promise<{ count: number }>;
    update(args: Record<string, unknown>): Promise<InvitationRecord>;
  };
  companyMember: {
    findFirst(args: Record<string, unknown>): Promise<{ id: string; role: Role; userId: string; companyId: string } | null>;
    create(args: Record<string, unknown>): Promise<{ id: string; role: Role; userId: string; companyId: string }>;
  };
  company: {
    findUnique(args: Record<string, unknown>): Promise<{ id: string; name: string; billingOwnerUserId?: string | null; billingEmail?: string | null } | null>;
    update(args: Record<string, unknown>): Promise<unknown>;
  };
  activityEvent?: {
    createMany?(args: { data: Prisma.ActivityEventCreateManyInput[] }): Promise<unknown>;
  };
}

export interface InvitationDb extends InvitationTx {
  $transaction<T>(fn: (tx: InvitationTx) => Promise<T>): Promise<T>;
}

export function resolveEffectiveInvitationStatus(
  invitation: Pick<InvitationRecord, 'status' | 'expiresAt'>,
  now: Date = new Date()
): InvitationStatus {
  if (invitation.status === 'PENDING' && invitation.expiresAt.getTime() <= now.getTime()) {
    return 'EXPIRED';
  }
  return invitation.status;
}

export async function createCompanyInvitation(
  db: PrismaClient | InvitationDb,
  params: {
    companyId: string;
    actorUserId: string;
    actorEmail: string;
    actorRole: Role;
    email: unknown;
    role: unknown;
    now?: Date;
  }
): Promise<InvitationServiceResult<{ invitation: InvitationRecord; rawToken: string }>> {
  const now = params.now ?? new Date();
  if (typeof params.email !== 'string') {
    return { ok: false, status: 400, code: 'INVALID_EMAIL', error: 'A valid email address is required.' };
  }
  const normalizedEmail = normalizeInviteEmail(params.email);
  if (!EMAIL_REGEX.test(normalizedEmail) || normalizedEmail.length > 254) {
    return { ok: false, status: 400, code: 'INVALID_EMAIL', error: 'Please enter a valid email address.' };
  }

  const targetRole = (typeof params.role === 'string' ? params.role.toUpperCase() : 'MEMBER') as Role;
  if (targetRole !== 'OWNER' && targetRole !== 'ADMIN' && targetRole !== 'MEMBER') {
    return { ok: false, status: 400, code: 'INVALID_ROLE', error: 'Invalid invitation role.' };
  }

  if (!canInviteRole(params.actorRole, targetRole)) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN_ROLE',
      error: `Your role (${params.actorRole}) cannot invite members with role ${targetRole}.`,
    };
  }

  const rawToken = generateRawInvitationToken();
  const tokenHash = hashInvitationToken(rawToken);
  const tokenPreview = maskInvitationToken(rawToken);
  const expiresAt = computeInvitationExpiry(now);
  const client = db as unknown as InvitationDb;

  const created = await client.$transaction(async (tx) => {
    // Supersede any older still-pending invitation for the same company + email
    await tx.companyInvitation.updateMany({
      where: {
        companyId: params.companyId,
        email: normalizedEmail,
        status: 'PENDING',
      },
      data: {
        status: 'REVOKED',
        revokedAt: now,
      },
    });

    const invitation = await tx.companyInvitation.create({
      data: {
        companyId: params.companyId,
        email: normalizedEmail,
        role: targetRole,
        tokenHash,
        tokenPreview,
        status: 'PENDING',
        expiresAt,
        invitedByUserId: params.actorUserId,
        invitedByEmail: params.actorEmail,
      },
    });

    const actor: ActivityActor = { userId: params.actorUserId, label: params.actorEmail };
    await recordActivity(tx, params.companyId, actor, [
      {
        entityType: 'COMPANY',
        entityId: params.companyId,
        type: 'INVITATION_CREATED',
        message: `Invited ${normalizedEmail} as ${targetRole}`,
        metadata: { invitationId: invitation.id, role: targetRole },
      },
    ]);

    return invitation;
  });

  return { ok: true, data: { invitation: created, rawToken } };
}

export interface InspectedInvitation {
  id: string;
  email: string;
  role: Role;
  companyName: string;
  companyId: string;
  status: InvitationStatus;
  expiresAt: string;
  valid: boolean;
  reason?: 'INVALID' | 'EXPIRED' | 'REVOKED' | 'ACCEPTED' | 'DEMO_COMPANY';
}

export async function inspectInvitationByToken(
  db: PrismaClient | Pick<InvitationDb, 'companyInvitation'>,
  rawToken: string,
  now: Date = new Date()
): Promise<InspectedInvitation | null> {
  if (!isValidInvitationTokenFormat(rawToken)) {
    return null;
  }

  const client = db as unknown as Pick<InvitationDb, 'companyInvitation'>;
  const tokenHash = hashInvitationToken(rawToken);
  const record = await client.companyInvitation.findFirst({
    where: { tokenHash },
    include: {
      company: {
        select: { id: true, name: true, isDemo: true, subscriptionStatus: true },
      },
    },
  });

  if (!record || !record.company) return null;

  const effectiveStatus = resolveEffectiveInvitationStatus(record, now);
  let valid = effectiveStatus === 'PENDING' && !record.company.isDemo;
  let reason: InspectedInvitation['reason'];

  if (record.company.isDemo) {
    valid = false;
    reason = 'DEMO_COMPANY';
  } else if (effectiveStatus !== 'PENDING') {
    reason = effectiveStatus;
  }

  return {
    id: record.id,
    email: record.email,
    role: record.role,
    companyName: record.company.name,
    companyId: record.companyId,
    status: effectiveStatus,
    expiresAt: record.expiresAt.toISOString(),
    valid,
    ...(reason ? { reason } : {}),
  };
}

export async function acceptInvitation(
  db: PrismaClient | InvitationDb,
  params: {
    rawToken: string;
    userId: string;
    userEmail: string;
    now?: Date;
  }
): Promise<InvitationServiceResult<{ companyId: string; companyName: string; role: Role; alreadyMember: boolean }>> {
  const now = params.now ?? new Date();
  if (!isValidInvitationTokenFormat(params.rawToken)) {
    return { ok: false, status: 400, code: 'INVALID_TOKEN', error: 'Invalid invitation link.' };
  }
  if (!isValidUuid(params.userId)) {
    return { ok: false, status: 400, code: 'INVALID_USER', error: 'Invalid user identifier.' };
  }

  const normalizedUserEmail = normalizeInviteEmail(params.userEmail);
  const tokenHash = hashInvitationToken(params.rawToken);
  const client = db as unknown as InvitationDb;

  return client.$transaction(async (tx) => {
    const invitation = await tx.companyInvitation.findFirst({
      where: { tokenHash },
      include: {
        company: {
          select: { id: true, name: true, isDemo: true, subscriptionStatus: true, billingOwnerUserId: true, billingEmail: true },
        },
      },
    });

    if (!invitation || !invitation.company) {
      return { ok: false, status: 404, code: 'NOT_FOUND', error: 'Invitation link is invalid or does not exist.' };
    }

    if (invitation.company.isDemo) {
      return { ok: false, status: 403, code: 'DEMO_COMPANY', error: 'Cannot accept workspace invitations for a demo company.' };
    }

    if (invitation.status === 'ACCEPTED') {
      return { ok: false, status: 409, code: 'ALREADY_USED', error: 'This invitation has already been accepted.' };
    }

    if (invitation.status === 'REVOKED') {
      return { ok: false, status: 410, code: 'REVOKED', error: 'This invitation has been revoked.' };
    }

    if (invitation.status === 'EXPIRED' || invitation.expiresAt.getTime() <= now.getTime()) {
      if (invitation.status === 'PENDING') {
        await tx.companyInvitation.updateMany({
          where: { id: invitation.id, status: 'PENDING' },
          data: { status: 'EXPIRED' },
        });
      }
      return { ok: false, status: 410, code: 'EXPIRED', error: 'This invitation link has expired.' };
    }

    if (normalizeInviteEmail(invitation.email) !== normalizedUserEmail) {
      return {
        ok: false,
        status: 403,
        code: 'EMAIL_MISMATCH',
        error: `This invitation was issued for ${invitation.email}. Sign in with that exact email address to accept it.`,
      };
    }

    // Atomic single-use claim prevents concurrent double-acceptance race
    const claimed = await tx.companyInvitation.updateMany({
      where: {
        id: invitation.id,
        status: 'PENDING',
        expiresAt: { gt: now },
      },
      data: {
        status: 'ACCEPTED',
        acceptedAt: now,
        acceptedByUserId: params.userId,
      },
    });

    if (claimed.count !== 1) {
      return {
        ok: false,
        status: 409,
        code: 'ALREADY_USED',
        error: 'This invitation has already been accepted or expired.',
      };
    }

    const existingMember = await tx.companyMember.findFirst({
      where: {
        companyId: invitation.companyId,
        userId: params.userId,
      },
    });

    let alreadyMember = false;
    if (existingMember) {
      alreadyMember = true;
    } else {
      await tx.companyMember.create({
        data: {
          companyId: invitation.companyId,
          userId: params.userId,
          role: invitation.role,
        },
      });
    }

    if (invitation.role === 'OWNER') {
      await tx.company.update({
        where: { id: invitation.companyId },
        data: {
          billingOwnerUserId: params.userId,
          billingEmail: normalizedUserEmail,
        },
      });
    }

    await recordActivity(
      tx,
      invitation.companyId,
      { userId: params.userId, label: normalizedUserEmail },
      [
        {
          entityType: 'COMPANY',
          entityId: invitation.companyId,
          type: 'INVITATION_ACCEPTED',
          message: `${normalizedUserEmail} joined workspace as ${invitation.role}`,
          metadata: { invitationId: invitation.id, role: invitation.role },
        },
      ]
    );

    return {
      ok: true,
      data: {
        companyId: invitation.companyId,
        companyName: invitation.company.name,
        role: existingMember?.role ?? invitation.role,
        alreadyMember,
      },
    };
  });
}

export async function listCompanyInvitations(
  db: PrismaClient | Pick<InvitationDb, 'companyInvitation'>,
  companyId: string,
  now: Date = new Date()
) {
  const client = db as unknown as Pick<InvitationDb, 'companyInvitation'>;
  const rows = await client.companyInvitation.findMany({
    where: { companyId },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  return rows.map((row) => ({
    id: row.id,
    email: row.email,
    role: row.role,
    tokenPreview: row.tokenPreview,
    status: resolveEffectiveInvitationStatus(row, now),
    expiresAt: row.expiresAt,
    acceptedAt: row.acceptedAt,
    revokedAt: row.revokedAt,
    invitedByEmail: row.invitedByEmail,
    createdAt: row.createdAt,
  }));
}

export async function revokeCompanyInvitation(
  db: PrismaClient | InvitationDb,
  params: {
    companyId: string;
    invitationId: string;
    actorUserId: string;
    actorEmail: string;
    actorRole: Role;
    now?: Date;
  }
): Promise<InvitationServiceResult<{ id: string }>> {
  if (!isValidUuid(params.invitationId)) {
    return { ok: false, status: 400, code: 'INVALID_ID', error: 'Invalid invitation ID.' };
  }
  const now = params.now ?? new Date();
  const client = db as unknown as InvitationDb;

  const existing = await client.companyInvitation.findFirst({
    where: { id: params.invitationId, companyId: params.companyId },
  });

  if (!existing) {
    return { ok: false, status: 404, code: 'NOT_FOUND', error: 'Invitation not found.' };
  }

  if (!canRevokeInvitation(params.actorRole, existing.role)) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN_ROLE',
      error: `Your role (${params.actorRole}) cannot revoke a ${existing.role} invitation.`,
    };
  }

  if (existing.status !== 'PENDING') {
    return {
      ok: false,
      status: 409,
      code: 'NOT_PENDING',
      error: `Only pending invitations can be revoked (current status: ${existing.status}).`,
    };
  }

  await client.$transaction(async (tx) => {
    await tx.companyInvitation.updateMany({
      where: {
        id: existing.id,
        companyId: params.companyId,
        status: 'PENDING',
      },
      data: {
        status: 'REVOKED',
        revokedAt: now,
      },
    });

    await recordActivity(
      tx,
      params.companyId,
      { userId: params.actorUserId, label: params.actorEmail },
      [
        {
          entityType: 'COMPANY',
          entityId: params.companyId,
          type: 'INVITATION_REVOKED',
          message: `Revoked invitation for ${existing.email}`,
          metadata: { invitationId: existing.id },
        },
      ]
    );
  });

  return { ok: true, data: { id: existing.id } };
}

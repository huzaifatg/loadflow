// ─── Access Request & Workspace Provisioning Service (Sprint 20) ────────────
// Handles public lead capture (/request-access) with strict validation,
// sanitization, honeypot & duplicate checks, plus platform-admin review and
// atomic company + initial OWNER invitation provisioning.

import type { AccessRequestStatus, Prisma, PrismaClient } from '@prisma/client';
import { FLEET_SIZE_OPTIONS, PLANNING_METHOD_OPTIONS } from '@/lib/site-config';
import { isValidUuid } from '@/lib/security/constants';
import {
  computeInvitationExpiry,
  generateRawInvitationToken,
  hashInvitationToken,
  maskInvitationToken,
} from './invitations';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_FLEET_SIZES = new Set<string>(FLEET_SIZE_OPTIONS.map((o) => o.value));
const ALLOWED_PLANNING_METHODS = new Set<string>(PLANNING_METHOD_OPTIONS.map((o) => o.value));
const ALLOWED_REVIEW_DECISIONS = new Set<AccessRequestStatus>([
  'REVIEWED',
  'APPROVED',
  'REJECTED',
]);

export function sanitizePlainText(input: unknown, maxLength: number): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

export interface ValidatedAccessRequestInput {
  fullName: string;
  businessEmail: string;
  companyName: string;
  jobRole: string;
  fleetSize: string;
  planningMethod: string;
  message: string | null;
  honeypotTriggered: boolean;
}

export type ValidationOutcome =
  | { ok: true; data: ValidatedAccessRequestInput; fieldErrors?: undefined }
  | { ok: false; error: string; fieldErrors: Record<string, string> };

export function validateAccessRequestInput(raw: unknown): ValidationOutcome {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Invalid request payload.', fieldErrors: {} };
  }
  const body = raw as Record<string, unknown>;
  const fieldErrors: Record<string, string> = {};

  // Silent honeypot trip for automated spam bots
  const honeypot = typeof body.website === 'string' ? body.website.trim() : '';
  const honeypotTriggered = honeypot.length > 0;

  const fullName = sanitizePlainText(body.fullName, 120);
  if (fullName.length < 2) {
    fieldErrors.fullName = 'Please enter your full name (at least 2 characters).';
  }

  const businessEmail = sanitizePlainText(body.businessEmail, 254).toLowerCase();
  if (!EMAIL_REGEX.test(businessEmail)) {
    fieldErrors.businessEmail = 'Please enter a valid business email address.';
  }

  const companyName = sanitizePlainText(body.companyName, 160);
  if (companyName.length < 2) {
    fieldErrors.companyName = 'Please enter your company name (at least 2 characters).';
  }

  const jobRole = sanitizePlainText(body.jobRole, 100);
  if (jobRole.length < 2) {
    fieldErrors.jobRole = 'Please enter your job title or role.';
  }

  const fleetSize = typeof body.fleetSize === 'string' ? body.fleetSize.trim() : '';
  if (!ALLOWED_FLEET_SIZES.has(fleetSize)) {
    fieldErrors.fleetSize = 'Please select an approximate fleet size.';
  }

  const planningMethod = typeof body.planningMethod === 'string' ? body.planningMethod.trim() : '';
  if (!ALLOWED_PLANNING_METHODS.has(planningMethod)) {
    fieldErrors.planningMethod = 'Please select how deliveries are planned today.';
  }

  const rawMessage = sanitizePlainText(body.message, 2000);
  const message = rawMessage.length > 0 ? rawMessage : null;

  if (Object.keys(fieldErrors).length > 0 && !honeypotTriggered) {
    return {
      ok: false,
      error: 'Please check the highlighted fields and try again.',
      fieldErrors,
    };
  }

  return {
    ok: true,
    data: {
      fullName,
      businessEmail,
      companyName,
      jobRole,
      fleetSize,
      planningMethod,
      message,
      honeypotTriggered,
    },
  };
}

export interface AccessRequestRecord {
  id: string;
  fullName: string;
  businessEmail: string;
  companyName: string;
  jobRole: string;
  fleetSize: string;
  planningMethod: string;
  message: string | null;
  status: AccessRequestStatus;
  reviewNotes: string | null;
  reviewedAt: Date | null;
  reviewedByUserId: string | null;
  reviewedByEmail: string | null;
  provisionedCompanyId: string | null;
  createdAt: Date;
  updatedAt: Date;
  provisionedCompany?: {
    id: string;
    name: string;
    subscriptionStatus: string;
  } | null;
}

export interface AccessRequestTx {
  accessRequest: {
    findFirst(args: Record<string, unknown>): Promise<AccessRequestRecord | null>;
    findUnique(args: Record<string, unknown>): Promise<AccessRequestRecord | null>;
    findMany(args: {
      where?: Record<string, unknown>;
      include: { provisionedCompany: { select: { id: true; name: true; subscriptionStatus: true } } };
      orderBy: Record<string, unknown>;
      take: number;
    }): Promise<AccessRequestRecord[]>;
    create(args: Record<string, unknown>): Promise<AccessRequestRecord>;
    update(args: {
      where: { id: string };
      data: Record<string, unknown>;
      include: { provisionedCompany: { select: { id: true; name: true; subscriptionStatus: true } } };
    }): Promise<AccessRequestRecord>;
  };
  company: {
    create(args: Record<string, unknown>): Promise<{ id: string; name: string }>;
  };
  companyInvitation: {
    create(args: Record<string, unknown>): Promise<{ id: string; tokenPreview: string; expiresAt: Date }>;
  };
  activityEvent?: {
    createMany?(args: { data: Prisma.ActivityEventCreateManyInput[] }): Promise<unknown>;
  };
}

export interface AccessRequestDb extends AccessRequestTx {
  $transaction<T>(fn: (tx: AccessRequestTx) => Promise<T>): Promise<T>;
}

export async function submitAccessRequest(
  db: PrismaClient | Pick<AccessRequestDb, 'accessRequest'>,
  rawInput: unknown,
  now: Date = new Date()
): Promise<
  | { ok: true; data: { id: string; status: AccessRequestStatus; deduplicated: boolean } }
  | { ok: false; status: number; error: string; fieldErrors: Record<string, string> }
> {
  const client = db as unknown as Pick<AccessRequestDb, 'accessRequest'>;
  const validated = validateAccessRequestInput(rawInput);
  if (!validated.ok) {
    return {
      ok: false,
      status: 400,
      error: validated.error,
      fieldErrors: validated.fieldErrors,
    };
  }

  // Silently accept & discard honeypot-triggered spam submissions
  if (validated.data.honeypotTriggered) {
    return {
      ok: true,
      data: {
        id: '00000000-0000-4000-8000-000000000000',
        status: 'PENDING',
        deduplicated: false,
      },
    };
  }

  // Suppress duplicate active submissions for the same email within 24 hours
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const recentPending = await client.accessRequest.findFirst({
    where: {
      businessEmail: validated.data.businessEmail,
      status: { in: ['PENDING', 'REVIEWED'] },
      createdAt: { gte: cutoff },
    },
    orderBy: { createdAt: 'desc' },
  });

  if (recentPending) {
    return {
      ok: true,
      data: { id: recentPending.id, status: recentPending.status, deduplicated: true },
    };
  }

  const created = await client.accessRequest.create({
    data: {
      fullName: validated.data.fullName,
      businessEmail: validated.data.businessEmail,
      companyName: validated.data.companyName,
      jobRole: validated.data.jobRole,
      fleetSize: validated.data.fleetSize,
      planningMethod: validated.data.planningMethod,
      message: validated.data.message,
      status: 'PENDING',
    },
  });

  return {
    ok: true,
    data: { id: created.id, status: created.status, deduplicated: false },
  };
}

export async function listAccessRequests(
  db: PrismaClient | Pick<AccessRequestDb, 'accessRequest'>,
  statusFilter?: string | null
) {
  const client = db as unknown as Pick<AccessRequestDb, 'accessRequest'>;
  const validStatus =
    statusFilter && ['PENDING', 'REVIEWED', 'APPROVED', 'REJECTED'].includes(statusFilter)
      ? (statusFilter as AccessRequestStatus)
      : undefined;

  return client.accessRequest.findMany({
    where: validStatus ? { status: validStatus } : {},
    include: {
      provisionedCompany: {
        select: { id: true, name: true, subscriptionStatus: true },
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
}

export async function reviewAccessRequest(
  db: PrismaClient | AccessRequestDb,
  params: {
    requestId: string;
    decision: unknown;
    reviewNotes?: unknown;
    adminUserId: string;
    adminEmail: string;
    now?: Date;
  }
): Promise<
  | {
      ok: true;
      data: {
        request: AccessRequestRecord;
        provisionedCompanyId: string | null;
        rawInviteToken: string | null;
      };
    }
  | { ok: false; status: number; error: string }
> {
  if (!isValidUuid(params.requestId)) {
    return { ok: false, status: 400, error: 'Invalid access request ID.' };
  }
  const decision = typeof params.decision === 'string' ? params.decision.toUpperCase() : '';
  if (!ALLOWED_REVIEW_DECISIONS.has(decision as AccessRequestStatus)) {
    return {
      ok: false,
      status: 400,
      error: 'Decision must be REVIEWED, APPROVED, or REJECTED.',
    };
  }

  const targetStatus = decision as AccessRequestStatus;
  const cleanNotes = sanitizePlainText(params.reviewNotes, 1000);
  const now = params.now ?? new Date();
  const client = db as unknown as AccessRequestDb;

  return client.$transaction(async (tx) => {
    const existing = await tx.accessRequest.findUnique({
      where: { id: params.requestId },
    });

    if (!existing) {
      return { ok: false, status: 404, error: 'Access request not found.' };
    }

    if (existing.status === 'APPROVED' || existing.status === 'REJECTED') {
      return {
        ok: false,
        status: 409,
        error: `Access request has already been finalized (${existing.status}).`,
      };
    }

    if (existing.status === 'REVIEWED' && targetStatus === 'REVIEWED') {
      return {
        ok: false,
        status: 409,
        error: 'Access request is already marked REVIEWED.',
      };
    }

    let provisionedCompanyId: string | null = existing.provisionedCompanyId;
    let rawInviteToken: string | null = null;

    if (targetStatus === 'APPROVED') {
      const company = await tx.company.create({
        data: {
          name: existing.companyName,
          fullName: existing.fullName,
          displayName: existing.companyName,
          isDemo: false,
          subscriptionStatus: 'PILOT',
          billingEmail: existing.businessEmail,
          units: 'metric',
          subscriptionUpdatedAt: now,
        },
      });
      provisionedCompanyId = company.id;

      rawInviteToken = generateRawInvitationToken();
      const invitation = await tx.companyInvitation.create({
        data: {
          companyId: company.id,
          email: existing.businessEmail.toLowerCase(),
          role: 'OWNER',
          tokenHash: hashInvitationToken(rawInviteToken),
          tokenPreview: maskInvitationToken(rawInviteToken),
          status: 'PENDING',
          expiresAt: computeInvitationExpiry(now),
          invitedByUserId: params.adminUserId,
          invitedByEmail: params.adminEmail,
          accessRequestId: existing.id,
        },
      });

      if (tx.activityEvent?.createMany) {
        await tx.activityEvent.createMany({
          data: [
            {
              companyId: company.id,
              entityType: 'COMPANY',
              entityId: company.id,
              type: 'ACCESS_REQUEST_APPROVED',
              message: `Workspace provisioned for ${existing.companyName} and OWNER invite created for ${existing.businessEmail}`,
              actorId: params.adminUserId,
              actorLabel: params.adminEmail,
              metadata: {
                accessRequestId: existing.id,
                invitationId: invitation.id,
              },
            },
          ],
        });
      }
    }

    const updated = await tx.accessRequest.update({
      where: { id: existing.id },
      data: {
        status: targetStatus,
        ...(cleanNotes ? { reviewNotes: cleanNotes } : {}),
        reviewedAt: now,
        reviewedByUserId: params.adminUserId,
        reviewedByEmail: params.adminEmail,
        provisionedCompanyId,
      },
      include: {
        provisionedCompany: {
          select: { id: true, name: true, subscriptionStatus: true },
        },
      },
    });

    return {
      ok: true,
      data: {
        request: updated,
        provisionedCompanyId,
        rawInviteToken,
      },
    };
  });
}

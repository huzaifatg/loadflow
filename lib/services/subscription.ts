// ─── Subscription Readiness Helpers (Sprint 20) ──────────────────────────────
// Prepares the Company entity for single-subscription multi-user SaaS billing
// without introducing Stripe, checkout, or pricing tiers yet.

import type { SubscriptionStatus } from '@prisma/client';

export const SUBSCRIPTION_STATUSES: readonly SubscriptionStatus[] = [
  'PILOT',
  'TRIALING',
  'ACTIVE',
  'PAST_DUE',
  'SUSPENDED',
  'CANCELED',
] as const;

export interface SubscriptionMeta {
  label: string;
  description: string;
  tone: 'primary' | 'success' | 'warning' | 'danger' | 'neutral';
  allowsAccess: boolean;
}

const META_MAP: Record<SubscriptionStatus, SubscriptionMeta> = {
  PILOT: {
    label: 'Private Preview Pilot',
    description: 'Guided pilot workspace enabled for evaluation and onboarding.',
    tone: 'primary',
    allowsAccess: true,
  },
  TRIALING: {
    label: 'Trial',
    description: 'Evaluation period active prior to subscription selection.',
    tone: 'primary',
    allowsAccess: true,
  },
  ACTIVE: {
    label: 'Active',
    description: 'Workspace subscription is active for all authorized members.',
    tone: 'success',
    allowsAccess: true,
  },
  PAST_DUE: {
    label: 'Past Due (Grace Period)',
    description: 'Billing attention needed; operational access remains enabled during grace period.',
    tone: 'warning',
    allowsAccess: true,
  },
  SUSPENDED: {
    label: 'Suspended',
    description: 'Workspace access is temporarily paused until subscription status is restored.',
    tone: 'danger',
    allowsAccess: false,
  },
  CANCELED: {
    label: 'Canceled',
    description: 'Workspace subscription has ended and operational access is closed.',
    tone: 'neutral',
    allowsAccess: false,
  },
};

export function isWorkspaceAccessibleForSubscription(
  status: SubscriptionStatus | string | null | undefined
): boolean {
  if (!status) return true;
  const meta = META_MAP[status as SubscriptionStatus];
  return meta ? meta.allowsAccess : false;
}

export function getSubscriptionMeta(
  status: SubscriptionStatus | string | null | undefined
): SubscriptionMeta {
  if (status && status in META_MAP) {
    return META_MAP[status as SubscriptionStatus];
  }
  return META_MAP.ACTIVE;
}

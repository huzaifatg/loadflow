// ─── Centralized Auth + Company Resolution (Sprint 20 Invite-Only) ───────────
// Enforces invite-only company access at the backend:
//   - Authenticated users without a CompanyMember record are NEVER auto-provisioned.
//   - Companies with SUSPENDED or CANCELED subscriptionStatus are gated cleanly.
//   - Schema/DB errors return `service_error` rather than masquerading as unauthenticated.

import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import type { Company, Role } from '@prisma/client';
import { isDemoWorkspace } from '@/lib/security/demo';
import { isPlatformAdminEmail } from '@/lib/security/platform-admin';
import { isWorkspaceAccessibleForSubscription } from '@/lib/services/subscription';

export interface AuthContext {
  userId: string;
  email: string;
  company: Company;
  companyId: string;
  role: Role;
  isDemo: boolean;
  isPlatformAdmin: boolean;
}

export type WorkspaceAccessState =
  | { status: 'unauthenticated' }
  | { status: 'no_workspace'; userId: string; email: string; isPlatformAdmin: boolean }
  | {
      status: 'subscription_inactive';
      userId: string;
      email: string;
      company: Company;
      role: Role;
      isPlatformAdmin: boolean;
    }
  | { status: 'service_error'; userId: string; email: string; isPlatformAdmin: boolean }
  | { status: 'active'; auth: AuthContext };

export interface WorkspaceLookupDb {
  companyMember: {
    findFirst: (args: {
      where: { userId: string };
      include: { company: true };
    }) => Promise<{ id: string; role: Role; company: Company | null } | null>;
  };
}

/**
 * Pure workspace access resolver shared between runtime Server Components/APIs
 * and automated invite-only provisioning tests.
 */
export async function resolveWorkspaceAccess(
  db: WorkspaceLookupDb,
  user: { id: string; email?: string | null } | null
): Promise<WorkspaceAccessState> {
  if (!user) {
    return { status: 'unauthenticated' };
  }

  const email = user.email || '';
  const isPlatformAdmin = isPlatformAdminEmail(email);

  let member: { id: string; role: Role; company: Company | null } | null = null;
  try {
    member = await db.companyMember.findFirst({
      where: { userId: user.id },
      include: { company: true },
    });
  } catch (err) {
    console.error('[resolveWorkspaceAccess] Workspace lookup failed:', err);
    return {
      status: 'service_error',
      userId: user.id,
      email,
      isPlatformAdmin,
    };
  }

  if (!member?.company) {
    return {
      status: 'no_workspace',
      userId: user.id,
      email,
      isPlatformAdmin,
    };
  }

  const isDemo = isDemoWorkspace({ company: member.company, email });

  if (!isDemo && !isWorkspaceAccessibleForSubscription(member.company.subscriptionStatus)) {
    return {
      status: 'subscription_inactive',
      userId: user.id,
      email,
      company: member.company,
      role: member.role,
      isPlatformAdmin,
    };
  }

  return {
    status: 'active',
    auth: {
      userId: user.id,
      email,
      company: member.company,
      companyId: member.company.id,
      role: member.role,
      isDemo,
      isPlatformAdmin,
    },
  };
}

/**
 * Per-request deduplicated Supabase user lookup so layouts and nested server
 * pages don't issue redundant auth network roundtrips during a single render.
 */
export const getCurrentUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return user;
});

/**
 * Resolve full workspace access state for the current authenticated user without
 * auto-creating organizations for uninvited users.
 */
export const getWorkspaceAccessState = cache(async (): Promise<WorkspaceAccessState> => {
  try {
    const user = await getCurrentUser();
    return await resolveWorkspaceAccess(prisma, user);
  } catch (err) {
    console.error('[getWorkspaceAccessState] Error:', err);
    return { status: 'unauthenticated' };
  }
});

/**
 * Authenticate the current request and return an active AuthContext.
 * Returns null if unauthenticated, uninvited, subscription-inactive, or DB lookup errored.
 */
export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  const access = await getWorkspaceAccessState();
  return access.status === 'active' ? access.auth : null;
});

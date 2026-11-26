// ─── Centralized Auth + Company Resolution ──────────────────────────────────
// All API routes and server components MUST use this helper instead of inline
// prisma.company.findFirst(). 

import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import type { Company, Role } from '@prisma/client';
import { isDemoWorkspace } from '@/lib/security/demo';
import { isPlatformAdminEmail } from '@/lib/security/platform-admin';

export interface AuthContext {
  userId: string;
  email: string;
  company: Company;
  companyId: string;
  role: Role;
  isDemo: boolean;
  isPlatformAdmin: boolean;
}

/**
 * Per-request deduplicated Supabase user lookup so layouts and nested server
 * pages don't issue redundant auth network roundtrips during a single render.
 */
export const getCurrentUser = cache(async () => {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return null;
  return user;
});

/**
 * Authenticate the current request and resolve the user's company using the CompanyMember model.
 * If the user does not belong to a company, one is automatically provisioned for them.
 */
export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  try {
    const user = await getCurrentUser();

    if (!user) return null;

    const member = await prisma.companyMember.findFirst({
      where: { userId: user.id },
      include: { company: true }
    });

    if (member?.company) {
      const email = user.email || '';
      return {
        userId: user.id,
        email,
        company: member.company,
        companyId: member.company.id,
        role: member.role,
        isDemo: isDemoWorkspace({ company: member.company, email }),
        isPlatformAdmin: isPlatformAdminEmail(email),
      };
    }

    // Auto-provisioning: temporarily retained until Milestone 5 replaces it with
    // strict invite-only getWorkspaceAccessState().
    const emailPrefix = user.email ? user.email.split('@')[0] : 'User';
    const newCompanyName = `${emailPrefix.charAt(0).toUpperCase() + emailPrefix.slice(1)}'s Company`;

    const newCompany = await prisma.$transaction(async (tx) => {
      const company = await tx.company.create({
        data: {
          name: newCompanyName,
          fullName: newCompanyName,
        }
      });
      
      await tx.companyMember.create({
        data: {
          companyId: company.id,
          userId: user.id,
          role: 'OWNER'
        }
      });
      
      return company;
    });

    const email = user.email || '';
    return {
      userId: user.id,
      email,
      company: newCompany,
      companyId: newCompany.id,
      role: 'OWNER',
      isDemo: false,
      isPlatformAdmin: isPlatformAdminEmail(email),
    };
  } catch (err) {
    console.error('[getAuthContext] Error:', err);
    return null;
  }
});

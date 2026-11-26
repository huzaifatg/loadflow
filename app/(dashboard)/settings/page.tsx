import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getAuthContext } from '@/lib/auth';
import { listCompanyInvitations } from '@/lib/services/invitations';
import { canViewInvitations } from '@/lib/security/roles';
import { PageHeader } from '@/components/ui/PageHeader';
import { SettingsForm } from '@/components/settings/SettingsForm';
import {
  TeamManagementPanel,
  type InvitationView,
  type MemberView,
} from '@/components/settings/TeamManagementPanel';

export default async function SettingsPage() {
  const auth = await getAuthContext();
  if (!auth) redirect('/login');

  const [membersRaw, invitationsRaw] = await Promise.all([
    prisma.companyMember.findMany({
      where: { companyId: auth.companyId },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
    }),
    canViewInvitations(auth.role)
      ? listCompanyInvitations(prisma, auth.companyId)
      : Promise.resolve([]),
  ]);

  let emailByUserId = new Map<string, string>();
  const userIds = membersRaw.map((m) => m.userId);
  if (userIds.length > 0 && !auth.isDemo) {
    try {
      const rows = await prisma.$queryRaw<{ id: string; email: string }[]>`
        SELECT id::text AS id, email FROM auth.users WHERE id = ANY(${userIds}::uuid[])
      `;
      emailByUserId = new Map(rows.map((r) => [r.id, r.email]));
    } catch {
      // Safe fallback
    }
  }

  const initialMembers: MemberView[] = membersRaw.map((m) => ({
    id: m.id,
    userId: m.userId,
    role: m.role,
    email:
      m.userId === auth.userId
        ? auth.email
        : auth.isDemo
          ? 'demo-member@northwind.example'
          : emailByUserId.get(m.userId) ?? 'Team member',
    isCurrentUser: m.userId === auth.userId,
    createdAt: m.createdAt.toISOString(),
  }));

  const initialInvitations: InvitationView[] = invitationsRaw.map((inv) => ({
    id: inv.id,
    email: inv.email,
    role: inv.role,
    tokenPreview: inv.tokenPreview,
    status: inv.status,
    expiresAt: inv.expiresAt.toISOString(),
    invitedByEmail: inv.invitedByEmail,
  }));

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        eyebrow="Workspace Configuration"
        title="Settings"
        description="Manage company settings, team invitations, subscription readiness, and workspace preferences."
      />

      <SettingsForm
        email={auth.email}
        company={auth.company}
        role={auth.role}
        isDemo={auth.isDemo}
      />

      <TeamManagementPanel
        currentRole={auth.role}
        isDemo={auth.isDemo}
        initialMembers={initialMembers}
        initialInvitations={initialInvitations}
      />
    </div>
  );
}

import { redirect } from 'next/navigation';
import { DashboardLayoutShell } from '@/components/layout/DashboardLayoutShell';
import { getWorkspaceAccessState } from '@/lib/auth';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const access = await getWorkspaceAccessState();

  if (access.status === 'unauthenticated') {
    redirect('/login');
  }
  if (access.status === 'no_workspace') {
    redirect('/workspace-unavailable?reason=uninvited');
  }
  if (access.status === 'subscription_inactive') {
    redirect('/workspace-unavailable?reason=inactive');
  }
  if (access.status === 'service_error') {
    redirect('/workspace-unavailable?reason=setup');
  }

  const { auth } = access;
  const { company } = auth;

  let name = company.fullName || '';
  if (!name) {
    const emailPrefix = auth.email ? auth.email.split('@')[0] : 'User';
    name = emailPrefix.charAt(0).toUpperCase() + emailPrefix.slice(1);
  }

  const initial = name.charAt(0).toUpperCase();
  const email = auth.email || 'user@loadflow.app';
  const companyName = company.displayName || company.name || 'LoadFlow Workspace';

  return (
    <DashboardLayoutShell
      userName={name}
      userEmail={email}
      userInitial={initial}
      companyName={companyName}
      isDemo={auth.isDemo}
      isPlatformAdmin={auth.isPlatformAdmin}
    >
      {children}
    </DashboardLayoutShell>
  );
}

import { redirect } from 'next/navigation';
import { DashboardLayoutShell } from '@/components/layout/DashboardLayoutShell';
import { getAuthContext, getCurrentUser } from '@/lib/auth';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }

  let auth = null;
  try {
    auth = await getAuthContext();
  } catch (err) {
    console.error('Failed to fetch company for identity', err);
  }
  const company = auth?.company ?? null;

  let name = company?.fullName || '';
  if (!name) {
    const emailPrefix = user.email ? user.email.split('@')[0] : 'User';
    name = emailPrefix.charAt(0).toUpperCase() + emailPrefix.slice(1);
  }

  const initial = name.charAt(0).toUpperCase();
  const email = user.email || 'user@loadflow.app';
  const companyName =
    company?.displayName || company?.name || 'LoadFlow Workspace';

  return (
    <DashboardLayoutShell
      userName={name}
      userEmail={email}
      userInitial={initial}
      companyName={companyName}
      isDemo={auth?.isDemo ?? false}
      isPlatformAdmin={auth?.isPlatformAdmin ?? false}
    >
      {children}
    </DashboardLayoutShell>
  );
}

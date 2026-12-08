import React from 'react';
import Link from 'next/link';
import { BoxesIcon, Lock, ShieldAlert } from 'lucide-react';
import { buttonClasses } from '@/components/ui/Button';
import { SignOutButton } from '@/components/auth/SignOutButton';
import { getWorkspaceAccessState } from '@/lib/auth';

export default async function WorkspaceUnavailablePage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  const access = await getWorkspaceAccessState();

  const isInactive =
    reason === 'inactive' || access.status === 'subscription_inactive';
  const isSetupError =
    reason === 'setup' || access.status === 'service_error';

  const heading = isSetupError
    ? 'Workspace Setup Pending'
    : isInactive
      ? 'Workspace Access Paused'
      : 'Invitation Required';

  const description = isSetupError
    ? 'We could not load your workspace because the database schema or workspace configuration is temporarily unavailable. Please try again shortly or contact LoadFlow support.'
    : isInactive
      ? 'Your company workspace subscription is currently suspended or canceled. Contact your company owner or LoadFlow support to restore workspace access.'
      : 'Your account is signed in, but it does not belong to an active LoadFlow company workspace yet. New workspaces and team seats are provisioned exclusively by invitation.';

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <Link href="/" className="mb-4 inline-flex items-center justify-center gap-2.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-600 shadow-lg shadow-primary-600/30">
              <BoxesIcon className="h-6 w-6 text-white" />
            </div>
            <span className="text-2xl font-bold tracking-tight text-white">LoadFlow</span>
          </Link>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white p-8 text-center shadow-2xl shadow-black/20">
          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-amber-50">
            {isInactive || isSetupError ? (
              <ShieldAlert className="h-7 w-7 text-amber-600" />
            ) : (
              <Lock className="h-7 w-7 text-slate-600" />
            )}
          </div>

          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            {heading}
          </h1>

          <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
            {description}
          </p>

          <div className="mt-7 space-y-3">
            {!isInactive && !isSetupError && (
              <Link href="/request-access" className={buttonClasses('primary', 'lg', 'w-full')}>
                Request Workspace Access
              </Link>
            )}
            <Link href="/" className={buttonClasses('secondary', 'lg', 'w-full')}>
              Back to Home
            </Link>
            <Link href="/contact" className={buttonClasses('ghost', 'lg', 'w-full')}>
              Contact LoadFlow
            </Link>
            <div className="pt-2">
              <SignOutButton redirectTo="/login" label="Sign out of this account" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

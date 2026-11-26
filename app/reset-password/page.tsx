import React from 'react';
import Link from 'next/link';
import { BoxesIcon, ShieldAlert } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth';
import { isDemoUserEmail } from '@/lib/security/demo';
import { buttonClasses } from '@/components/ui/Button';
import { ResetPasswordClient } from '@/components/auth/ResetPasswordClient';

export default async function ResetPasswordPage() {
  const user = await getCurrentUser();
  const isDemo = isDemoUserEmail(user?.email);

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
          <h1 className="text-xl font-semibold text-white">Choose a new password</h1>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white p-8 shadow-2xl shadow-black/20">
          {isDemo ? (
            <div className="space-y-4 text-center">
              <ShieldAlert className="mx-auto h-10 w-10 text-amber-600" />
              <p className="text-sm font-semibold text-gray-900">
                Password changes are disabled for the public demo account
              </p>
              <p className="text-xs leading-relaxed text-gray-600">
                To keep the interactive demo available to all evaluators, credentials cannot be
                modified from this page.
              </p>
              <Link href="/dashboard" className={buttonClasses('primary', 'lg', 'w-full')}>
                Return to Demo Workspace
              </Link>
            </div>
          ) : (
            <ResetPasswordClient />
          )}
        </div>
      </div>
    </div>
  );
}

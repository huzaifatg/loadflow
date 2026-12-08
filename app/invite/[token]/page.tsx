import React from 'react';
import Link from 'next/link';
import { BoxesIcon, Clock, MailCheck, XCircle } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { inspectInvitationByToken } from '@/lib/services/invitations';
import { buttonClasses } from '@/components/ui/Button';
import { AcceptInvitationClient } from '@/components/auth/AcceptInvitationClient';

export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const [inspected, currentUser] = await Promise.all([
    inspectInvitationByToken(prisma, token),
    getCurrentUser(),
  ]);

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
          {!inspected || !inspected.valid ? (
            <>
              <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-rose-50">
                {inspected?.reason === 'EXPIRED' ? (
                  <Clock className="h-7 w-7 text-rose-600" />
                ) : (
                  <XCircle className="h-7 w-7 text-rose-600" />
                )}
              </div>
              <h1 className="text-xl font-bold text-slate-900">
                {!inspected
                  ? 'Invalid Invitation Link'
                  : inspected.reason === 'EXPIRED'
                    ? 'Invitation Expired'
                    : inspected.reason === 'ACCEPTED'
                      ? 'Invitation Already Used'
                      : 'Invitation Unavailable'}
              </h1>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                {!inspected
                  ? 'This invitation link could not be verified. Check the full URL or request a fresh invite from your administrator.'
                  : inspected.reason === 'ACCEPTED'
                    ? 'This invitation has already been accepted. Sign in with your workspace email to continue.'
                    : 'This invitation link is no longer active. Contact your company administrator for a new invitation.'}
              </p>
              <div className="mt-6 space-y-2.5">
                <Link href="/login" className={buttonClasses('primary', 'lg', 'w-full')}>
                  Go to Sign In
                </Link>
                <Link href="/request-access" className={buttonClasses('secondary', 'lg', 'w-full')}>
                  Request Workspace Access
                </Link>
              </div>
            </>
          ) : (
            <>
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary-50">
                <MailCheck className="h-6 w-6 text-primary-600" />
              </div>
              <h1 className="text-xl font-bold text-slate-900">Join {inspected.companyName}</h1>
              <p className="mt-1.5 mb-6 text-sm text-slate-600">
                You have been invited as <strong>{inspected.role}</strong>.
              </p>

              <AcceptInvitationClient
                token={token}
                invitedEmail={inspected.email}
                companyName={inspected.companyName}
                role={inspected.role}
                signedInEmail={currentUser?.email ?? null}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

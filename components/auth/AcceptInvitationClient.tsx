'use client';

import React, { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Input } from '@/components/ui/Input';
import { Button, buttonClasses } from '@/components/ui/Button';

export interface AcceptInvitationClientProps {
  token: string;
  invitedEmail: string;
  companyName: string;
  role: string;
  signedInEmail: string | null;
}

export function AcceptInvitationClient({
  token,
  invitedEmail,
  companyName,
  role,
  signedInEmail,
}: AcceptInvitationClientProps) {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accountExistsHint, setAccountExistsHint] = useState(false);

  const normalizedSignedIn = signedInEmail?.trim().toLowerCase() ?? null;
  const normalizedInvited = invitedEmail.trim().toLowerCase();
  const isMatchingSignedIn = normalizedSignedIn === normalizedInvited;
  const isDifferentSignedIn =
    normalizedSignedIn !== null && normalizedSignedIn !== normalizedInvited;

  async function handleAcceptSignedIn() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/invitations/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const payload = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      if (!res.ok) {
        setError(payload?.error?.message || 'Unable to accept invitation.');
        return;
      }
      router.push('/dashboard');
      router.refresh();
    } catch {
      setError('Network error while accepting invitation.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSignOutSwitch() {
    setLoading(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateAndAccept(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setAccountExistsHint(false);

    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/invitations/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, fullName, password }),
      });
      const payload = (await res.json().catch(() => null)) as {
        code?: string;
        data?: { signedIn?: boolean };
        error?: { message?: string };
      } | null;

      if (!res.ok) {
        if (payload?.code === 'ACCOUNT_EXISTS') {
          setAccountExistsHint(true);
        }
        setError(payload?.error?.message || 'Unable to accept invitation.');
        return;
      }

      if (payload?.data?.signedIn) {
        router.push('/dashboard');
        router.refresh();
      } else {
        router.push(`/login?next=${encodeURIComponent('/dashboard')}`);
      }
    } catch {
      setError('Network error creating your account.');
    } finally {
      setLoading(false);
    }
  }

  if (isDifferentSignedIn) {
    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-left text-xs text-amber-900">
          You are currently signed in as <strong>{signedInEmail}</strong>, but this invitation
          was issued strictly for <strong>{invitedEmail}</strong>.
        </div>
        <Button onClick={handleSignOutSwitch} loading={loading} size="lg" className="w-full">
          Sign out and switch account
        </Button>
      </div>
    );
  }

  if (isMatchingSignedIn) {
    return (
      <div className="space-y-4">
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-danger-200 bg-danger-50 p-3 text-left text-xs text-danger-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <div className="flex items-center gap-2 rounded-lg border border-success-200 bg-success-50 px-3.5 py-2.5 text-xs text-success-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-success-600" />
          Signed in as <strong>{signedInEmail}</strong>
        </div>
        <Button onClick={handleAcceptSignedIn} loading={loading} size="lg" className="w-full">
          Join {companyName} as {role}
        </Button>
      </div>
    );
  }

  const loginNextHref = `/login?next=${encodeURIComponent(`/invite/${token}`)}`;

  return (
    <div className="space-y-5 text-left">
      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-danger-200 bg-danger-50 p-3 text-xs text-danger-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p>{error}</p>
            {accountExistsHint && (
              <Link href={loginNextHref} className="mt-1 inline-block font-semibold underline">
                Sign in with your existing account
              </Link>
            )}
          </div>
        </div>
      )}

      <form onSubmit={handleCreateAndAccept} className="space-y-4">
        <Input
          label="Invited email"
          type="email"
          value={invitedEmail}
          disabled
          hint="Bound exclusively to this email address."
        />
        <Input
          label="Your full name"
          placeholder="Jordan Alvarez"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          required
          disabled={loading}
        />
        <Input
          label="Create password"
          type="password"
          placeholder="Minimum 8 characters"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoComplete="new-password"
          disabled={loading}
        />
        <Input
          label="Confirm password"
          type="password"
          placeholder="Re-enter password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          required
          autoComplete="new-password"
          disabled={loading}
        />
        <Button type="submit" loading={loading} size="lg" className="w-full">
          Create Account &amp; Join Workspace
        </Button>
      </form>

      <div className="border-t border-gray-100 pt-4 text-center text-xs text-gray-500">
        Already have a LoadFlow password?{' '}
        <Link href={loginNextHref} className={buttonClasses('ghost', 'xs', 'px-1.5 text-primary-600')}>
          Sign in to accept
        </Link>
      </div>
    </div>
  );
}

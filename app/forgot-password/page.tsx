'use client';

import React, { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { AlertCircle, BoxesIcon, CheckCircle2 } from 'lucide-react';
import { Input } from '@/components/ui/Input';
import { Button, buttonClasses } from '@/components/ui/Button';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentMessage, setSentMessage] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const payload = (await res.json().catch(() => null)) as {
        data?: { message?: string };
        error?: { message?: string };
      } | null;
      if (!res.ok) {
        setError(payload?.error?.message || 'Unable to submit password recovery request.');
        return;
      }
      setSentMessage(
        payload?.data?.message ||
          'If an active account exists for that email address, recovery instructions have been sent.'
      );
    } catch {
      setError('Network error while requesting password reset.');
    } finally {
      setLoading(false);
    }
  }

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
          <h1 className="text-xl font-semibold text-white">Reset your password</h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Enter your company account email to receive a reset link
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white p-8 shadow-2xl shadow-black/20">
          {sentMessage ? (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-lg border border-success-200 bg-success-50 p-4 text-sm text-success-900">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success-600" />
                <div>
                  <p>{sentMessage}</p>
                  <p className="mt-2 text-xs text-success-800">
                    Note: Password reset email delivery depends on custom SMTP and redirect URL
                    configuration in the authentication provider.
                  </p>
                </div>
              </div>
              <Link href="/login" className={buttonClasses('secondary', 'lg', 'w-full')}>
                Return to Sign In
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-danger-200 bg-danger-50 px-3.5 py-3 text-sm text-danger-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <Input
                label="Work email address"
                type="email"
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                disabled={loading}
              />

              <Button type="submit" loading={loading} size="lg" className="w-full">
                Send reset link
              </Button>

              <p className="text-center text-xs text-gray-500">
                Remembered your password?{' '}
                <Link href="/login" className="font-medium text-primary-600 hover:text-primary-700">
                  Sign in
                </Link>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

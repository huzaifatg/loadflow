'use client';

import React, { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { Button, buttonClasses } from '@/components/ui/Button';
import { FLEET_SIZE_OPTIONS, PLANNING_METHOD_OPTIONS } from '@/lib/site-config';

export function RequestAccessForm() {
  const [fullName, setFullName] = useState('');
  const [businessEmail, setBusinessEmail] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [jobRole, setJobRole] = useState('');
  const [fleetSize, setFleetSize] = useState('3-10');
  const [planningMethod, setPlanningMethod] = useState('spreadsheets');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // honeypot

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<{ deduplicated: boolean } | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    setFieldErrors({});
    setSubmitting(true);

    try {
      const res = await fetch('/api/access-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          businessEmail,
          companyName,
          jobRole,
          fleetSize,
          planningMethod,
          message,
          website,
        }),
      });

      const payload = (await res.json().catch(() => null)) as {
        data?: { deduplicated?: boolean };
        error?: { message?: string; fieldErrors?: Record<string, string> };
      } | null;

      if (!res.ok) {
        setFormError(payload?.error?.message || 'Unable to submit your request.');
        setFieldErrors(payload?.error?.fieldErrors || {});
        return;
      }

      setSubmitted({ deduplicated: Boolean(payload?.data?.deduplicated) });
    } catch {
      setFormError('Network error while submitting your request. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <div className="rounded-xl border border-success-200 bg-success-50/40 p-7">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-success-600" aria-hidden />
          <div>
            <h2 className="text-lg font-semibold text-gray-900">
              {submitted.deduplicated ? 'Request already on file' : 'Access request received'}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-gray-700">
              {submitted.deduplicated
                ? 'We already have a pending access request on file for this business email.'
                : 'Thank you for sharing your operation details. Your request is queued for manual review.'}{' '}
              When approved, an invitation link for your dedicated company workspace will be issued
              to <strong>{businessEmail}</strong>.
            </p>
            <p className="mt-2 text-xs text-gray-600">
              Note: Access reviews are handled manually during private preview (no automated emails
              are sent immediately upon submission).
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href="/api/demo" className={buttonClasses('primary', 'md')}>
                Explore interactive demo
              </a>
              <Link href="/" className={buttonClasses('secondary', 'md')}>
                Back to home
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      {formError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-danger-200 bg-danger-50 px-4 py-3 text-sm text-danger-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger-600" aria-hidden />
          <span>{formError}</span>
        </div>
      )}

      {/* Hidden anti-spam honeypot */}
      <div className="hidden" aria-hidden="true">
        <label htmlFor="req-website">Leave blank</label>
        <input
          id="req-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
        />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <Input
          label="Full name"
          placeholder="Jordan Alvarez"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          error={fieldErrors.fullName}
          required
          autoComplete="name"
          disabled={submitting}
        />
        <Input
          label="Business email"
          type="email"
          placeholder="jordan@northwinddist.com"
          value={businessEmail}
          onChange={(e) => setBusinessEmail(e.target.value)}
          error={fieldErrors.businessEmail}
          required
          autoComplete="email"
          disabled={submitting}
        />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <Input
          label="Company name"
          placeholder="Northwind Wholesale Distribution"
          value={companyName}
          onChange={(e) => setCompanyName(e.target.value)}
          error={fieldErrors.companyName}
          required
          autoComplete="organization"
          disabled={submitting}
        />
        <Input
          label="Job role"
          placeholder="Dispatch Lead / Operations Manager"
          value={jobRole}
          onChange={(e) => setJobRole(e.target.value)}
          error={fieldErrors.jobRole}
          required
          autoComplete="organization-title"
          disabled={submitting}
        />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <Select
          label="Approximate fleet size"
          value={fleetSize}
          onChange={(e) => setFleetSize(e.target.value)}
          options={[...FLEET_SIZE_OPTIONS]}
          error={fieldErrors.fleetSize}
          hint="Helps us understand your operational scale."
          required
          disabled={submitting}
        />
        <Select
          label="Current delivery planning method"
          value={planningMethod}
          onChange={(e) => setPlanningMethod(e.target.value)}
          options={[...PLANNING_METHOD_OPTIONS]}
          error={fieldErrors.planningMethod}
          hint="What you primarily rely on today."
          required
          disabled={submitting}
        />
      </div>

      <Textarea
        label="Notes about your delivery workflow (optional)"
        placeholder="Tell us about your order volume, truck types, or what you want to test."
        rows={3}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        error={fieldErrors.message}
        maxLength={2000}
        disabled={submitting}
      />

      <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-gray-500">
          By submitting, you acknowledge our{' '}
          <Link href="/privacy" className="underline hover:text-gray-800">
            Privacy Policy
          </Link>
          .
        </p>
        <Button type="submit" size="lg" loading={submitting}>
          Submit access request
        </Button>
      </div>
    </form>
  );
}

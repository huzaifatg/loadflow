'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { User, Building2, Bell, Save, Check, CreditCard } from 'lucide-react';
import type { Company, Role } from '@prisma/client';
import { toast } from 'sonner';
import { getSubscriptionMeta } from '@/lib/services/subscription';

function SettingsSection({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: React.ElementType;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="overflow-hidden">
      <div className="border-b border-gray-100 bg-gray-50/50 px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
            <Icon className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
            <p className="text-xs text-gray-500">{description}</p>
          </div>
        </div>
      </div>
      <div className="p-6">{children}</div>
    </Card>
  );
}

function ToggleSwitch({
  label,
  description,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between py-3">
      <div className="min-w-0 flex-1 pr-4">
        <p className="text-sm font-medium text-gray-900">{label}</p>
        <p className="text-xs text-gray-500 mt-0.5">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 ${
          disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
        } ${checked ? 'bg-primary-600' : 'bg-gray-200'}`}
      >
        <span
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

interface SettingsFormProps {
  email: string | undefined;
  company: Company | null;
  role: Role;
  isDemo: boolean;
}

export function SettingsForm({ email, company, role, isDemo }: SettingsFormProps) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const canEditCompany = !isDemo && (role === 'OWNER' || role === 'ADMIN');
  const canEditBilling = !isDemo && role === 'OWNER';

  const emailPrefix = email ? email.split('@')[0] : 'User';
  const defaultName = emailPrefix.charAt(0).toUpperCase() + emailPrefix.slice(1);
  const [fullName, setFullName] = useState(company?.fullName || defaultName);
  const [displayName, setDisplayName] = useState(company?.displayName || defaultName);
  const [phone, setPhone] = useState(company?.phone || '');

  const [companyName, setCompanyName] = useState(company?.name || '');
  const [billingEmail, setBillingEmail] = useState(company?.billingEmail || '');
  const [timezone, setTimezone] = useState(company?.timezone || 'America/Chicago');

  const [emailNotifications, setEmailNotifications] = useState(company?.emailNotifications ?? true);
  const [dispatchAlerts, setDispatchAlerts] = useState(company?.dispatchAlerts ?? true);
  const [weeklyReport, setWeeklyReport] = useState(company?.weeklyReport ?? false);
  const units = 'metric' as const;

  const subscriptionMeta = getSubscriptionMeta(company?.subscriptionStatus);

  async function handleSave() {
    if (!canEditCompany) return;
    setSaving(true);
    setSaved(false);

    try {
      const payload: Record<string, unknown> = {
        name: companyName,
        fullName,
        displayName,
        phone,
        timezone,
        units,
        emailNotifications,
        dispatchAlerts,
        weeklyReport,
      };
      if (canEditBilling) {
        payload.billingEmail = billingEmail;
      }

      const res = await fetch('/api/company', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setSaved(true);
        setTimeout(() => setSaved(false), 3000);
        toast.success('Settings saved successfully');
        router.refresh();
      } else {
        const data = (await res.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        toast.error(data.error?.message || 'Failed to save settings');
      }
    } catch (err) {
      console.error(err);
      toast.error('An unexpected error occurred');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {isDemo && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          Company settings cannot be modified in the public demonstration workspace.
        </div>
      )}

      {!isDemo && !canEditCompany && (
        <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-xs text-gray-700">
          You have the <strong>{role}</strong> role. Company configuration is read-only — contact a
          company Owner or Admin to request changes.
        </div>
      )}

      <SettingsSection
        icon={User}
        title="Workspace Contact Profile"
        description="Company-level contact details displayed across this workspace."
      >
        <div className="space-y-5">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-primary-500 to-primary-700 text-xl font-bold text-white shadow-lg shadow-primary-500/20">
              {fullName ? fullName.charAt(0).toUpperCase() : 'U'}
            </div>
            <div>
              <p className="text-sm font-medium text-gray-900">Your Workspace Role: {role}</p>
              <p className="text-xs text-gray-500">Signed in as {email || 'authenticated user'}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Input
              label="Primary Contact Name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Jane Smith"
              disabled={!canEditCompany}
            />
            <Input
              label="Sidebar Display Name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Northwind Dispatch"
              disabled={!canEditCompany}
            />
          </div>

          <Input
            label="Phone Number"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+1 (555) 000-0000"
            disabled={!canEditCompany}
          />
        </div>
      </SettingsSection>

      <SettingsSection
        icon={Building2}
        title="Company"
        description="Your organization details and regional settings."
      >
        <div className="space-y-5">
          <Input
            label="Company Name"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="Acme Logistics"
            disabled={!canEditCompany}
          />

          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Timezone</label>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              disabled={!canEditCompany}
              className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 shadow-sm transition-colors focus:border-primary-500 focus:ring-1 focus:ring-primary-500 disabled:bg-gray-50 disabled:text-gray-500"
            >
              <option value="America/New_York">Eastern Time (ET)</option>
              <option value="America/Chicago">Central Time (CT)</option>
              <option value="America/Denver">Mountain Time (MT)</option>
              <option value="America/Los_Angeles">Pacific Time (PT)</option>
              <option value="America/Phoenix">Arizona Time (AZ)</option>
              <option value="UTC">UTC</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Preferred Units</label>
            <div className="w-full rounded-lg border border-primary-200 bg-primary-50/50 px-4 py-2.5 text-sm font-medium text-primary-800">
              Metric (kg, km) — System Default
            </div>
          </div>
        </div>
      </SettingsSection>

      <SettingsSection
        icon={CreditCard}
        title="Workspace Subscription"
        description="Single company subscription covering all authorized members in this workspace."
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 bg-gray-50/60 px-4 py-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Status</p>
              <p className="mt-0.5 text-sm font-semibold text-gray-900">{subscriptionMeta.label}</p>
              <p className="mt-0.5 text-xs text-gray-600">{subscriptionMeta.description}</p>
            </div>
            <Badge tone={subscriptionMeta.tone} dot>
              {company?.subscriptionStatus ?? 'ACTIVE'}
            </Badge>
          </div>

          <Input
            label="Billing Contact Email"
            type="email"
            value={billingEmail}
            onChange={(e) => setBillingEmail(e.target.value)}
            placeholder="billing@company.com"
            disabled={!canEditBilling}
            hint={
              canEditBilling
                ? 'Company owner can update where future billing notices are directed.'
                : 'Managed by the workspace Owner. Automated payment/Stripe billing is not yet active.'
            }
          />
        </div>
      </SettingsSection>

      <SettingsSection
        icon={Bell}
        title="Notifications"
        description="Live dispatch alerts appear in the topbar notification bell; configure saved email digest preferences below (outbound email worker pending)."
      >
        <div className="divide-y divide-gray-100">
          <ToggleSwitch
            label="Email Notifications"
            description="Store email preference for delivery and load plan alerts."
            checked={emailNotifications}
            onChange={setEmailNotifications}
            disabled={!canEditCompany}
          />
          <ToggleSwitch
            label="Dispatch Alerts"
            description="Store preference for dispatched and completed load plan digests."
            checked={dispatchAlerts}
            onChange={setDispatchAlerts}
            disabled={!canEditCompany}
          />
          <ToggleSwitch
            label="Weekly Summary Report"
            description="Store preference for weekly operational digest."
            checked={weeklyReport}
            onChange={setWeeklyReport}
            disabled={!canEditCompany}
          />
        </div>
      </SettingsSection>

      {canEditCompany && (
        <div className="sticky bottom-4 z-20">
          <div className="flex items-center justify-end gap-3 rounded-xl border border-gray-200 bg-white/90 p-4 shadow-lg backdrop-blur-md">
            {saved && (
              <span className="flex items-center gap-1.5 text-sm font-medium text-emerald-600">
                <Check className="h-4 w-4" />
                Settings saved
              </span>
            )}
            <Button onClick={handleSave} loading={saving}>
              <Save className="mr-1.5 h-4 w-4" />
              Save Changes
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

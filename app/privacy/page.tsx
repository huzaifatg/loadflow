import React from 'react';
import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import { MarketingPageHeader, MarketingShell } from '@/components/marketing/MarketingShell';
import { ownerInput, siteConfig } from '@/lib/site-config';

export const metadata = {
  title: 'Privacy Policy | LoadFlow',
  description: 'How LoadFlow handles company, operator, and recipient shipment tracking data.',
};

export default function PrivacyPage() {
  const missingOwnerFields =
    !siteConfig.legalEntityName ||
    !siteConfig.registeredAddress ||
    !siteConfig.privacyEmail ||
    !siteConfig.hostingProvider;

  return (
    <MarketingShell>
      <MarketingPageHeader
        eyebrow="Legal & Trust"
        title="Privacy Policy"
        description={`Last updated: ${siteConfig.legalLastUpdated}. Describes data handling during LoadFlow's private preview.`}
      />

      <div className="mx-auto max-w-3xl space-y-8 px-5 py-12 text-sm leading-relaxed text-gray-700 lg:px-8">
        {missingOwnerFields && (
          <div className="flex items-start gap-3 rounded-xl border border-warning-200 bg-warning-50 p-4 text-warning-900">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning-600" aria-hidden />
            <div>
              <p className="font-semibold">Pre-launch owner notice</p>
              <p className="mt-1 text-xs text-warning-800">
                Legal entity identity, registered address, privacy contact email, and hosting details
                contain placeholders below and must be configured before broad public launch.
              </p>
            </div>
          </div>
        )}

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">1. Data Controller</h2>
          <p>
            LoadFlow is operated by{' '}
            <strong>{ownerInput(siteConfig.legalEntityName, 'Legal Entity Name')}</strong>,{' '}
            {ownerInput(siteConfig.registeredAddress, 'Registered Office Address')}.
          </p>
          <p>
            Privacy inquiries:{' '}
            <strong>{ownerInput(siteConfig.privacyEmail, 'Privacy Contact Email')}</strong>.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">2. Information We Collect</h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>Access request details:</strong> name, business email, company name, job role,
              fleet size, current planning method, and optional notes submitted at{' '}
              <Link href="/request-access" className="text-primary-700 underline">
                /request-access
              </Link>
              .
            </li>
            <li>
              <strong>Account &amp; workspace membership records:</strong> email address, user ID,
              company membership, and workspace role managed via Supabase Authentication and PostgreSQL.
            </li>
            <li>
              <strong>Operational records entered by a customer company:</strong> vehicles, drivers,
              delivery orders, recipient names/addresses, load plans, CSV imports, and activity logs.
            </li>
            <li>
              <strong>Public shipment tracking metadata:</strong> hashed tracking tokens and
              access timestamps when recipients view a shared tracking link.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">3. How Data Is Isolated and Shared</h2>
          <p>
            Each customer company’s operational data is scoped to its workspace (`companyId`) in the
            application layer, and Row Level Security policies are defined on PostgreSQL tables for
            direct authenticated database access. Infrastructure hosting:{' '}
            <strong>{ownerInput(siteConfig.hostingProvider, 'Cloud & Database Hosting Region')}</strong>.
          </p>
          <p>
            Public tracking pages expose only the specific delivery status, schedule/ETA, and
            customer-visible milestones associated with an active secret token. Driver phone numbers,
            license details, and internal notes are not exposed on public tracking pages.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">4. Demo Environment Notice</h2>
          <p>
            The interactive demo workspace is a shared demonstration environment containing sample
            logistics records. Do not enter real customer addresses, personal data, or confidential
            business information into the demo workspace.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">5. Retention &amp; Deletion Requests</h2>
          <p>
            To request correction, export, or deletion of access request records or workspace data,
            contact <strong>{ownerInput(siteConfig.privacyEmail, 'Privacy Contact Email')}</strong>.
          </p>
        </section>
      </div>
    </MarketingShell>
  );
}

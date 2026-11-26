import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { MarketingPageHeader, MarketingShell } from '@/components/marketing/MarketingShell';
import { ownerInput, siteConfig } from '@/lib/site-config';

export const metadata = {
  title: 'Terms of Service | LoadFlow',
  description: 'Terms governing LoadFlow private preview workspaces and the public demo.',
};

export default function TermsPage() {
  const missingOwnerFields =
    !siteConfig.legalEntityName ||
    !siteConfig.registeredAddress ||
    !siteConfig.contactEmail ||
    !siteConfig.governingLaw;

  return (
    <MarketingShell>
      <MarketingPageHeader
        eyebrow="Legal & Trust"
        title="Terms of Service"
        description={`Last updated: ${siteConfig.legalLastUpdated}. Applies to private preview access and the demonstration workspace.`}
      />

      <div className="mx-auto max-w-3xl space-y-8 px-5 py-12 text-sm leading-relaxed text-gray-700 lg:px-8">
        {missingOwnerFields && (
          <div className="flex items-start gap-3 rounded-xl border border-warning-200 bg-warning-50 p-4 text-warning-900">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning-600" aria-hidden />
            <div>
              <p className="font-semibold">Pre-launch owner notice</p>
              <p className="mt-1 text-xs text-warning-800">
                Legal entity, registered address, governing law, and support contact contain
                placeholders below that must be completed by the product owner before commercial launch.
              </p>
            </div>
          </div>
        )}

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">1. Provider &amp; Scope</h2>
          <p>
            LoadFlow is provided by{' '}
            <strong>{ownerInput(siteConfig.legalEntityName, 'Legal Entity Name')}</strong>,{' '}
            {ownerInput(siteConfig.registeredAddress, 'Registered Office Address')}. Questions may
            be directed to{' '}
            <strong>{ownerInput(siteConfig.contactEmail, 'Support / Legal Email')}</strong>.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">2. Invite-Only Private Preview</h2>
          <p>
            Access to customer workspaces is currently granted by invitation following review of an
            access request. Submitting a request does not guarantee workspace provisioning.
            Unauthorized attempts to register accounts, bypass invitation checks, or probe other
            workspaces are prohibited.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">3. Customer Responsibilities</h2>
          <p>
            Each customer company is responsible for maintaining the accuracy of truck payload
            capacities, driver eligibility, and shipment milestones entered into LoadFlow. LoadFlow
            provides planning suggestions and capacity checks based strictly on user-entered data
            and does not verify road safety, legal weight limits, or driver licensing.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">4. Public Demo Workspace</h2>
          <p>
            The interactive demo is provided solely for product evaluation. Administrative and
            destructive actions are disabled in demo mode, and demonstration records may be reset
            periodically without notice.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">5. Governing Law</h2>
          <p>
            These terms are governed by the laws of{' '}
            <strong>{ownerInput(siteConfig.governingLaw, 'Governing Jurisdiction / Country')}</strong>.
          </p>
        </section>
      </div>
    </MarketingShell>
  );
}

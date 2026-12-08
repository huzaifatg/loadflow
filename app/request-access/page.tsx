import React from 'react';
import { MarketingPageHeader, MarketingShell } from '@/components/marketing/MarketingShell';
import { RequestAccessForm } from '@/components/marketing/RequestAccessForm';
import { buttonClasses } from '@/components/ui/Button';

export const metadata = {
  title: 'Request Access | LoadFlow',
  description: 'Apply for invite-only private preview access to LoadFlow for your distribution or fleet operation.',
};

export default function RequestAccessPage() {
  return (
    <MarketingShell>
      <MarketingPageHeader
        eyebrow="Private Preview"
        title="Request workspace access"
        description="LoadFlow onboards new SMB distribution and logistics companies by invitation. Share a few details about your operation below."
      />

      <div className="mx-auto grid max-w-5xl gap-10 px-5 py-12 lg:grid-cols-12 lg:px-8">
        <div className="rounded-xl border border-gray-200 bg-white p-6 sm:p-8 lg:col-span-8">
          <RequestAccessForm />
        </div>

        <aside className="space-y-5 lg:col-span-4">
          <div className="rounded-xl border border-gray-200 bg-gray-50 p-6">
            <h2 className="text-sm font-semibold text-gray-900">How onboarding works</h2>
            <ol className="mt-3 list-decimal space-y-2.5 pl-4 text-xs leading-relaxed text-gray-600">
              <li>Submit your company and current dispatch workflow details.</li>
              <li>Our team reviews fit and provisions a dedicated company workspace.</li>
              <li>You receive a single-use invitation link to create your owner login and invite dispatchers.</li>
            </ol>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-6">
            <h2 className="text-sm font-semibold text-gray-900">Want to explore first?</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-gray-600">
              Launch the shared interactive demo workspace populated with sample trucks, drivers,
              load plans, and tracking links.
            </p>
            <a href="/api/demo" className={buttonClasses('secondary', 'md', 'mt-4 w-full')}>
              Explore interactive demo
            </a>
          </div>
        </aside>
      </div>
    </MarketingShell>
  );
}

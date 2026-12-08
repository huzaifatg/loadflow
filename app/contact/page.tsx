import React from 'react';
import Link from 'next/link';
import { ArrowRight, Building2, Mail, PlayCircle } from 'lucide-react';
import { buttonClasses } from '@/components/ui/Button';
import { MarketingPageHeader, MarketingShell } from '@/components/marketing/MarketingShell';
import { ownerInput, siteConfig } from '@/lib/site-config';

export const metadata = {
  title: 'Contact | LoadFlow',
  description: 'Request private preview access or reach the LoadFlow team.',
};

export default function ContactPage() {
  return (
    <MarketingShell>
      <MarketingPageHeader
        eyebrow="Get in touch"
        title="Contact LoadFlow"
        description="LoadFlow is onboarding SMB logistics and distribution teams through private preview invitations."
      />

      <div className="mx-auto grid max-w-4xl gap-6 px-5 py-12 md:grid-cols-2 lg:px-8">
        <div className="rounded-xl border border-gray-200 bg-white p-6">
          <h2 className="text-base font-semibold text-gray-900">Evaluate or request a workspace</h2>
          <p className="mt-2 text-sm leading-relaxed text-gray-600">
            For fastest onboarding, submit your fleet details via our access request form or try the
            interactive demo workspace immediately.
          </p>
          <div className="mt-6 flex flex-col gap-3">
            <Link href="/request-access" className={buttonClasses('primary', 'lg', 'w-full')}>
              Request private preview access
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <a href="/api/demo" className={buttonClasses('secondary', 'lg', 'w-full')}>
              <PlayCircle className="h-4 w-4" aria-hidden />
              Explore interactive demo
            </a>
          </div>
        </div>

        <div className="rounded-xl border border-gray-200 bg-gray-50 p-6 space-y-4">
          <h2 className="text-base font-semibold text-gray-900">Company details</h2>
          <div className="flex items-start gap-3 text-sm text-gray-700">
            <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" aria-hidden />
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Operator</p>
              <p className="mt-0.5 font-medium">
                {ownerInput(siteConfig.legalEntityName, 'Legal Entity Name')}
              </p>
              <p className="mt-0.5 text-xs text-gray-600">
                {ownerInput(siteConfig.registeredAddress, 'Registered Office Address')}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 text-sm text-gray-700">
            <Mail className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" aria-hidden />
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                Direct inquiries
              </p>
              <p className="mt-0.5 font-medium">
                {ownerInput(siteConfig.contactEmail, 'Contact Email')}
              </p>
            </div>
          </div>
        </div>
      </div>
    </MarketingShell>
  );
}

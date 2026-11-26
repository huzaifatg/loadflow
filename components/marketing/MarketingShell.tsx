import React from 'react';
import { MarketingNav } from './MarketingNav';
import { MarketingFooter } from './MarketingFooter';

export function MarketingShell({
  children,
  isAuthenticated = false,
}: {
  children: React.ReactNode;
  isAuthenticated?: boolean;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-white text-gray-900">
      <MarketingNav isAuthenticated={isAuthenticated} />
      <main className="flex-1">{children}</main>
      <MarketingFooter />
    </div>
  );
}

/** Consistent heading block for secondary public pages (legal, contact, access). */
export function MarketingPageHeader({
  eyebrow,
  title,
  description,
}: {
  eyebrow?: string;
  title: string;
  description?: React.ReactNode;
}) {
  return (
    <div className="border-b border-gray-200 bg-gray-50">
      <div className="mx-auto max-w-3xl px-5 py-12 lg:px-8">
        {eyebrow && (
          <p className="text-xs font-semibold uppercase tracking-wider text-primary-700">{eyebrow}</p>
        )}
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-gray-900 sm:text-4xl">{title}</h1>
        {description && <div className="mt-3 text-base leading-relaxed text-gray-600">{description}</div>}
      </div>
    </div>
  );
}

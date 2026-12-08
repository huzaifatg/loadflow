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
    <div className="flex min-h-screen flex-col bg-editorial-bg text-editorial-ink">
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
    <div className="border-b border-editorial-border bg-editorial-subtle/75">
      <div className="mx-auto max-w-3xl px-5 py-14 lg:px-8">
        {eyebrow && (
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-primary-700">
            {eyebrow}
          </p>
        )}
        <h1 className="mt-2.5 text-3xl font-semibold tracking-[-0.025em] text-editorial-ink sm:text-4xl">
          {title}
        </h1>
        {description && (
          <div className="mt-3 text-base leading-relaxed text-editorial-muted">{description}</div>
        )}
      </div>
    </div>
  );
}

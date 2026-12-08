import React from 'react';
import Link from 'next/link';
import { BoxesIcon } from 'lucide-react';
import { siteConfig } from '@/lib/site-config';

const COLUMNS = [
  {
    title: 'Product',
    links: [
      { label: 'Home', href: '/' },
      { label: 'Features', href: '/#features' },
      { label: 'How It Works', href: '/#how-it-works' },
      { label: 'Who It’s For', href: '/#who-its-for' },
      { label: 'Explore Demo', href: '/api/demo', external: true },
    ],
  },
  {
    title: 'Access',
    links: [
      { label: 'Request access', href: '/request-access' },
      { label: 'Sign in', href: '/login' },
      { label: 'Forgot password', href: '/forgot-password' },
    ],
  },
  {
    title: 'Company',
    links: [
      { label: 'Contact', href: '/contact' },
      { label: 'Privacy Policy', href: '/privacy' },
      { label: 'Terms of Service', href: '/terms' },
    ],
  },
];

export function MarketingFooter() {
  const year = new Date().getFullYear();
  const owner = siteConfig.legalEntityName ?? 'LoadFlow';

  return (
    <footer className="border-t border-editorial-border bg-editorial-subtle/60">
      <div className="mx-auto grid max-w-6xl gap-12 px-5 py-14 md:grid-cols-5 lg:px-8">
        <div className="md:col-span-2">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0b1220] text-white">
              <BoxesIcon className="h-4 w-4" aria-hidden />
            </span>
            <span className="text-[15px] font-semibold tracking-[-0.02em] text-editorial-ink">
              LoadFlow
            </span>
          </Link>
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-editorial-muted">
            Operational dispatch and capacity-based load planning for distributors running their own
            delivery fleet. Currently onboarding in private preview.
          </p>
        </div>

        {COLUMNS.map((col) => (
          <div key={col.title}>
            <h2 className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-editorial-muted">
              {col.title}
            </h2>
            <ul className="mt-4 space-y-2.5">
              {col.links.map((link) => (
                <li key={link.label}>
                  {'external' in link && link.external ? (
                    <a
                      href={link.href}
                      className="text-sm text-editorial-muted transition-colors duration-150 hover:text-editorial-ink"
                    >
                      {link.label}
                    </a>
                  ) : (
                    <Link
                      href={link.href}
                      className="text-sm text-editorial-muted transition-colors duration-150 hover:text-editorial-ink"
                    >
                      {link.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-editorial-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-5 text-xs text-editorial-muted sm:flex-row sm:items-center sm:justify-between lg:px-8">
          <p>
            © {year} {owner}. All rights reserved.
          </p>
          <p className="font-mono text-[11px] tracking-wide">
            Private Preview · Dispatch &amp; Load Planning
          </p>
        </div>
      </div>
    </footer>
  );
}

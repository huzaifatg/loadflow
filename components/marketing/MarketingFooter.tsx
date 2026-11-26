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
    <footer className="border-t border-gray-200 bg-gray-50">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 md:grid-cols-5 lg:px-8">
        <div className="md:col-span-2">
          <Link href="/" className="inline-flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-600 text-white">
              <BoxesIcon className="h-4 w-4" aria-hidden />
            </span>
            <span className="text-base font-semibold text-gray-900">LoadFlow</span>
          </Link>
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-gray-600">
            Dispatch and load planning for businesses that deliver with their own vehicles.
            Currently in private preview.
          </p>
        </div>

        {COLUMNS.map((col) => (
          <div key={col.title}>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-500">{col.title}</h2>
            <ul className="mt-3 space-y-2">
              {col.links.map((link) => (
                <li key={link.label}>
                  {'external' in link && link.external ? (
                    <a href={link.href} className="text-sm text-gray-600 hover:text-gray-900">
                      {link.label}
                    </a>
                  ) : (
                    <Link href={link.href} className="text-sm text-gray-600 hover:text-gray-900">
                      {link.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-gray-200">
        <p className="mx-auto max-w-6xl px-5 py-5 text-xs text-gray-500 lg:px-8">
          © {year} {owner}. All rights reserved.
        </p>
      </div>
    </footer>
  );
}

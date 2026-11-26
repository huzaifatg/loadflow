'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BoxesIcon, Menu, X } from 'lucide-react';
import { buttonClasses } from '@/components/ui/Button';

const NAV_LINKS = [
  { label: 'Features', href: '/#features', anchorId: 'features' },
  { label: 'How It Works', href: '/#how-it-works', anchorId: 'how-it-works' },
  { label: 'Who It’s For', href: '/#who-its-for', anchorId: 'who-its-for' },
  { label: 'Contact', href: '/contact' },
];

export function MarketingNav({ isAuthenticated = false }: { isAuthenticated?: boolean }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  function handleNavClick(
    e: React.MouseEvent<HTMLAnchorElement>,
    link: (typeof NAV_LINKS)[number]
  ) {
    setOpen(false);
    if (link.anchorId && pathname === '/') {
      const target = document.getElementById(link.anchorId);
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        window.history.replaceState(null, '', `/#${link.anchorId}`);
      }
    }
  }

  return (
    <header className="sticky top-0 z-40 border-b border-gray-200/80 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 lg:px-8">
        <Link href="/" className="flex items-center gap-2" aria-label="LoadFlow home">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-600 text-white">
            <BoxesIcon className="h-4 w-4" aria-hidden />
          </span>
          <span className="text-base font-semibold tracking-tight text-gray-900">LoadFlow</span>
        </Link>

        <nav className="hidden items-center gap-7 md:flex" aria-label="Main">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={(e) => handleNavClick(e, link)}
              className="text-sm text-gray-600 transition-colors hover:text-gray-900"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <Link href={isAuthenticated ? '/dashboard' : '/login'} className={buttonClasses('ghost', 'md')}>
            {isAuthenticated ? 'Open Dashboard' : 'Sign in'}
          </Link>
          <a href="/api/demo" className={buttonClasses('secondary', 'md')}>
            Explore demo
          </a>
          <Link href="/request-access" className={buttonClasses('primary', 'md')}>
            Request access
          </Link>
        </div>

        <button
          type="button"
          className="rounded-lg p-2 text-gray-600 hover:bg-gray-100 md:hidden"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open && (
        <div className="border-t border-gray-200 bg-white px-5 py-4 md:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={(e) => handleNavClick(e, link)}
                className="rounded-md px-2 py-2 text-sm text-gray-700 hover:bg-gray-50"
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="mt-3 grid gap-2 border-t border-gray-100 pt-3">
            <Link
              href="/request-access"
              onClick={() => setOpen(false)}
              className={buttonClasses('primary', 'lg', 'w-full')}
            >
              Request access
            </Link>
            <a href="/api/demo" className={buttonClasses('secondary', 'lg', 'w-full')}>
              Explore demo
            </a>
            <Link
              href={isAuthenticated ? '/dashboard' : '/login'}
              onClick={() => setOpen(false)}
              className={buttonClasses('ghost', 'lg', 'w-full')}
            >
              {isAuthenticated ? 'Open Dashboard' : 'Sign in'}
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

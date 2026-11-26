'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BoxesIcon, Menu, X } from 'lucide-react';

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
    <header className="sticky top-0 z-40 border-b border-editorial-border/90 bg-editorial-bg/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 lg:px-8">
        <Link href="/" className="group flex items-center gap-2.5" aria-label="LoadFlow home">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0b1220] text-white shadow-xs transition-colors duration-150 group-hover:bg-primary-600">
            <BoxesIcon className="h-4 w-4" aria-hidden />
          </span>
          <span className="text-[15px] font-semibold tracking-[-0.02em] text-editorial-ink">
            LoadFlow
          </span>
        </Link>

        <nav className="hidden items-center gap-5 md:flex lg:gap-7" aria-label="Main">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={(e) => handleNavClick(e, link)}
              className="whitespace-nowrap text-[13.5px] font-medium text-editorial-muted transition-colors duration-150 hover:text-editorial-ink"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex lg:gap-2.5">
          <Link
            href={isAuthenticated ? '/dashboard' : '/login'}
            className="whitespace-nowrap rounded-lg px-2 py-1.5 text-[13.5px] font-medium text-editorial-muted transition-colors duration-150 hover:text-editorial-ink lg:px-2.5"
          >
            {isAuthenticated ? 'Open Dashboard' : 'Sign in'}
          </Link>
          <a
            href="/api/demo"
            className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-lg border border-editorial-border-strong bg-white px-3 text-[13.5px] font-medium text-editorial-ink shadow-2xs transition-colors duration-150 hover:bg-editorial-subtle lg:px-3.5"
          >
            Explore demo
          </a>
          <Link
            href="/request-access"
            className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-lg bg-[#0b1220] px-3.5 text-[13.5px] font-medium text-white shadow-xs transition-colors duration-150 hover:bg-[#192338] lg:px-4"
          >
            Request access
          </Link>
        </div>

        <button
          type="button"
          className="rounded-lg p-2 text-editorial-muted transition-colors duration-150 hover:bg-editorial-subtle hover:text-editorial-ink md:hidden"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open && (
        <div className="border-t border-editorial-border bg-editorial-bg px-5 py-5 md:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={(e) => handleNavClick(e, link)}
                className="rounded-lg px-2.5 py-2.5 text-sm font-medium text-editorial-ink transition-colors hover:bg-editorial-subtle"
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="mt-4 grid gap-2.5 border-t border-editorial-border pt-4">
            <Link
              href="/request-access"
              onClick={() => setOpen(false)}
              className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-[#0b1220] px-4 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[#192338]"
            >
              Request access
            </Link>
            <a
              href="/api/demo"
              className="inline-flex h-10 w-full items-center justify-center rounded-lg border border-editorial-border-strong bg-white px-4 text-sm font-medium text-editorial-ink shadow-2xs transition-colors hover:bg-editorial-subtle"
            >
              Explore demo
            </a>
            <Link
              href={isAuthenticated ? '/dashboard' : '/login'}
              onClick={() => setOpen(false)}
              className="inline-flex h-10 w-full items-center justify-center rounded-lg px-4 text-sm font-medium text-editorial-muted transition-colors hover:bg-editorial-subtle hover:text-editorial-ink"
            >
              {isAuthenticated ? 'Open Dashboard' : 'Sign in'}
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

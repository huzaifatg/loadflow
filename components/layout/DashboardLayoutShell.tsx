'use client';

import React, { useState, useCallback, useMemo, useEffect, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { Sidebar } from '@/components/layout/Sidebar';
import { Topbar } from '@/components/layout/Topbar';
import { MobileNav } from '@/components/layout/MobileNav';
import { CommandPalette } from '@/components/layout/CommandPalette';
import { DemoBanner } from '@/components/layout/DemoBanner';
import { cn } from '@/lib/utils';

export interface ShellBreadcrumb {
  label: string;
  href?: string;
}

const ROOT_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  dispatch: 'Dispatch Board',
  deliveries: 'Deliveries',
  trucks: 'Trucks',
  drivers: 'Drivers',
  loads: 'Load Plans',
  settings: 'Settings',
  import: 'CSV Import',
  automations: 'Automations',
  guide: 'Guide',
};

const SUB_LABELS: Record<string, string> = {
  new: 'New',
  recommend: 'Recommendations',
  optimize: 'Load Optimizer',
  calendar: 'Dispatch Calendar',
  executions: 'Execution History',
};

function buildBreadcrumbs(pathname: string): {
  title: string;
  breadcrumbs: ShellBreadcrumb[];
} {
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length === 0) {
    return { title: 'Dashboard', breadcrumbs: [{ label: 'Dashboard' }] };
  }

  const crumbs: ShellBreadcrumb[] = [];
  let accum = '';

  segments.forEach((seg, idx) => {
    accum += `/${seg}`;
    const isLast = idx === segments.length - 1;
    let label = ROOT_LABELS[seg] || SUB_LABELS[seg];
    if (!label) {
      if (seg.startsWith('demo-')) {
        label = 'Demo Workflow';
      } else if (segments[0] === 'automations' && idx === 1) {
        label = 'Workflow Studio';
      } else {
        label = seg.length > 10 ? `#${seg.slice(-6).toUpperCase()}` : seg;
      }
    }
    crumbs.push({
      label,
      href: isLast ? undefined : accum,
    });
  });

  const title = crumbs[crumbs.length - 1]?.label || 'LoadFlow';
  return { title, breadcrumbs: crumbs };
}

const SIDEBAR_STORAGE_KEY = 'lf_sidebar_collapsed';
const SIDEBAR_CHANGE_EVENT = 'lf:sidebar-collapsed-change';
let memorySidebarCollapsed = false;

function subscribeSidebarCollapsed(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === SIDEBAR_STORAGE_KEY) {
      callback();
    }
  };
  window.addEventListener('storage', handleStorage);
  window.addEventListener(SIDEBAR_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener(SIDEBAR_CHANGE_EVENT, callback);
  };
}

function getSidebarCollapsedSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (saved === '1' || saved === '0') {
      memorySidebarCollapsed = saved === '1';
      return memorySidebarCollapsed;
    }
  } catch {
    // Ignore storage access errors (fall back to in-memory toggle state)
  }
  return memorySidebarCollapsed;
}

function getServerSidebarCollapsedSnapshot(): boolean {
  return false;
}

export function DashboardLayoutShell({
  children,
  userName,
  userEmail,
  userInitial,
  companyName = 'LoadFlow Workspace',
  isDemo = false,
  isPlatformAdmin = false,
}: {
  children: React.ReactNode;
  userName: string;
  userEmail: string;
  userInitial: string;
  companyName?: string;
  isDemo?: boolean;
  isPlatformAdmin?: boolean;
}) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const isCollapsed = useSyncExternalStore(
    subscribeSidebarCollapsed,
    getSidebarCollapsedSnapshot,
    getServerSidebarCollapsedSnapshot
  );

  const toggleCollapsed = useCallback(() => {
    const next = !getSidebarCollapsedSnapshot();
    memorySidebarCollapsed = next;
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Ignore storage access errors
    }
    window.dispatchEvent(new Event(SIDEBAR_CHANGE_EVENT));
  }, []);

  const toggleSidebar = useCallback(
    () => setSidebarOpen((prev) => !prev),
    []
  );
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);
  const openCommandPalette = useCallback(() => setCommandOpen(true), []);
  const closeCommandPalette = useCallback(() => setCommandOpen(false), []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
        return;
      }

      if (
        (e.metaKey || e.ctrlKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'b'
      ) {
        const target = e.target as HTMLElement | null;
        const isEditable =
          !!target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable);
        if (!isEditable) {
          e.preventDefault();
          if (window.innerWidth >= 768) {
            toggleCollapsed();
          } else {
            toggleSidebar();
          }
        }
        return;
      }

      if (e.key === 'Escape' && sidebarOpen) {
        e.preventDefault();
        closeSidebar();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [sidebarOpen, toggleCollapsed, toggleSidebar, closeSidebar]);

  const { title, breadcrumbs } = useMemo(
    () => buildBreadcrumbs(pathname),
    [pathname]
  );

  return (
    <div className="min-h-screen bg-canvas overflow-x-clip">
      <Sidebar
        isOpen={sidebarOpen}
        isCollapsed={isCollapsed}
        onClose={closeSidebar}
        companyName={companyName}
        isDemo={isDemo}
        isPlatformAdmin={isPlatformAdmin}
      />

      <div
        className={cn(
          'flex min-h-screen min-w-0 flex-col transition-[padding] duration-200 ease-in-out',
          isCollapsed ? 'md:pl-[68px]' : 'md:pl-[252px]'
        )}
      >
        <Topbar
          title={title}
          breadcrumbs={breadcrumbs}
          userName={userName}
          userEmail={userEmail}
          userInitial={userInitial}
          isSidebarCollapsed={isCollapsed}
          onToggleCollapse={toggleCollapsed}
          isMobileMenuOpen={sidebarOpen}
          onMenuToggle={toggleSidebar}
          onOpenSearch={openCommandPalette}
        />

        {isDemo && <DemoBanner />}

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 md:px-8 md:py-7 pb-24 md:pb-10">
          {children}
        </main>
      </div>

      <MobileNav />

      <CommandPalette isOpen={commandOpen} onClose={closeCommandPalette} />
    </div>
  );
}

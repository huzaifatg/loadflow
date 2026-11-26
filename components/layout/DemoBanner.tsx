'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, ArrowRight, LogOut } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { buttonClasses } from '@/components/ui/Button';

export function DemoBanner() {
  const router = useRouter();
  const [exiting, setExiting] = useState(false);

  async function handleExitDemo() {
    setExiting(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.push('/');
      router.refresh();
    } finally {
      setExiting(false);
    }
  }

  return (
    <div
      role="region"
      aria-label="Demonstration workspace notice"
      className="border-b border-amber-200 bg-amber-50/95 px-4 py-2.5 sm:px-6 md:px-8"
    >
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
        <div className="flex items-start gap-2 sm:items-center">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 sm:mt-0" aria-hidden />
          <p className="leading-snug">
            <strong>Interactive Demo Workspace:</strong> Sample data resets periodically and is
            shared for evaluation. Company settings edits, deletions, and destructive bulk actions
            are disabled. Do not enter real customer records.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link href="/request-access" className={buttonClasses('primary', 'xs')}>
            Request Private Workspace
            <ArrowRight className="h-3 w-3" aria-hidden />
          </Link>
          <button
            type="button"
            onClick={handleExitDemo}
            disabled={exiting}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 text-xs font-medium text-amber-900 hover:bg-amber-100/70 disabled:opacity-50 cursor-pointer"
          >
            <LogOut className="h-3 w-3" aria-hidden />
            {exiting ? 'Exiting...' : 'Exit Demo'}
          </button>
        </div>
      </div>
    </div>
  );
}

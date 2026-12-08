'use client';

import React, { useSyncExternalStore } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Circle,
  ArrowRight,
  BookOpen,
  X,
} from 'lucide-react';
import { Card, CardHeader, CardContent } from '@/components/ui/Card';
import { ButtonLink } from '@/components/ui/Button';
import {
  computeOnboardingProgress,
  type OnboardingWorkspaceMetrics,
} from '@/lib/guidance/help-content';
import { cn } from '@/lib/utils';

const DISMISS_EVENT = 'lf:onboarding-dismissed-change';

function getStorageKey(companyId: string): string {
  return `lf_onboarding_dismissed_${companyId}`;
}

function subscribeDismissed(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleStorage = (e: StorageEvent) => {
    if (e.key === null || e.key.startsWith('lf_onboarding_dismissed_')) {
      callback();
    }
  };
  window.addEventListener('storage', handleStorage);
  window.addEventListener(DISMISS_EVENT, callback);
  return () => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener(DISMISS_EVENT, callback);
  };
}

let memoryDismissedCompanyId: string | null = null;

function readDismissed(companyId: string): boolean {
  if (typeof window === 'undefined') return false;
  if (memoryDismissedCompanyId === companyId) return true;
  try {
    return window.localStorage.getItem(getStorageKey(companyId)) === '1';
  } catch {
    return false;
  }
}

export interface OnboardingChecklistProps {
  companyId: string;
  isDemo?: boolean;
  metrics: OnboardingWorkspaceMetrics;
}

export function OnboardingChecklist({
  companyId,
  isDemo = false,
  metrics,
}: OnboardingChecklistProps) {
  const dismissed = useSyncExternalStore(
    subscribeDismissed,
    () => readDismissed(companyId),
    () => false
  );

  const progress = computeOnboardingProgress(metrics);

  // Never clutter demo sessions, completed workspaces, or dismissed views
  if (isDemo || progress.isComplete || dismissed) {
    return null;
  }

  const handleDismiss = () => {
    memoryDismissedCompanyId = companyId;
    try {
      window.localStorage.setItem(getStorageKey(companyId), '1');
    } catch {
      // Ignore storage access errors
    }
    window.dispatchEvent(new Event(DISMISS_EVENT));
  };

  const next = progress.nextStep;

  return (
    <Card className="border-primary-200/80 bg-gradient-to-br from-primary-50/40 via-white to-white">
      <CardHeader
        title="Workspace Setup Guide"
        description={`${progress.completedCount} of ${progress.totalCount} core workflow milestones completed from your workspace data`}
        bordered
        actions={
          <div className="flex items-center gap-2">
            <ButtonLink href="/guide#getting-started" variant="secondary" size="xs">
              <BookOpen className="h-3.5 w-3.5 text-primary-600" />
              Read Guide
            </ButtonLink>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss setup guide"
              title="Dismiss setup checklist (you can still access /guide anytime)"
              className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 cursor-pointer transition-colors"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        }
      />

      <CardContent className="space-y-4">
        {/* Progress meter */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-gray-700">
              Getting started progress
            </span>
            <span className="font-semibold text-primary-700 tabular-nums">
              {progress.percentComplete}%
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-200/80">
            <div
              className="h-full rounded-full bg-primary-600 transition-all duration-300"
              style={{ width: `${progress.percentComplete}%` }}
            />
          </div>
        </div>

        {/* Highlighted next action */}
        {next && (
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-primary-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center">
            <div className="min-w-0">
              <span className="inline-flex items-center rounded-full bg-primary-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary-700">
                Next Step {next.stepNumber} of {progress.totalCount}
              </span>
              <h3 className="mt-1.5 text-sm font-semibold text-gray-900">
                {next.title}
              </h3>
              <p className="mt-0.5 text-xs text-gray-500">{next.description}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {next.secondaryHref && next.secondaryLabel && (
                <ButtonLink href={next.secondaryHref} variant="secondary" size="sm">
                  {next.secondaryLabel}
                </ButtonLink>
              )}
              <ButtonLink href={next.href} variant="primary" size="sm">
                {next.actionLabel}
                <ArrowRight className="h-3.5 w-3.5" />
              </ButtonLink>
            </div>
          </div>
        )}

        {/* Compact milestone track */}
        <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {progress.steps.map((step) => {
            const isNext = next?.id === step.id;
            return (
              <li key={step.id}>
                <Link
                  href={step.href}
                  className={cn(
                    'flex items-center gap-2 rounded-lg border px-3 py-2 text-xs transition-colors',
                    step.completed
                      ? 'border-emerald-200/80 bg-emerald-50/40 text-emerald-900'
                      : isNext
                        ? 'border-primary-300 bg-primary-50/50 text-primary-900 font-semibold'
                        : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
                  )}
                >
                  {step.completed ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <Circle
                      className={cn(
                        'h-4 w-4 shrink-0',
                        isNext ? 'text-primary-600' : 'text-gray-300'
                      )}
                    />
                  )}
                  <span className="truncate">
                    {step.stepNumber}. {step.title}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}

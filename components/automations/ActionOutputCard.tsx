'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Bell,
  BoxesIcon,
  CheckCircle2,
  ClipboardCheck,
  Info,
  RefreshCw,
  Truck,
  AlertTriangle,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import type {
  ActionOutputPayload,
  LoadProposalOutputPayload,
  ProposalRevalidationResult,
} from '@/lib/automations/types';

interface ActionOutputCardProps {
  output: ActionOutputPayload;
  executionId?: string | null;
  stepId?: string;
  isDryRun?: boolean;
}

export function ActionOutputCard({
  output,
  executionId,
  stepId,
  isDryRun = false,
}: ActionOutputCardProps) {
  const [revalidating, setRevalidating] = useState(false);
  const [revalidation, setRevalidation] = useState<ProposalRevalidationResult | null>(null);
  const [revalidateError, setRevalidateError] = useState<string | null>(null);

  async function handleRevalidate(proposal: LoadProposalOutputPayload) {
    setRevalidating(true);
    setRevalidateError(null);
    try {
      const targetId = executionId ?? '00000000-0000-4000-8000-000000000000';
      const res = await fetch(`/api/automations/executions/${targetId}/revalidate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stepId, proposal }),
      });
      const json = await res.json();
      if (!res.ok) {
        setRevalidateError(json.error?.message || json.error || 'Could not revalidate proposal.');
        return;
      }
      setRevalidation(json.revalidation as ProposalRevalidationResult);
    } catch {
      setRevalidateError('Network error while checking live availability.');
    } finally {
      setRevalidating(false);
    }
  }

  if (output.kind === 'LOAD_PROPOSAL') {
    const isSyntheticSample =
      isDryRun && output.plans.some((p) => p.truckId.startsWith('00000000-0000-4000-8000-'));
    const canRevalidateLive = output.plans.length > 0 && !isSyntheticSample;

    return (
      <div className="rounded-xl border border-primary-200/80 bg-primary-50/20 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-100 text-primary-700">
              <BoxesIcon className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-gray-900">
                Optimized Load Proposal — {output.targetDateLabel}
              </p>
              <p className="text-[11px] text-gray-500">{output.assumptions}</p>
            </div>
          </div>
          <Badge tone="info" size="sm">
            {isDryRun ? 'Dry-Run Proposal Preview' : 'Proposal for Review'}
          </Badge>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="rounded-lg border border-gray-200/80 bg-white px-2.5 py-1.5">
            <p className="text-[10px] font-medium text-gray-500">Planned Groups</p>
            <p className="font-bold text-gray-900 tabular-nums">{output.stats.plansCreated}</p>
          </div>
          <div className="rounded-lg border border-gray-200/80 bg-white px-2.5 py-1.5">
            <p className="text-[10px] font-medium text-gray-500">Matched Deliveries</p>
            <p className="font-bold text-gray-900 tabular-nums">
              {output.stats.assignedCount} / {output.stats.totalDeliveries}
            </p>
          </div>
          <div className="rounded-lg border border-gray-200/80 bg-white px-2.5 py-1.5">
            <p className="text-[10px] font-medium text-gray-500">Avg Utilization</p>
            <p className="font-bold text-gray-900 tabular-nums">{output.stats.avgUtilization}%</p>
          </div>
          <div className="rounded-lg border border-gray-200/80 bg-white px-2.5 py-1.5">
            <p className="text-[10px] font-medium text-gray-500">Remaining Unassigned</p>
            <p className="font-bold text-gray-900 tabular-nums">{output.stats.unassignedCount}</p>
          </div>
        </div>

        {output.plans.length > 0 && (
          <div className="space-y-2">
            {output.plans.map((plan) => (
              <div
                key={plan.truckId}
                className="rounded-lg border border-gray-200 bg-white p-2.5 text-xs space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-gray-900">
                    <Truck className="h-3.5 w-3.5 text-gray-500" />
                    <span>{plan.truckName}</span>
                    <span className="text-[11px] font-normal text-gray-500">
                      ({plan.truckPlateNumber})
                    </span>
                  </div>
                  <Badge
                    tone={plan.utilizationPct >= 80 ? 'success' : plan.utilizationPct >= 50 ? 'info' : 'warning'}
                    size="sm"
                  >
                    {plan.utilizationPct}% payload • {plan.totalWeight} / {plan.truckCapacity} kg
                  </Badge>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {plan.deliveries.map((d) => (
                    <span
                      key={d.id}
                      className="inline-flex items-center rounded border border-gray-200 bg-gray-50 px-2 py-0.5 text-[11px] text-gray-700"
                    >
                      {d.customerName} ({d.weight} kg)
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {output.unassigned.length > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-xs">
            <p className="font-semibold text-amber-900">
              Unassigned deliveries ({output.unassigned.length})
            </p>
            <ul className="mt-1 space-y-0.5 text-[11px] text-amber-800">
              {output.unassigned.slice(0, 5).map((u) => (
                <li key={u.id}>
                  {u.customerName} ({u.weight} kg): {u.reason}
                </li>
              ))}
            </ul>
          </div>
        )}

        {revalidation && (
          <div
            className={`rounded-lg border p-2.5 text-xs ${
              revalidation.stillValid
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            <p className="font-semibold flex items-center gap-1.5">
              {revalidation.stillValid ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              )}
              <span>
                {revalidation.stillValid
                  ? 'All proposed deliveries and trucks remain currently available.'
                  : `${revalidation.staleReasons.length} workspace change(s) detected since proposal generation:`}
              </span>
            </p>
            {!revalidation.stillValid && revalidation.staleReasons.length > 0 && (
              <ul className="mt-1 list-disc pl-4 space-y-0.5 text-[11px]">
                {revalidation.staleReasons.slice(0, 5).map((reason, idx) => (
                  <li key={idx}>{reason}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {revalidateError && (
          <p className="text-[11px] text-rose-700">{revalidateError}</p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {canRevalidateLive ? (
            <Button
              variant="secondary"
              size="xs"
              loading={revalidating}
              onClick={() => handleRevalidate(output)}
            >
              <RefreshCw className="h-3 w-3" />
              Check Current Availability
            </Button>
          ) : (
            <span className="text-[11px] text-gray-500">
              {isSyntheticSample
                ? 'Switch to Workspace Data test mode to check live truck/delivery availability.'
                : 'No grouped allocations to revalidate.'}
            </span>
          )}
          <Link
            href={output.reviewHref || '/loads/optimize'}
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary-600 hover:text-primary-700"
          >
            <span>Open in Load Optimizer</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    );
  }

  if (output.kind === 'INTERNAL_NOTIFICATION') {
    const isWarn = output.severity === 'warning';
    return (
      <div
        className={`rounded-xl border p-3.5 text-xs space-y-2 ${
          isWarn ? 'border-amber-200 bg-amber-50/50' : 'border-sky-200 bg-sky-50/40'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-gray-900">
            {isWarn ? (
              <Bell className="h-3.5 w-3.5 text-amber-600" />
            ) : (
              <Info className="h-3.5 w-3.5 text-sky-600" />
            )}
            <span>{output.title}</span>
          </div>
          <Badge tone={isWarn ? 'warning' : 'info'} size="sm">
            {isDryRun ? 'Previewed Alert' : 'Notification Center'}
          </Badge>
        </div>
        <p className="text-gray-700">{output.message}</p>
        {output.targetHref && (
          <Link
            href={output.targetHref}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary-600 hover:text-primary-700"
          >
            <span>View linked record</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        )}
      </div>
    );
  }

  // FOLLOWUP_SUMMARY
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-4 text-xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold text-gray-900">
          <ClipboardCheck className="h-4 w-4 text-emerald-600" />
          <span>{output.headline}</span>
        </div>
        <Badge tone="neutral" size="sm">
          {isDryRun ? 'Summary Preview' : 'Operational Summary'}
        </Badge>
      </div>

      {output.breakdown && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5">
            <p className="text-[10px] text-gray-500">Delivered</p>
            <p className="font-bold text-emerald-700 tabular-nums">
              {output.breakdown.deliveredCount}
            </p>
          </div>
          <div className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5">
            <p className="text-[10px] text-gray-500">Failed Attempt</p>
            <p className="font-bold text-amber-700 tabular-nums">
              {output.breakdown.failedAttemptCount}
            </p>
          </div>
          <div className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5">
            <p className="text-[10px] text-gray-500">Returned</p>
            <p className="font-bold text-rose-700 tabular-nums">
              {output.breakdown.returnedCount}
            </p>
          </div>
          <div className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5">
            <p className="text-[10px] text-gray-500">Not Attempted</p>
            <p className="font-bold text-gray-700 tabular-nums">
              {output.breakdown.notAttemptedCount}
            </p>
          </div>
        </div>
      )}

      {output.followUpItems.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
            Follow-up candidates
          </p>
          {output.followUpItems.map((item) => (
            <div
              key={item.deliveryId}
              className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2"
            >
              <div className="min-w-0">
                <p className="font-semibold text-gray-900 truncate">{item.customerName}</p>
                <p className="text-[11px] text-gray-500">
                  {item.status}
                  {item.reasonLabel ? ` • ${item.reasonLabel}` : ''}
                </p>
              </div>
              <Link
                href={item.href}
                className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-primary-600 hover:text-primary-700"
              >
                <span>Recover</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          ))}
        </div>
      )}

      {output.primaryHref && (
        <div className="pt-0.5">
          <Link
            href={output.primaryHref}
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary-600 hover:text-primary-700"
          >
            <span>Open Operational Exception Center</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}
    </div>
  );
}

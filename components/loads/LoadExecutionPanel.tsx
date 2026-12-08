'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import {
  CheckCircle2,
  XCircle,
  RotateCcw,
  Clock,
  AlertTriangle,
  Edit2,
  Flag,
  ChevronDown,
  ChevronUp,
  Info,
  ArrowRight,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardHeader, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Textarea } from '@/components/ui/Textarea';
import { ContextualHelp } from '@/components/ui/ContextualHelp';
import { cn } from '@/lib/utils';
import {
  EXECUTION_OUTCOME_META,
  FAILURE_REASON_LABELS,
} from '@/lib/ui/status';
import {
  FAILURE_REASONS,
  FAILURE_REASON_META,
  computeReconciliationSummary,
  type ExecutionOutcomeValue,
  type FailureReasonValue,
} from '@/lib/services/delivery-execution';

export interface ExecutionStopAttemptView {
  id: string;
  attemptNumber: number;
  outcome: ExecutionOutcomeValue | string;
  reasonCode: FailureReasonValue | string | null;
  reasonDetail: string | null;
  notes: string | null;
  occurredAt: string | null;
  recordedAt: string;
  recordedByLabel: string | null;
  correctionCount: number;
}

export interface ExecutionStopView {
  deliveryId: string;
  sortOrder: number;
  customerName: string;
  deliveryAddress: string;
  weight: number;
  itemCount: number;
  itemSummary: string;
  currentStatus: string;
  attempt: ExecutionStopAttemptView | null;
}

export interface LoadExecutionPanelProps {
  loadPlanId: string;
  planStatus: 'DISPATCHED' | 'COMPLETED';
  dispatchedAt: string | null;
  reconciledAt: string | null;
  stops: ExecutionStopView[];
}

const ISSUE_OUTCOMES: { value: ExecutionOutcomeValue; label: string }[] = [
  { value: 'FAILED_ATTEMPT', label: 'Failed Delivery Attempt' },
  { value: 'RETURNED', label: 'Returned Shipment' },
  { value: 'NOT_ATTEMPTED', label: 'Not Attempted' },
];

export function LoadExecutionPanel({
  loadPlanId,
  planStatus,
  reconciledAt,
  stops,
}: LoadExecutionPanelProps) {
  const router = useRouter();
  const isDispatched = planStatus === 'DISPATCHED';
  const isCompleted = planStatus === 'COMPLETED';

  const summary = computeReconciliationSummary(
    stops.map((s) => ({
      deliveryId: s.deliveryId,
      customerName: s.customerName,
      status: s.currentStatus,
    })),
    stops
      .filter((s) => s.attempt !== null)
      .map((s) => ({
        deliveryId: s.deliveryId,
        outcome: s.attempt!.outcome,
      }))
  );

  const recordedCount = summary.totalDispatched - summary.awaitingOutcomeCount;
  const progressPct =
    summary.totalDispatched > 0
      ? Math.round((recordedCount / summary.totalDispatched) * 100)
      : 0;

  const isLegacyUnrecorded =
    isCompleted && !reconciledAt && stops.every((s) => s.attempt === null);

  // Selected delivery IDs for explicit bulk "Confirm Delivered"
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBulkOpen, setConfirmBulkOpen] = useState(false);
  const [confirmReconcileOpen, setConfirmReconcileOpen] = useState(false);
  const [reconcileNotes, setReconcileNotes] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Inline issue / edit form state (at most one stop open at a time)
  const [editingStopId, setEditingStopId] = useState<string | null>(null);
  const [formOutcome, setFormOutcome] = useState<ExecutionOutcomeValue>('FAILED_ATTEMPT');
  const [formReasonCode, setFormReasonCode] = useState<FailureReasonValue>('RECIPIENT_UNAVAILABLE');
  const [formReasonDetail, setFormReasonDetail] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formOccurredAt, setFormOccurredAt] = useState('');

  const awaitingStops = stops.filter(
    (s) => s.currentStatus === 'IN_TRANSIT' && !s.attempt
  );
  const awaitingIdSet = new Set(awaitingStops.map((s) => s.deliveryId));
  const eligibleSelectedIds = selectedIds.filter((id) => awaitingIdSet.has(id));

  function toggleSelection(deliveryId: string) {
    setSelectedIds((prev) =>
      prev.includes(deliveryId)
        ? prev.filter((id) => id !== deliveryId)
        : [...prev, deliveryId]
    );
  }

  function toggleAllAwaiting() {
    if (eligibleSelectedIds.length === awaitingStops.length && awaitingStops.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(awaitingStops.map((s) => s.deliveryId));
    }
  }

  function openIssueForm(stop: ExecutionStopView, editExisting: boolean) {
    setEditingStopId(stop.deliveryId);
    if (editExisting && stop.attempt) {
      setFormOutcome(stop.attempt.outcome as ExecutionOutcomeValue);
      setFormReasonCode(
        (stop.attempt.reasonCode as FailureReasonValue) || 'RECIPIENT_UNAVAILABLE'
      );
      setFormReasonDetail(stop.attempt.reasonDetail || '');
      setFormNotes(stop.attempt.notes || '');
      setFormOccurredAt(
        stop.attempt.occurredAt
          ? new Date(stop.attempt.occurredAt).toISOString().slice(0, 16)
          : ''
      );
    } else {
      setFormOutcome('FAILED_ATTEMPT');
      setFormReasonCode('RECIPIENT_UNAVAILABLE');
      setFormReasonDetail('');
      setFormNotes('');
      setFormOccurredAt('');
    }
  }

  async function submitSingleOutcome(
    deliveryId: string,
    payload: {
      outcome: ExecutionOutcomeValue;
      reasonCode?: FailureReasonValue | null;
      reasonDetail?: string | null;
      notes?: string | null;
      occurredAt?: string | null;
    }
  ) {
    if (busyId) return;
    setBusyId(deliveryId);
    try {
      const res = await fetch(`/api/loads/${loadPlanId}/execution`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deliveryId,
          outcome: payload.outcome,
          reasonCode: payload.outcome === 'DELIVERED' ? null : payload.reasonCode,
          reasonDetail:
            payload.outcome === 'DELIVERED' ? null : payload.reasonDetail || null,
          notes: payload.notes || null,
          occurredAt: payload.occurredAt
            ? new Date(payload.occurredAt).toISOString()
            : null,
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error || 'Failed to record delivery outcome');
        return;
      }

      if (data?.idempotent) {
        toast.info('Delivery outcome is already up to date.');
      } else if (data?.corrected) {
        toast.success('Delivery outcome updated and correction logged.');
      } else {
        toast.success(
          `Recorded: ${EXECUTION_OUTCOME_META[payload.outcome]?.label ?? payload.outcome}`
        );
      }

      setEditingStopId(null);
      setSelectedIds((prev) => prev.filter((id) => id !== deliveryId));
      router.refresh();
    } catch (e) {
      console.error(e);
      toast.error('Network error while saving execution outcome');
    } finally {
      setBusyId(null);
    }
  }

  async function handleBulkDelivered() {
    if (busyId || eligibleSelectedIds.length === 0) return;
    setBusyId('bulk');
    try {
      const res = await fetch(`/api/loads/${loadPlanId}/execution`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'bulk_delivered',
          deliveryIds: eligibleSelectedIds,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error || 'Failed to confirm selected deliveries');
        setConfirmBulkOpen(false);
        return;
      }

      toast.success(
        `Confirmed ${data.updatedIds?.length ?? 0} selected ${
          data.updatedIds?.length === 1 ? 'delivery' : 'deliveries'
        } as delivered`
      );
      setSelectedIds([]);
      setConfirmBulkOpen(false);
      router.refresh();
    } catch (e) {
      console.error(e);
      toast.error('Error recording bulk delivery confirmation');
    } finally {
      setBusyId(null);
    }
  }

  async function handleReconcileAndClose() {
    if (busyId) return;
    setBusyId('reconcile');
    try {
      const res = await fetch(`/api/loads/${loadPlanId}/reconcile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          notes: reconcileNotes.trim() ? reconcileNotes.trim() : undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error || 'Unable to close load plan');
        setConfirmReconcileOpen(false);
        return;
      }

      toast.success('Load plan reconciled and closed');
      setConfirmReconcileOpen(false);
      router.refresh();
    } catch (e) {
      console.error(e);
      toast.error('Error closing load plan');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <ConfirmDialog
        isOpen={confirmBulkOpen}
        onClose={() => setConfirmBulkOpen(false)}
        onConfirm={handleBulkDelivered}
        loading={busyId === 'bulk'}
        tone="success"
        title={`Confirm ${eligibleSelectedIds.length} Selected Deliveries as Delivered?`}
        description="Only the deliveries you explicitly selected below will be recorded as Delivered. Unselected or already-recorded stops remain unchanged."
        consequences={[
          ...stops
            .filter((s) => eligibleSelectedIds.includes(s.deliveryId))
            .slice(0, 5)
            .map((s) => `Stop #${s.sortOrder + 1}: ${s.customerName} (${s.weight} kg)`),
          ...(eligibleSelectedIds.length > 5
            ? [`...and ${eligibleSelectedIds.length - 5} more selected deliveries`]
            : []),
        ]}
        confirmLabel="Confirm Selected Delivered"
      />

      <ConfirmDialog
        isOpen={confirmReconcileOpen}
        onClose={() => setConfirmReconcileOpen(false)}
        onConfirm={handleReconcileAndClose}
        loading={busyId === 'reconcile'}
        tone={summary.unsuccessfulCount > 0 ? 'warning' : 'success'}
        title="Reconcile & Close Load Plan?"
        description={
          summary.unsuccessfulCount > 0
            ? 'All stop outcomes are recorded. Closing releases the truck and driver while leaving unsuccessful deliveries open for recovery.'
            : 'All dispatched deliveries are confirmed delivered. Closing finalizes execution history and releases fleet resources.'
        }
        consequences={[
          `${summary.deliveredCount} of ${summary.totalDispatched} deliveries marked DELIVERED`,
          ...(summary.failedAttemptCount > 0
            ? [`${summary.failedAttemptCount} failed attempt(s) remain FAILED for follow-up`]
            : []),
          ...(summary.returnedCount > 0
            ? [`${summary.returnedCount} returned shipment(s) require manual review before re-planning`]
            : []),
          ...(summary.notAttemptedCount > 0
            ? [`${summary.notAttemptedCount} not-attempted delivery(s) remain FAILED for follow-up`]
            : []),
          'Assigned truck and driver are released to AVAILABLE (unless active on another dispatched plan).',
        ]}
        confirmLabel="Reconcile & Close Load"
      />

      <Card>
        <CardHeader
          title="Delivery Execution & Load Reconciliation"
          description={
            isCompleted
              ? isLegacyUnrecorded
                ? 'Legacy completed load plan — historical stop records preserved'
                : 'Closed execution record and stop-by-stop reconciliation outcomes'
              : 'Record actual stop outcomes individually or by selection before reconciling and closing this load'
          }
          bordered
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <ContextualHelp
                topic="delivery-execution"
                variant="link"
                label="How reconciliation works"
                align="right"
              />
              {isDispatched && (
                <Button
                  type="button"
                  variant={summary.canReconcile ? 'success' : 'secondary'}
                  size="sm"
                  disabled={!summary.canReconcile || busyId !== null}
                  onClick={() => setConfirmReconcileOpen(true)}
                  title={
                    summary.canReconcile
                      ? 'All stops resolved — reconcile and close load plan'
                      : `Record remaining ${summary.awaitingOutcomeCount} awaiting stop outcome(s) first`
                  }
                >
                  <Flag className="h-3.5 w-3.5" />
                  Reconcile &amp; Close Load
                </Button>
              )}
              {isCompleted && reconciledAt && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Reconciled {format(new Date(reconciledAt), 'MMM d, h:mm a')}
                </span>
              )}
            </div>
          }
        />

        <CardContent className="space-y-4">
          {isLegacyUnrecorded ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-gray-200 bg-gray-50 p-3.5 text-xs text-gray-600">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" />
              <div>
                <p className="font-semibold text-gray-800">
                  Legacy completed load plan
                </p>
                <p className="mt-0.5">
                  This load plan was closed before stop-level execution outcome tracking was introduced. Delivery statuses reflect their recorded values without fabricated attempt records.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Concise Summary Strip & Progress Bar */}
              <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-gray-800">
                    Execution Progress:{' '}
                    <span className="tabular-nums">
                      {recordedCount} / {summary.totalDispatched}
                    </span>{' '}
                    stops resolved ({progressPct}%)
                  </span>
                  {isDispatched && summary.awaitingOutcomeCount > 0 && (
                    <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                      <Clock className="h-3.5 w-3.5" />
                      {summary.awaitingOutcomeCount} awaiting outcome before closure
                    </span>
                  )}
                  {isDispatched && summary.canReconcile && (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Ready to reconcile &amp; close
                    </span>
                  )}
                </div>

                {isDispatched && (
                  <p className="text-[11px] text-gray-500">
                    Close a dispatched load only after recording every stop’s outcome. Unsuccessful stops remain open for recovery and re-planning.
                  </p>
                )}

                <div className="h-2 w-full overflow-hidden rounded-full bg-gray-200">
                  <div
                    className={cn(
                      'h-full rounded-full transition-all duration-300',
                      summary.awaitingOutcomeCount === 0
                        ? 'bg-emerald-600'
                        : 'bg-primary-600'
                    )}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-1 sm:grid-cols-5">
                  <div className="rounded-lg border border-gray-200 bg-white px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">
                      Dispatched
                    </p>
                    <p className="mt-0.5 text-base font-bold text-gray-900 tabular-nums">
                      {summary.totalDispatched}
                    </p>
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                      Delivered
                    </p>
                    <p className="mt-0.5 text-base font-bold text-emerald-800 tabular-nums">
                      {summary.deliveredCount}
                    </p>
                  </div>
                  <div className="rounded-lg border border-rose-200 bg-rose-50/40 px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-rose-700">
                      Unsuccessful
                    </p>
                    <p className="mt-0.5 text-base font-bold text-rose-800 tabular-nums">
                      {summary.unsuccessfulCount}
                    </p>
                  </div>
                  <div className="rounded-lg border border-amber-200 bg-amber-50/40 px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-800">
                      Awaiting
                    </p>
                    <p className="mt-0.5 text-base font-bold text-amber-900 tabular-nums">
                      {summary.awaitingOutcomeCount}
                    </p>
                  </div>
                  <div className="rounded-lg border border-gray-200 bg-white px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">
                      Follow-Up Open
                    </p>
                    <p className="mt-0.5 text-base font-bold text-gray-900 tabular-nums">
                      {summary.followUpRequiredCount}
                    </p>
                  </div>
                </div>

                {isDispatched && summary.canReconcile && (
                  <div className="pt-1">
                    <label className="block text-[11px] font-medium text-gray-600 mb-1">
                      Optional Closing Notes
                    </label>
                    <input
                      type="text"
                      value={reconcileNotes}
                      onChange={(e) => setReconcileNotes(e.target.value)}
                      placeholder="Add optional trip summary or reconciliation note before closing..."
                      maxLength={500}
                      className="w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-900 placeholder:text-gray-400 focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
                    />
                  </div>
                )}
              </div>

              {/* Explicit Bulk Action Bar for Awaiting Stops */}
              {isDispatched && awaitingStops.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-4 py-2.5">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-gray-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={
                        eligibleSelectedIds.length === awaitingStops.length &&
                        awaitingStops.length > 0
                      }
                      onChange={toggleAllAwaiting}
                      className="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500 cursor-pointer"
                    />
                    <span>
                      Select all awaiting stops ({awaitingStops.length})
                    </span>
                  </label>

                  <div className="flex items-center gap-2">
                    {eligibleSelectedIds.length > 0 ? (
                      <>
                        <span className="text-xs font-semibold text-primary-700 tabular-nums">
                          {eligibleSelectedIds.length} selected
                        </span>
                        <Button
                          type="button"
                          variant="success"
                          size="sm"
                          disabled={busyId !== null}
                          onClick={() => setConfirmBulkOpen(true)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Confirm Selected Delivered
                        </Button>
                      </>
                    ) : (
                      <span className="text-xs text-gray-500">
                        Check delivered stops for batch confirmation, or record stops individually below.
                      </span>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {/* Integrated Stop-by-Stop List */}
          <div className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white overflow-hidden">
            {stops.length === 0 ? (
              <p className="p-6 text-center text-xs text-gray-500">
                No deliveries associated with this load plan.
              </p>
            ) : (
              stops.map((stop) => {
                const attempt = stop.attempt;
                const isCancelled = stop.currentStatus === 'CANCELLED';
                const isAwaiting =
                  isDispatched && !attempt && stop.currentStatus === 'IN_TRANSIT';
                const isSelected = eligibleSelectedIds.includes(stop.deliveryId);
                const isExpanded = editingStopId === stop.deliveryId;
                const isFollowUpOpen =
                  stop.currentStatus === 'FAILED' ||
                  stop.currentStatus === 'RETURNED';
                const outcomeMeta = attempt
                  ? EXECUTION_OUTCOME_META[attempt.outcome]
                  : null;
                const reasonText =
                  attempt?.reasonCode
                    ? `${FAILURE_REASON_LABELS[attempt.reasonCode] ?? attempt.reasonCode}${attempt.reasonDetail ? `: ${attempt.reasonDetail}` : ''}`
                    : null;

                return (
                  <div
                    key={stop.deliveryId}
                    className={cn(
                      'p-4 transition-colors',
                      isExpanded ? 'bg-gray-50/70' : 'hover:bg-gray-50/40'
                    )}
                  >
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      {/* Left: Stop identity + address + attempt info */}
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        {isAwaiting ? (
                          <input
                            type="checkbox"
                            aria-label={`Select ${stop.customerName} for bulk delivered`}
                            checked={isSelected}
                            onChange={() => toggleSelection(stop.deliveryId)}
                            className="mt-1 h-4 w-4 shrink-0 rounded border-gray-300 text-primary-600 focus:ring-primary-500 cursor-pointer"
                          />
                        ) : (
                          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gray-100 text-[10px] font-bold text-gray-600 tabular-nums">
                            {stop.sortOrder + 1}
                          </span>
                        )}

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-semibold text-gray-400 tabular-nums">
                              Stop #{stop.sortOrder + 1}
                            </span>
                            <Link
                              href={`/deliveries/${stop.deliveryId}`}
                              className="text-sm font-semibold text-gray-900 hover:text-primary-600 underline decoration-gray-300 underline-offset-2"
                            >
                              {stop.customerName}
                            </Link>
                            <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] font-semibold text-gray-700 tabular-nums">
                              {stop.weight.toLocaleString(undefined, {
                                maximumFractionDigits: 1,
                              })}{' '}
                              kg
                            </span>
                            {stop.itemSummary && (
                              <span className="text-xs text-gray-500 truncate max-w-[260px]">
                                {stop.itemSummary}
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-gray-600">
                            {stop.deliveryAddress}
                          </p>

                          {/* Recorded Attempt Summary */}
                          {attempt && (
                            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                              {outcomeMeta && (
                                <Badge tone={outcomeMeta.tone} size="sm" dot>
                                  {outcomeMeta.label}
                                </Badge>
                              )}
                              {reasonText && (
                                <span className="font-medium text-gray-800">
                                  {reasonText}
                                </span>
                              )}
                              <span className="text-[11px] text-gray-500 tabular-nums">
                                Recorded {format(new Date(attempt.recordedAt), 'MMM d, h:mm a')}
                                {attempt.occurredAt
                                  ? ` (occurred ${format(new Date(attempt.occurredAt), 'MMM d, h:mm a')})`
                                  : ''}
                              </span>
                              {attempt.recordedByLabel && (
                                <span className="text-[11px] text-gray-400">
                                  by {attempt.recordedByLabel}
                                </span>
                              )}
                              {attempt.correctionCount > 0 && (
                                <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-600">
                                  Corrected {attempt.correctionCount}×
                                </span>
                              )}
                            </div>
                          )}

                          {attempt?.notes && (
                            <p className="mt-1 rounded-md border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs text-gray-700">
                              <span className="font-semibold text-gray-600">Internal note: </span>
                              {attempt.notes}
                            </p>
                          )}

                          {/* Follow-up guidance when unsuccessful */}
                          {isFollowUpOpen && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                              <span className="inline-flex items-center gap-1 font-medium text-amber-800">
                                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                                {isCompleted
                                  ? 'Follow-up required — reopen for re-planning or cancel'
                                  : 'Follow-up required after this load plan is reconciled & closed'}
                              </span>
                              <Link
                                href={`/deliveries/${stop.deliveryId}`}
                                className="inline-flex items-center gap-1 font-semibold text-primary-600 hover:text-primary-700"
                              >
                                Open delivery recovery <ArrowRight className="h-3 w-3" />
                              </Link>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Right: Current Delivery Status + Actions */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <StatusBadge domain="delivery" status={stop.currentStatus} />

                        {isAwaiting && !isExpanded && (
                          <>
                            <Button
                              type="button"
                              variant="success"
                              size="sm"
                              disabled={busyId !== null}
                              loading={busyId === stop.deliveryId}
                              onClick={() =>
                                submitSingleOutcome(stop.deliveryId, {
                                  outcome: 'DELIVERED',
                                })
                              }
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Delivered
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              disabled={busyId !== null}
                              onClick={() => openIssueForm(stop, false)}
                            >
                              <XCircle className="h-3.5 w-3.5 text-amber-600" />
                              Record Issue
                              <ChevronDown className="h-3.5 w-3.5 text-gray-400" />
                            </Button>
                          </>
                        )}

                        {isDispatched && attempt && !isCancelled && !isExpanded && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busyId !== null}
                            onClick={() => openIssueForm(stop, true)}
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                            Edit Outcome
                          </Button>
                        )}

                        {isExpanded && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setEditingStopId(null)}
                          >
                            Close
                            <ChevronUp className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Inline Outcome Recording / Correction Panel */}
                    {isDispatched && isExpanded && (
                      <div className="mt-4 rounded-xl border border-gray-200 bg-white p-4 space-y-3 shadow-2xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-2.5">
                          <p className="text-xs font-semibold text-gray-900">
                            {attempt
                              ? `Update Recorded Outcome (Attempt #${attempt.attemptNumber})`
                              : `Record Unsuccessful Execution Outcome — ${stop.customerName}`}
                          </p>
                          {attempt && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-gray-500">
                              <RotateCcw className="h-3 w-3" />
                              Previous value is preserved in correction history
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                          <div>
                            <label className="block text-xs font-medium text-gray-700 mb-1">
                              Execution Outcome
                            </label>
                            <select
                              aria-label="Execution Outcome"
                              value={formOutcome}
                              onChange={(e) =>
                                setFormOutcome(e.target.value as ExecutionOutcomeValue)
                              }
                              className="w-full h-9 rounded-lg border border-gray-300 bg-white px-3 text-xs font-medium text-gray-900 focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
                            >
                              {attempt && (
                                <option value="DELIVERED">Delivered Successfully</option>
                              )}
                              {ISSUE_OUTCOMES.map((o) => (
                                <option key={o.value} value={o.value}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          {formOutcome !== 'DELIVERED' && (
                            <div>
                              <label className="block text-xs font-medium text-gray-700 mb-1">
                                Structured Reason *
                              </label>
                              <select
                                aria-label="Failure Reason"
                                value={formReasonCode}
                                onChange={(e) =>
                                  setFormReasonCode(e.target.value as FailureReasonValue)
                                }
                                className="w-full h-9 rounded-lg border border-gray-300 bg-white px-3 text-xs font-medium text-gray-900 focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
                              >
                                {FAILURE_REASONS.map((code) => (
                                  <option key={code} value={code}>
                                    {FAILURE_REASON_META[code].label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          <div>
                            <label className="block text-xs font-medium text-gray-700 mb-1">
                              Actual Occurrence Time (Optional)
                            </label>
                            <input
                              type="datetime-local"
                              value={formOccurredAt}
                              onChange={(e) => setFormOccurredAt(e.target.value)}
                              className="w-full h-9 rounded-lg border border-gray-300 bg-white px-3 text-xs text-gray-900 focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
                            />
                          </div>
                        </div>

                        {formOutcome !== 'DELIVERED' && formReasonCode === 'OTHER' && (
                          <div>
                            <label className="block text-xs font-medium text-gray-700 mb-1">
                              Reason Explanation (Required when Other is selected) *
                            </label>
                            <input
                              type="text"
                              value={formReasonDetail}
                              onChange={(e) => setFormReasonDetail(e.target.value)}
                              placeholder="Briefly describe why delivery was unsuccessful (at least 3 characters)..."
                              maxLength={300}
                              className="w-full h-9 rounded-lg border border-gray-300 bg-white px-3 text-xs text-gray-900 placeholder:text-gray-400 focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
                            />
                          </div>
                        )}

                        {formOutcome !== 'DELIVERED' &&
                          (formOutcome === 'RETURNED' ||
                            formReasonCode === 'DAMAGED_GOODS') && (
                            <p className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                              Returned or damaged goods require manual inspection confirmation before the delivery can be re-planned.
                            </p>
                          )}

                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">
                            Operational Notes (Private — never exposed on public customer tracking links)
                          </label>
                          <Textarea
                            rows={2}
                            value={formNotes}
                            onChange={(e) => setFormNotes(e.target.value)}
                            maxLength={1000}
                            placeholder="Internal context for dispatchers, gate instructions, or follow-up details..."
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={busyId !== null}
                            onClick={() => setEditingStopId(null)}
                          >
                            Cancel
                          </Button>
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            loading={busyId === stop.deliveryId}
                            onClick={() =>
                              submitSingleOutcome(stop.deliveryId, {
                                outcome: formOutcome,
                                reasonCode:
                                  formOutcome === 'DELIVERED' ? null : formReasonCode,
                                reasonDetail:
                                  formOutcome === 'DELIVERED' ? null : formReasonDetail,
                                notes: formNotes,
                                occurredAt: formOccurredAt || null,
                              })
                            }
                          >
                            Save Outcome
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

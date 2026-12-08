'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import {
  RotateCcw,
  XCircle,
  AlertTriangle,
  History,
  Truck,
  User,
  CheckCircle2,
  ClipboardList,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardHeader, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ContextualHelp } from '@/components/ui/ContextualHelp';
import {
  EXECUTION_OUTCOME_META,
  FAILURE_REASON_LABELS,
} from '@/lib/ui/status';
import {
  evaluateDeliveryRecoveryEligibility,
  type CorrectionHistoryEntry,
} from '@/lib/services/delivery-execution';

export interface ExecutionAttemptHistoryItem {
  id: string;
  attemptNumber: number;
  outcome: string;
  reasonCode: string | null;
  reasonDetail: string | null;
  notes: string | null;
  occurredAt: string | null;
  recordedAt: string;
  recordedByLabel: string | null;
  correctionHistory: CorrectionHistoryEntry[];
  loadPlan: {
    id: string;
    date: string;
    status: string;
    truckName: string | null;
    driverName: string | null;
  };
}

export function DeliveryExecutionHistoryPanel({
  deliveryId,
  customerName,
  deliveryStatus,
  isArchived,
  scheduledDate,
  activePlanId,
  attempts,
}: {
  deliveryId: string;
  customerName: string;
  deliveryStatus: string;
  isArchived: boolean;
  scheduledDate: string | null;
  activePlanId: string | null;
  attempts: ExecutionAttemptHistoryItem[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [ackReturnReview, setAckReturnReview] = useState(false);
  const [nextScheduledDate, setNextScheduledDate] = useState(
    scheduledDate ? new Date(scheduledDate).toISOString().slice(0, 10) : ''
  );
  const [recoveryNotes, setRecoveryNotes] = useState('');
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);

  const latestAttempt =
    attempts.length > 0 ? attempts[attempts.length - 1] : null;
  const eligibility = evaluateDeliveryRecoveryEligibility({
    status: deliveryStatus,
    isArchived,
    activePlanCount: activePlanId ? 1 : 0,
    latestAttempt: latestAttempt
      ? { outcome: latestAttempt.outcome, reasonCode: latestAttempt.reasonCode }
      : null,
  });

  if (
    attempts.length === 0 &&
    deliveryStatus !== 'FAILED' &&
    deliveryStatus !== 'RETURNED'
  ) {
    return null;
  }

  async function handleRecover(action: 'reopen_for_replanning' | 'cancel') {
    if (busy) return;
    setBusy(true);
    try {
      const payload: Record<string, unknown> = { action };
      if (action === 'reopen_for_replanning') {
        payload.acknowledgeReturnReview = ackReturnReview;
        if (nextScheduledDate.trim()) {
          payload.scheduledDate = new Date(`${nextScheduledDate}T12:00:00.000Z`).toISOString();
        }
      }
      if (recoveryNotes.trim()) {
        payload.notes = recoveryNotes.trim();
      }

      const res = await fetch(`/api/deliveries/${deliveryId}/recover`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(
          data?.error?.message || data?.error || 'Failed to recover delivery'
        );
        setConfirmCancelOpen(false);
        return;
      }

      toast.success(
        action === 'reopen_for_replanning'
          ? 'Delivery reopened to PENDING for re-planning'
          : 'Delivery marked CANCELLED'
      );
      setConfirmCancelOpen(false);
      router.refresh();
    } catch (e) {
      console.error(e);
      toast.error('Error submitting recovery action');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <ConfirmDialog
        isOpen={confirmCancelOpen}
        onClose={() => setConfirmCancelOpen(false)}
        onConfirm={() => handleRecover('cancel')}
        loading={busy}
        tone="danger"
        title={`Cancel Failed/Returned Delivery for ${customerName}?`}
        description="Cancelling closes follow-up on this order and prevents it from entering future load plans. Historical attempt records remain preserved."
        consequences={[
          'Delivery transitions to CANCELLED.',
          'Any customer tracking link reflects cancellation without leaking internal failure notes.',
        ]}
        confirmLabel="Cancel Delivery"
      />

      {/* Follow-up & Exception Recovery Actions */}
      {(deliveryStatus === 'FAILED' || deliveryStatus === 'RETURNED') && (
        <Card className="border-amber-200 bg-amber-50/30">
          <CardHeader
            title={
              deliveryStatus === 'RETURNED'
                ? 'Returned Shipment Recovery'
                : 'Unsuccessful Delivery Follow-Up'
            }
            description={
              eligibility.canRecover
                ? 'Decide whether to reopen this delivery for a future load plan or cancel it cleanly.'
                : eligibility.blockedReason || 'Follow-up recovery is currently locked.'
            }
            icon={<AlertTriangle className="h-4 w-4 text-amber-600" />}
            bordered
            actions={<ContextualHelp topic="delivery-recovery" variant="icon" align="right" />}
          />

          <CardContent className="space-y-4">
            {!eligibility.canRecover ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white p-3.5 text-xs">
                <span className="font-medium text-amber-900">
                  {eligibility.blockedReason}
                </span>
                {activePlanId && (
                  <Link
                    href={`/loads/${activePlanId}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-primary-200 bg-primary-50 px-3 py-1.5 font-semibold text-primary-700 hover:bg-primary-100"
                  >
                    <ClipboardList className="h-3.5 w-3.5" />
                    Reconcile Load #{activePlanId.slice(-6).toUpperCase()}
                  </Link>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      Target Date for Re-planned Attempt (Optional)
                    </label>
                    <input
                      type="date"
                      value={nextScheduledDate}
                      onChange={(e) => setNextScheduledDate(e.target.value)}
                      className="w-full h-9 rounded-lg border border-gray-300 bg-white px-3 text-xs text-gray-900 focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      Updated Delivery Notes (Optional)
                    </label>
                    <input
                      type="text"
                      value={recoveryNotes}
                      onChange={(e) => setRecoveryNotes(e.target.value)}
                      maxLength={1000}
                      placeholder="e.g., Updated gate code or receiving window confirmed with customer"
                      className="w-full h-9 rounded-lg border border-gray-300 bg-white px-3 text-xs text-gray-900 placeholder:text-gray-400 focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
                    />
                  </div>
                </div>

                {eligibility.requiresReview && (
                  <label className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-white p-3 text-xs text-gray-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ackReturnReview}
                      onChange={(e) => setAckReturnReview(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500 cursor-pointer"
                    />
                    <span>
                      <strong className="font-semibold text-gray-900">
                        Manual inspection confirmation required:
                      </strong>{' '}
                      I confirm this returned or damaged shipment has been inspected and is eligible for re-dispatch planning.
                    </span>
                  </label>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-xs text-gray-600">
                    Reopening restores status to <strong>PENDING</strong> without creating a duplicate delivery or losing prior attempt records.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="danger-subtle"
                      size="sm"
                      disabled={busy}
                      onClick={() => setConfirmCancelOpen(true)}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancel Delivery
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      loading={busy}
                      disabled={eligibility.requiresReview && !ackReturnReview}
                      onClick={() => handleRecover('reopen_for_replanning')}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reopen for Re-planning
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Historical Attempt Ledger */}
      {attempts.length > 0 && (
        <Card>
          <CardHeader
            title={`Execution Attempt History (${attempts.length})`}
            description="Permanent per-trip outcome ledger across dispatch runs"
            icon={<History className="h-4 w-4 text-primary-600" />}
            bordered
          />
          <CardContent className="divide-y divide-gray-100 p-0">
            {attempts.map((attempt) => {
              const meta = EXECUTION_OUTCOME_META[attempt.outcome];
              const reasonText = attempt.reasonCode
                ? `${FAILURE_REASON_LABELS[attempt.reasonCode] ?? attempt.reasonCode}${attempt.reasonDetail ? `: ${attempt.reasonDetail}` : ''}`
                : null;
              return (
                <div key={attempt.id} className="p-5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-800 tabular-nums">
                        Attempt #{attempt.attemptNumber}
                      </span>
                      {meta && (
                        <Badge tone={meta.tone} size="sm" dot>
                          {meta.label}
                        </Badge>
                      )}
                      {reasonText && (
                        <span className="text-xs font-semibold text-gray-900">
                          — {reasonText}
                        </span>
                      )}
                    </div>

                    <Link
                      href={`/loads/${attempt.loadPlan.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:border-primary-300 hover:text-primary-600"
                    >
                      Plan #{attempt.loadPlan.id.slice(-6).toUpperCase()}
                      <span className="text-[11px] font-normal text-gray-500">
                        ({attempt.loadPlan.status})
                      </span>
                    </Link>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-gray-500">
                    {attempt.loadPlan.truckName && (
                      <span className="inline-flex items-center gap-1">
                        <Truck className="h-3.5 w-3.5 text-gray-400" />
                        {attempt.loadPlan.truckName}
                      </span>
                    )}
                    {attempt.loadPlan.driverName && (
                      <span className="inline-flex items-center gap-1">
                        <User className="h-3.5 w-3.5 text-gray-400" />
                        {attempt.loadPlan.driverName}
                      </span>
                    )}
                    <span className="tabular-nums">
                      Recorded {format(new Date(attempt.recordedAt), 'MMM d, yyyy • h:mm a')}
                      {attempt.recordedByLabel ? ` by ${attempt.recordedByLabel}` : ''}
                    </span>
                    {attempt.occurredAt && (
                      <span className="tabular-nums">
                        Occurred {format(new Date(attempt.occurredAt), 'MMM d, yyyy • h:mm a')}
                      </span>
                    )}
                  </div>

                  {attempt.notes && (
                    <p className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-700">
                      <span className="font-semibold text-gray-600">Internal note: </span>
                      {attempt.notes}
                    </p>
                  )}

                  {attempt.correctionHistory.length > 0 && (
                    <div className="mt-2 rounded-lg border border-gray-200 bg-gray-50/70 p-2.5 text-[11px] text-gray-600 space-y-1">
                      <p className="font-semibold text-gray-700">
                        Pre-Closure Correction History ({attempt.correctionHistory.length})
                      </p>
                      {attempt.correctionHistory.map((c, idx) => (
                        <p key={idx} className="tabular-nums">
                          • Previously{' '}
                          <strong>
                            {EXECUTION_OUTCOME_META[c.previousOutcome]?.label ??
                              c.previousOutcome}
                          </strong>
                          {c.previousReasonCode
                            ? ` (${FAILURE_REASON_LABELS[c.previousReasonCode] ?? c.previousReasonCode})`
                            : ''}{' '}
                          — updated {format(new Date(c.correctedAt), 'MMM d, h:mm a')}
                          {c.correctedByLabel ? ` by ${c.correctedByLabel}` : ''}
                        </p>
                      ))}
                    </div>
                  )}

                  {attempt.outcome === 'DELIVERED' && deliveryStatus === 'DELIVERED' && (
                    <p className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Final delivery outcome recorded on this run
                    </p>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

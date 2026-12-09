'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { formatDistanceToNow } from 'date-fns';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Workflow,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ActionOutputCard } from './ActionOutputCard';
import { ACTION_REGISTRY, TRIGGER_REGISTRY } from '@/lib/automations/registry';
import type {
  ActionOutputPayload,
  ActionType,
  ConditionEvaluationResult,
  TriggerType,
} from '@/lib/automations/types';

export interface ExecutionActionRunRecord {
  id: string;
  stepId: string;
  sortOrder: number;
  actionType: ActionType;
  status: string;
  summary?: string | null;
  targetHref?: string | null;
  outputType?: string | null;
  outputPayload?: ActionOutputPayload | null;
  errorMessage?: string | null;
  completedAt?: string | null;
}

export interface AutomationExecutionRecord {
  id: string;
  automationId: string;
  status: string;
  retryCount: number;
  maxRetries: number;
  outputSummary?: string | null;
  conditionResults?: ConditionEvaluationResult[] | null;
  errorMessage?: string | null;
  createdAt: string;
  startedAt?: string | null;
  completedAt?: string | null;
  automation?: { id: string; name: string; status: string } | null;
  event?: {
    id: string;
    eventType: TriggerType;
    entityType: string;
    entityId: string;
    occurredAt: string;
  } | null;
  actionRuns: ExecutionActionRunRecord[];
}

interface ExecutionHistoryPanelProps {
  executions: AutomationExecutionRecord[];
  canManage: boolean;
  isDemo: boolean;
  onRefresh?: () => Promise<void> | void;
  showAutomationName?: boolean;
}

const STATUS_FILTERS = ['ALL', 'SUCCEEDED', 'SKIPPED', 'FAILED', 'QUEUED'] as const;

function getStatusTone(status: string): 'success' | 'neutral' | 'danger' | 'info' | 'warning' {
  switch (status) {
    case 'SUCCEEDED':
      return 'success';
    case 'FAILED':
      return 'danger';
    case 'SKIPPED':
    case 'CANCELLED':
      return 'neutral';
    case 'RUNNING':
    case 'QUEUED':
      return 'info';
    default:
      return 'neutral';
  }
}

function StatusIcon({ status }: { status: string }) {
  switch (status) {
    case 'SUCCEEDED':
      return <CheckCircle2 className="h-4 w-4 text-emerald-600" />;
    case 'FAILED':
      return <AlertCircle className="h-4 w-4 text-rose-600" />;
    case 'SKIPPED':
      return <SkipForward className="h-4 w-4 text-gray-500" />;
    default:
      return <Clock className="h-4 w-4 text-sky-600" />;
  }
}

export function ExecutionHistoryPanel({
  executions,
  canManage,
  isDemo,
  onRefresh,
  showAutomationName = false,
}: ExecutionHistoryPanelProps) {
  const [filter, setFilter] = useState<(typeof STATUS_FILTERS)[number]>('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(executions[0]?.id ?? null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [retryNotice, setRetryNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const filtered = useMemo(() => {
    if (filter === 'ALL') return executions;
    if (filter === 'QUEUED') {
      return executions.filter((e) => e.status === 'QUEUED' || e.status === 'RUNNING');
    }
    return executions.filter((e) => e.status === filter);
  }, [executions, filter]);

  async function handleRetry(executionId: string) {
    setRetryingId(executionId);
    setRetryNotice(null);
    try {
      const res = await fetch(`/api/automations/executions/${executionId}/retry`, {
        method: 'POST',
      });
      const json = await res.json();
      if (!res.ok) {
        setRetryNotice(json.error?.message || json.error || 'Could not queue retry.');
        return;
      }
      setRetryNotice('Execution queued for retry cleanly.');
      if (onRefresh) await onRefresh();
    } catch {
      setRetryNotice('Network error while retrying execution.');
    } finally {
      setRetryingId(null);
    }
  }

  async function handleRefreshClick() {
    if (!onRefresh) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(s)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                filter === s
                  ? 'bg-gray-900 text-white'
                  : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
              }`}
            >
              {s === 'ALL' ? `All (${executions.length})` : s}
            </button>
          ))}
        </div>
        {onRefresh && (
          <Button variant="secondary" size="xs" loading={refreshing} onClick={handleRefreshClick}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        )}
      </div>

      {retryNotice && (
        <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
          {retryNotice}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50/60 px-6 py-10 text-center">
          <Workflow className="mx-auto h-7 w-7 text-gray-400" />
          <p className="mt-2 text-sm font-semibold text-gray-900">
            {isDemo
              ? 'Demo execution history stays clean in sandbox mode'
              : 'No matching automation runs yet'}
          </p>
          <p className="mt-1 text-xs text-gray-500 max-w-md mx-auto">
            {isDemo
              ? 'Use Test Workflow inside any rule to run real-time dry-run previews and inspect condition checks and output cards immediately.'
              : 'Once this rule is Active and its trigger commits cleanly, every run and produced proposal or summary appears here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((exec) => {
            const expanded = expandedId === exec.id;
            const triggerMeta = exec.event?.eventType
              ? TRIGGER_REGISTRY[exec.event.eventType]
              : null;

            return (
              <div
                key={exec.id}
                className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : exec.id)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                  >
                    {expanded ? (
                      <ChevronDown className="h-4 w-4 shrink-0 text-gray-400" />
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" />
                    )}
                    <StatusIcon status={exec.status} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {showAutomationName && exec.automation && (
                          <Link
                            href={`/automations/${exec.automation.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="text-xs font-bold text-primary-700 hover:underline"
                          >
                            {exec.automation.name}
                          </Link>
                        )}
                        <span className="text-xs font-semibold text-gray-900 truncate">
                          {triggerMeta?.label ?? exec.event?.eventType ?? 'Automation Execution'}
                        </span>
                        <Badge tone={getStatusTone(exec.status)} dot size="sm">
                          {exec.status}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-[11px] text-gray-500 truncate">
                        {exec.errorMessage
                          ? exec.errorMessage
                          : exec.outputSummary
                          ? exec.outputSummary
                          : `${exec.actionRuns.length} step(s) • Retry ${exec.retryCount ?? 0}/${exec.maxRetries ?? 3}`}
                        {' • '}
                        {formatDistanceToNow(new Date(exec.createdAt), { addSuffix: true })}
                      </p>
                    </div>
                  </button>

                  {canManage &&
                    !isDemo &&
                    exec.status === 'FAILED' &&
                    exec.automation?.status === 'ACTIVE' && (
                      <Button
                        variant="secondary"
                        size="xs"
                        loading={retryingId === exec.id}
                        onClick={() => handleRetry(exec.id)}
                      >
                        <RotateCcw className="h-3 w-3" />
                        Retry
                      </Button>
                    )}
                </div>

                {expanded && (
                  <div className="border-t border-gray-100 bg-gray-50/50 px-4 py-3.5 space-y-3">
                    {exec.event && (
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-600">
                        <span className="font-semibold text-gray-800">Source event:</span>
                        <span>{exec.event.entityType}</span>
                        <code className="rounded bg-white px-1.5 py-0.5 border border-gray-200 text-[10px]">
                          {exec.event.entityId}
                        </code>
                        <span>• {new Date(exec.event.occurredAt).toLocaleString()}</span>
                      </div>
                    )}

                    {exec.conditionResults && exec.conditionResults.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                          Evaluated Conditions
                        </p>
                        {exec.conditionResults.map((cond, idx) => (
                          <div
                            key={`${cond.conditionId}-${idx}`}
                            className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs"
                          >
                            <span className="text-gray-700">{cond.explanation}</span>
                            <Badge tone={cond.passed ? 'success' : 'neutral'} size="sm">
                              {cond.passed ? 'PASS' : 'UNMET'}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    )}

                    {exec.outputSummary && (
                      <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-700">
                        <span className="font-semibold text-gray-900">
                          {exec.status === 'SKIPPED' ? 'Skipped:' : 'Outcome summary:'}
                        </span>{' '}
                        {exec.outputSummary}
                      </div>
                    )}

                    {exec.errorMessage && (
                      <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                        <span className="font-semibold">Failure reason:</span> {exec.errorMessage}
                      </div>
                    )}

                    {exec.actionRuns.length > 0 && (
                      <div className="space-y-2.5">
                        {exec.actionRuns.map((step) => {
                          const actionMeta = ACTION_REGISTRY[step.actionType];
                          return (
                            <div
                              key={step.id}
                              className="rounded-lg border border-gray-200 bg-white p-3 space-y-2.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 text-xs">
                                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-gray-100 text-[10px] font-bold text-gray-700">
                                    {step.sortOrder + 1}
                                  </span>
                                  <span className="font-semibold text-gray-900">
                                    {actionMeta?.label ?? step.actionType}
                                  </span>
                                </div>
                                <Badge tone={getStatusTone(step.status)} size="sm">
                                  {step.status}
                                </Badge>
                              </div>
                              {step.summary && (
                                <p className="text-[11px] text-gray-600">{step.summary}</p>
                              )}
                              {step.errorMessage && (
                                <p className="text-[11px] text-rose-700">{step.errorMessage}</p>
                              )}
                              {step.outputPayload && (
                                <ActionOutputCard
                                  output={step.outputPayload}
                                  executionId={exec.id}
                                  stepId={step.stepId}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

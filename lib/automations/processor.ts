// ─── Sprint 22 Bounded Background Processor Runner & Auth Guard ───────────────
// Invoked securely by POST /api/internal/automations/process or directly in tests.

import { timingSafeEqual } from 'node:crypto';
import { AUTOMATION_LIMITS } from './limits';
import {
  processAutomationEvents,
  processAutomationExecutions,
  type ProcessEventsResult,
  type ProcessExecutionsResult,
} from './engine';

export interface ProcessorRunResult {
  ok: boolean;
  disabled?: boolean;
  events?: ProcessEventsResult;
  executions?: ProcessExecutionsResult;
  durationMs: number;
}

export function isAutomationProcessingEnabled(): boolean {
  const flag = process.env.AUTOMATION_PROCESSING_ENABLED?.trim().toLowerCase();
  if (flag === 'false' || flag === '0' || flag === 'off') return false;
  return true;
}

export function isAuthorizedProcessorCaller(authHeader: string | null): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const supplied = authHeader.slice('Bearer '.length).trim();
  if (supplied.length < 16) return false;

  const primary = process.env.AUTOMATION_PROCESSOR_SECRET?.trim();
  const fallback = process.env.CRON_SECRET?.trim();

  for (const candidate of [primary, fallback]) {
    if (!candidate || candidate.length < 16) continue;
    const a = Buffer.from(supplied);
    const b = Buffer.from(candidate);
    if (a.length === b.length && timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
}

export function hasConfiguredProcessorSecret(): boolean {
  const primary = process.env.AUTOMATION_PROCESSOR_SECRET?.trim();
  const fallback = process.env.CRON_SECRET?.trim();
  return Boolean((primary && primary.length >= 16) || (fallback && fallback.length >= 16));
}

export async function runAutomationProcessor(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  options?: { now?: Date; workerId?: string }
): Promise<ProcessorRunResult> {
  const startMs = Date.now();
  if (!isAutomationProcessingEnabled()) {
    return { ok: false, disabled: true, durationMs: Date.now() - startMs };
  }

  const totalBudget = AUTOMATION_LIMITS.PROCESSOR_MAX_RUNTIME_MS;
  const events = await processAutomationEvents(db, {
    now: options?.now,
    workerId: options?.workerId,
    maxRuntimeMs: Math.floor(totalBudget * 0.4),
  });

  const elapsed = Date.now() - startMs;
  const remainingBudget = Math.max(1000, totalBudget - elapsed);

  const executions = await processAutomationExecutions(db, {
    now: options?.now,
    workerId: options?.workerId,
    maxRuntimeMs: remainingBudget,
  });

  return {
    ok: true,
    events,
    executions,
    durationMs: Date.now() - startMs,
  };
}

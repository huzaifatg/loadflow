// ─── Sprint 22 Durable Transactional Outbox Writer ───────────────────────────
// Records committed LoadFlow domain events inside the caller's Prisma
// transaction (`tx`), using ON CONFLICT DO NOTHING (`skipDuplicates: true`)
// so duplicate calls never abort a PostgreSQL transaction or create duplicates.
// Legacy mock transactions lacking `automationEvent` cleanly no-op.

import type { Prisma } from '@prisma/client';
import { AUTOMATION_LIMITS } from './limits';
import { utf8ByteSize } from './validation';
import type { TriggerType } from './types';

export type EventOrigin = 'USER' | 'AUTOMATION';

export interface RecordAutomationEventInput {
  companyId: string;
  eventType: TriggerType;
  entityType: 'IMPORT_JOB' | 'DELIVERY' | 'LOAD_PLAN';
  entityId: string;
  dedupeKey: string;
  origin?: EventOrigin;
  actorUserId?: string | null;
  actorLabel?: string | null;
  correlationId?: string | null;
  causationId?: string | null;
  payload: Record<string, unknown>;
  occurredAt?: Date;
}

export type AutomationEventWriter = {
  automationEvent?: {
    createMany?: (args: {
      data: Prisma.AutomationEventCreateManyInput[];
      skipDuplicates?: boolean;
    }) => Promise<{ count: number }>;
    create?: (args: {
      data: Prisma.AutomationEventCreateInput | Prisma.AutomationEventUncheckedCreateInput;
    }) => Promise<{ id: string }>;
  };
};

const SENSITIVE_KEY_RE = /(password|secret|token|cookie|ciphertext|tokenHash|privateNote)/i;

/** Recursively strip potentially sensitive keys from event payloads. */
export function sanitizeEventPayload(raw: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (SENSITIVE_KEY_RE.test(k)) continue;
    if (v === undefined) continue;
    if (Array.isArray(v)) {
      clean[k] = v.slice(0, 50).map((item) =>
        typeof item === 'object' && item !== null && !Array.isArray(item)
          ? sanitizeEventPayload(item as Record<string, unknown>)
          : item
      );
    } else if (typeof v === 'object' && v !== null && !(v instanceof Date)) {
      clean[k] = sanitizeEventPayload(v as Record<string, unknown>);
    } else if (v instanceof Date) {
      clean[k] = v.toISOString();
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

/** Bound payload JSON strictly within MAX_EVENT_PAYLOAD_BYTES without failing parent commits. */
export function boundEventPayload(payload: Record<string, unknown>): Record<string, unknown> {
  const sanitized = sanitizeEventPayload(payload);
  if (utf8ByteSize(sanitized) <= AUTOMATION_LIMITS.MAX_EVENT_PAYLOAD_BYTES) {
    return sanitized;
  }

  // Drop bulky arrays cleanly while keeping scalar event metadata intact
  const trimmed: Record<string, unknown> = { payloadTruncated: true };
  for (const [k, v] of Object.entries(sanitized)) {
    if (!Array.isArray(v)) {
      trimmed[k] = v;
    } else {
      trimmed[k] = v.slice(0, 10);
    }
    if (utf8ByteSize(trimmed) > AUTOMATION_LIMITS.MAX_EVENT_PAYLOAD_BYTES) {
      delete trimmed[k];
    }
  }
  return trimmed;
}

/**
 * Cache whether `public.automation_events` exists on the connected database so
 * pre-migration callers inside a Prisma `$transaction` never hit PostgreSQL
 * `42P01` (`25P02` aborted transaction) before `migrate-sprint22.ts --apply` runs.
 */
let cachedEventsTableReady: { value: boolean; checkedAt: number } | null = null;
const NEGATIVE_PROBE_TTL_MS = 30_000;

async function ensureAutomationEventsTableExists(): Promise<boolean> {
  if (cachedEventsTableReady?.value === true) {
    return true;
  }
  if (
    cachedEventsTableReady &&
    !cachedEventsTableReady.value &&
    Date.now() - cachedEventsTableReady.checkedAt < NEGATIVE_PROBE_TTL_MS
  ) {
    return false;
  }

  try {
    const { prisma } = await import('../prisma');
    const rows = await prisma.$queryRawUnsafe<{ tbl: string | null }[]>(
      "SELECT to_regclass('public.automation_events')::text AS tbl"
    );
    const exists = Boolean(rows?.[0]?.tbl);
    cachedEventsTableReady = { value: exists, checkedAt: Date.now() };
    return exists;
  } catch {
    cachedEventsTableReady = { value: false, checkedAt: Date.now() };
    return false;
  }
}

/** Reset the outbox table probe cache (for automated tests). */
export function resetAutomationEventsTableCacheForTests(): void {
  cachedEventsTableReady = null;
}

/**
 * Durably write a domain event inside the caller's Prisma transaction.
 * Uses `createMany({ skipDuplicates: true })` so concurrent/idempotent retries
 * never trigger a 25P02 aborted-transaction state in PostgreSQL.
 */
export async function recordAutomationEvents(
  tx: AutomationEventWriter | null | undefined,
  inputs: RecordAutomationEventInput[]
): Promise<{ recordedCount: number }> {
  const writer = tx?.automationEvent;
  if (inputs.length === 0 || !writer || (!writer.createMany && !writer.create)) {
    return { recordedCount: 0 };
  }

  if (typeof (tx as { $executeRawUnsafe?: unknown })?.$executeRawUnsafe === 'function') {
    const ready = await ensureAutomationEventsTableExists();
    if (!ready) {
      return { recordedCount: 0 };
    }
  }

  const rows: Prisma.AutomationEventCreateManyInput[] = inputs.map((input) => ({
    companyId: input.companyId,
    eventType: input.eventType,
    schemaVersion: 1,
    entityType: input.entityType,
    entityId: input.entityId,
    dedupeKey: input.dedupeKey.slice(0, 180),
    origin: input.origin ?? 'USER',
    actorUserId: input.actorUserId ?? null,
    actorLabel: input.actorLabel ?? null,
    correlationId: input.correlationId ?? null,
    causationId: input.causationId ?? null,
    payload: boundEventPayload(input.payload) as Prisma.InputJsonValue,
    occurredAt: input.occurredAt ?? new Date(),
    status: 'PENDING',
  }));

  if (typeof writer.createMany === 'function') {
    const res = await writer.createMany({
      data: rows,
      skipDuplicates: true,
    });
    return { recordedCount: res?.count ?? 0 };
  }

  let recordedCount = 0;
  for (const row of rows) {
    if (typeof writer.create === 'function') {
      try {
        await writer.create({ data: row });
        recordedCount += 1;
      } catch (err: unknown) {
        if ((err as { code?: string } | null)?.code !== 'P2002') {
          throw err;
        }
      }
    }
  }
  return { recordedCount };
}

export async function recordAutomationEvent(
  tx: AutomationEventWriter | null | undefined,
  input: RecordAutomationEventInput
): Promise<{ recorded: boolean }> {
  const res = await recordAutomationEvents(tx, [input]);
  return { recorded: res.recordedCount > 0 };
}

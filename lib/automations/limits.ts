// ─── Sprint 22 Resource Limits & Operational Bounds ─────────────────────────
// Centralized reliability limits protecting database throughput, pooler latency,
// and fair multi-tenant execution. Pure module (zero DB/server imports).

export const AUTOMATION_LIMITS = {
  /** Maximum active automations permitted per company workspace. */
  MAX_ACTIVE_AUTOMATIONS_PER_COMPANY: 20,
  /** Maximum total non-archived + archived automations permitted per company workspace. */
  MAX_TOTAL_AUTOMATIONS_PER_COMPANY: 50,
  /** Maximum AND conditions per workflow definition. */
  MAX_CONDITIONS_PER_WORKFLOW: 5,
  /** Maximum sequential action steps per workflow definition. */
  MAX_ACTIONS_PER_WORKFLOW: 3,
  /** Maximum workflow name length. */
  MAX_NAME_LENGTH: 80,
  /** Maximum workflow description length. */
  MAX_DESCRIPTION_LENGTH: 280,
  /** Maximum custom notification message length. */
  MAX_MESSAGE_LENGTH: 240,
  /** Maximum serialized definition JSON payload size (16 KB). */
  MAX_DEFINITION_BYTES: 16 * 1024,
  /** Maximum sanitized outbox event payload size (8 KB). */
  MAX_EVENT_PAYLOAD_BYTES: 8 * 1024,
  /** Maximum persisted action output payload size (32 KB). */
  MAX_OUTPUT_PAYLOAD_BYTES: 32 * 1024,
  /** Maximum events claimed per processor invocation. */
  PROCESSOR_MAX_EVENTS_PER_RUN: 25,
  /** Maximum queued executions claimed per processor invocation. */
  PROCESSOR_MAX_EXECUTIONS_PER_RUN: 25,
  /** Soft wall-clock budget per processor invocation (20s fits serverless limits). */
  PROCESSOR_MAX_RUNTIME_MS: 20_000,
  /** Lease timeout before an abandoned worker claim becomes eligible for recovery (60s). */
  PROCESSOR_LEASE_DURATION_MS: 60_000,
  /** Maximum automatic retries for transient failures. */
  EXECUTION_MAX_RETRIES: 3,
  /** Base exponential retry delay in seconds (30s -> 120s -> 480s). */
  RETRY_BACKOFF_BASE_SECONDS: 30,
  /** Rolling per-company event flood guard window (60 events/minute). */
  COMPANY_EVENTS_PER_MINUTE_SOFT_CAP: 60,
  /** Completed/skipped execution retention target documented for scheduled hygiene. */
  EXECUTION_RETENTION_DAYS: 90,
} as const;

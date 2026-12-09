# Sprint 22 Architecture — LoadFlow Studio (Visual Workflow Automation)

## 1. Existing Infrastructure Audit & Reuse Decisions

| Subsystem | Inspected Implementation | Reuse Strategy |
|---|---|---|
| **Auth & Tenant Context** | `lib/auth.ts` (`getAuthContext`, `resolveWorkspaceAccess`), `lib/security/roles.ts`, `lib/security/demo.ts` | Extend `roles.ts` with `canManageAutomations(role)` (`OWNER \| ADMIN`) and `canViewAutomations(role)` (`OWNER \| ADMIN \| MEMBER`). Enforce `companyId` scoping on every DB read/write and `demoRestrictionResponse` (`403 DEMO_RESTRICTED`) on all demo persistence/activation routes. |
| **CSV Import Pipeline** | `lib/import/commit/engine.ts` (`commitDocument`), `app/api/import/commit/route.ts` | Emit `CSV_IMPORT_COMPLETED` inside `commitDocument` transaction right after `updateImportJob(..., 'COMPLETED', jobSummary)` so failed validation, previews, and rollbacks NEVER emit automation events. |
| **Load Planning & Dispatch** | `lib/services/load-plan-service.ts` (`createLoadPlan`, `applyTransition(..., 'DISPATCHED')`) | Emit `LOAD_PLAN_CREATED` inside `createLoadPlan` transaction and `LOAD_DISPATCHED` inside `applyTransition('DISPATCHED')` transaction cleanly. |
| **Execution & Reconciliation** | `lib/services/delivery-execution.ts` (`recordDeliveryOutcome`, `recordBulkDeliveredOutcomes`, `executeReconciliationInTx`) | Emit `DELIVERY_OUTCOME_RECORDED` inside fresh outcome transactions (single & bulk newly recorded rows; outcome corrections intentionally excluded to avoid duplicate alerts on typo edits) and `LOAD_RECONCILED` inside `executeReconciliationInTx`. |
| **Load Optimizer** | `lib/services/load-optimizer.ts`, `app/api/loads/optimize/route.ts` | Extract `generateOptimizedLoadProposal(db, companyId, targetDate)` in `lib/services/load-optimizer.ts`; invoke it from `/api/loads/optimize` AND automation proposal actions/previews. |
| **Activity & Notification Center** | `lib/services/activity.ts`, `app/api/notifications/route.ts`, `components/layout/NotificationCenter.tsx` | Add `'AUTOMATION'` entity type and `'AUTOMATION_NOTIFICATION'`, `'AUTOMATION_PROPOSAL_GENERATED'`, `'AUTOMATION_SUMMARY_GENERATED'` to `NOTIFIABLE_ACTIVITY_TYPES`, resolving `href` cleanly from `metadata.targetHref` (never building a second inbox). |
| **Sidebar, Command Palette, Guide** | `components/layout/Sidebar.tsx`, `CommandPalette.tsx`, `lib/guidance/help-content.ts`, `GuideExplorer.tsx` | Add `Automations` (`/automations`) nav link, palette shortcuts, contextual help popovers, glossary terms, and Guide `#automations` section while leaving the 7-step operational onboarding checklist intact. |
| **Migrations & RLS** | `prisma/sql/sprint21_delivery_execution.sql`, `scripts/migrate-sprint21.ts` | Follow identical idempotent SQL DDL + `tenant_isolation` RLS + dry-run-by-default CLI migration pattern. |

---

## 2. Database Data Model (`prisma/schema.prisma`)

5 new enums (`AutomationStatus`, `AutomationTriggerType`, `AutomationEventStatus`, `AutomationExecutionStatus`, `AutomationActionRunStatus`) and 5 additive tables:

1. **`Automation` (`automations`):** Workflow metadata (`companyId`, `name`, `description`, `triggerType`, `status`, `templateKey`, `activeRevisionId`, `draftRevisionId`, `activatedAt`, `pausedAt`, `archivedAt`, `lastExecutedAt`, `lastExecutionStatus`, `createdByUserId`, `updatedByUserId`).
2. **`AutomationRevision` (`automation_revisions`):** Immutable or draft-edited workflow configuration snapshot (`companyId`, `automationId`, `versionNumber`, `schemaVersion`, `triggerType`, `definition` JSON, `humanSummary`, `isPublished`, `publishedAt`). Enables editing active workflows safely without mutating live execution until explicit activation/publish, while preserving readable historical run configurations.
3. **`AutomationEvent` (`automation_events`):** Transactional outbox (`companyId`, `eventType`, `schemaVersion`, `entityType`, `entityId`, `dedupeKey`, `origin`, `actorUserId`, `actorLabel`, `correlationId`, `causationId`, `payload`, `occurredAt`, `status`, `claimedBy`, `claimedAt`, `leaseExpiresAt`, `attemptCount`, `processedAt`, `errorMessage`). Enforces `@@unique([companyId, dedupeKey])` against duplicate business event emission.
4. **`AutomationExecution` (`automation_executions`):** Run record (`companyId`, `automationId`, `revisionId`, `eventId`, `triggerType`, `status`, `humanSummary`, `conditionResults` JSON, `outputSummary`, `errorMessage`, `retryCount`, `maxRetries`, `nextRetryAt`, `claimedBy`, `leaseExpiresAt`, `startedAt`, `completedAt`). Enforces `@@unique([companyId, automationId, eventId])` so duplicate event deliveries or concurrent workers NEVER create duplicate workflow runs.
5. **`AutomationActionExecution` (`automation_action_executions`):** Per-step output & idempotency (`companyId`, `executionId`, `stepId`, `sortOrder`, `actionType`, `status`, `summary`, `outputType`, `outputPayload` JSON, `targetHref`, `errorMessage`, `completedAt`). Enforces `@@unique([executionId, stepId])` so retries skip already-`SUCCEEDED` action steps without duplicating notifications or proposals.

---

## 3. Event Flow & Reliability Guarantees

```text
Business TX (commit / load / dispatch / execution / reconcile)
  └─> recordAutomationEvent(tx, ...) ──> automation_events (PENDING, origin=USER)

Background Processor (POST /api/internal/automations/process or service call)
  1. Check AUTOMATION_PROCESSING_ENABLED kill switch & timing-safe Bearer secret
  2. processAutomationEvents():
     - Atomically lease PENDING / expired-PROCESSING events (bounded batch <= 25, max 20s)
     - Skip origin === 'AUTOMATION', isDemo === true, or suspended/canceled companies
     - Match ACTIVE automations where triggerType === event.eventType AND activatedAt <= event.occurredAt
     - Upsert/create AutomationExecution (pinned to activeRevisionId) protected by @@unique([companyId, automationId, eventId])
     - Mark event PROCESSED
  3. processAutomationExecutions():
     - Claim QUEUED or lease-expired RUNNING runs where nextRetryAt <= now (with workerId lease)
     - Re-verify automation is still ACTIVE and workspace accessible (else CANCELLED)
     - Evaluate typed conditions sequentially (event-time snapshot vs execution-time query)
       -> If any condition fails: mark SKIPPED with clear explanation (zero action side effects)
     - Execute ordered allowlisted actions sequentially inside per-step idempotency check:
       -> Skip steps already SUCCEEDED in automation_action_executions
       -> Persist action output payload & SUCCEEDED state atomically where applicable
     - On error: classify transient (DB/connection/timeout) vs permanent (validation/missing entity);
       schedule bounded exponential retry up to maxRetries=3 for transient errors, else permanent FAILED
     - Finalize only if claimedBy === workerId (prevents stale worker overwrite)
```

---

## 4. Rejected Alternatives & Rationale

1. **React Flow (`@xyflow/react`) vs Structured Native React Canvas:** Rejected React Flow because initial Sprint 22 workflows are deterministic linear chains (`1 Trigger -> 0..5 AND Conditions -> 1..3 Actions`), making free-form pan/zoom/edge-wiring an unnecessary bundle and mobile-accessibility liability. Custom SVG connectors + keyboard-first Up/Down + drag reordering deliver cleaner responsiveness matching LoadFlow's Apple/Linear visual restraint.
2. **Reuse `ActivityEvent` as the automation outbox vs Dedicated `AutomationEvent` table:** Rejected overloading `activity_events` because `activity_events` has no processing status, claim lease columns, `origin` loop-prevention guard, or event-level `dedupeKey`, and querying high-volume display logs for job claiming would contend with UI timelines.
3. **Sync in-request automation execution vs Transactional outbox + async processor:** Rejected synchronous execution inside business requests so delayed or failing automations never block CSV commits, dispatch transitions, or reconciliation transactions.

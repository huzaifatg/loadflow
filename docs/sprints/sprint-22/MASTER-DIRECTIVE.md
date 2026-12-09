# LOADFLOW — SPRINT 22 MASTER DIRECTIVE

## LoadFlow Studio — Visual Workflow Automation

**Sprint philosophy:** Build something powerful enough to be commercially valuable, simple enough for a beginner to understand, and enjoyable enough that users genuinely want to interact with it.

This document preserves the authoritative Sprint 22 requirements, scope boundaries, architectural guarantees, testing obligations, acceptance criteria, and cross-model continuation protocol so any agent resuming work has complete context inside the repository.

---

## 1. Execution & Cross-Model Continuity Rules

- Starting verified baseline: `main` at `9a2f171` (`417/417` passing across `162` suites).
- Working branch: `feature/sprint-22-workflow-automation` (branched from `main`; never modify `main` directly; never push, force-push, rewrite history, or alter release tags).
- Persistent documentation in `docs/sprints/sprint-22/`:
  - `MASTER-DIRECTIVE.md` (this file)
  - `SPRINT-22-EXECUTION.md`
  - `AGENT-HANDOFF.md` (updated before/after significant tasks, before/after schema/infra steps, before commits)
  - `TASK-REGISTRY.md` (`NOT_STARTED | IN_PROGRESS | IMPLEMENTED | VERIFIED | BLOCKED | DEFERRED`)
  - `ARCHITECTURE.md`
  - `VERIFICATION.md`
  - `OWNER-ACTIONS.md`
- Universal continuation protocol ("Continue from wherever Claude/Gemini left off"):
  1. Inspect `git status`, active branch, recent commits, and uncommitted files.
  2. Read `AGENT-HANDOFF.md`, `TASK-REGISTRY.md`, and `MASTER-DIRECTIVE.md`.
  3. Validate the handoff against actual code and resume the earliest incomplete task without restarting Sprint 22 or discarding completed work.

---

## 2. Product Objective & Positioning

- Presented as **LoadFlow Studio — Automations** with sidebar navigation label **Automations** (`/automations`).
- Native workflow structure: **WHEN** (1 trigger) -> **IF** (0..5 compatible AND conditions) -> **THEN** (1..3 ordered supported actions).
- **Strict Exclusions (Out of Scope):**
  - Arbitrary JavaScript/Python/SQL execution, arbitrary HTTP calls/external webhooks, third-party integration marketplace, AI/LLM code generation or runtime execution, unrestricted DB access.
  - Recursive/nested workflows, complex branching/loops, arbitrary cron/scheduled daily summaries as active templates.
  - Autonomous dispatching, autonomous delivery/load cancellation or deletion, or automatically committing optimized load plans/allocations.

---

## 3. Core Functional Scope

### A. Automations Workspace & Builder (`/automations`, `/automations/new`, `/automations/[id]`)
- List automations (name, human-readable summary, trigger, status `DRAFT | ACTIVE | PAUSED | ARCHIVED`, latest run status/timestamp, quick actions).
- Empty state explaining WHEN -> IF -> THEN with a concrete example + Create Automation + templates.
- Connected structured visual canvas (`TriggerNode` -> directional flow connectors + inline add controls -> `ConditionNode[]` -> `ActionNode[]` with accessible reorder + drag-and-drop).
- Contextual node inspector panel updating live as nodes are selected, showing compatibility-filtered options and inline validation.
- Deterministic human-readable summary generated cleanly from workflow definition (no LLM).
- Draft vs Active revision separation: editing an active workflow updates its draft revision without altering live execution until validated changes are explicitly published/activated. Unsaved changes indicator and navigation guard.
- Four validated templates (all using the exact same builder & engine):
  1. **Automatic Load Planning** (`CSV_IMPORT_COMPLETED` -> unassigned eligible deliveries threshold -> `GENERATE_LOAD_PROPOSAL`)
  2. **Failed Delivery Follow-up** (`DELIVERY_OUTCOME_RECORDED` -> outcome/reason match -> `SEND_INTERNAL_NOTIFICATION` / `GENERATE_FOLLOWUP_SUMMARY`)
  3. **Capacity Efficiency Review** (`LOAD_PLAN_CREATED` -> utilization below threshold -> `SEND_INTERNAL_NOTIFICATION`)
  4. **Post-Trip Summary** (`LOAD_RECONCILED` -> unsuccessful deliveries check -> `GENERATE_FOLLOWUP_SUMMARY`)

### B. Typed Capability Registry
- **Supported Triggers:**
  - `CSV_IMPORT_COMPLETED` (commit only; never preview/upload/rollback/failure)
  - `DELIVERY_OUTCOME_RECORDED` (fresh outcome recording & bulk delivery confirmation; corrections intentionally excluded from normal trigger firing)
  - `LOAD_PLAN_CREATED`
  - `LOAD_DISPATCHED`
  - `LOAD_RECONCILED`
  - (Derived dynamic exceptions are intentionally NOT triggers in v1 to avoid false duplicate triggers on page reads.)
- **Supported Conditions & Operators (typed per condition, AND semantics, event-time vs execution-time documented):**
  - `DELIVERY_OUTCOME` (`equals` / `not_equals`) [event-time]
  - `FAILURE_REASON` (`equals` / `not_equals` / `is_present`) [event-time]
  - `LOAD_UTILIZATION_PCT` (`lt` / `lte` / `gt` / `gte`) [event-time]
  - `DRIVER_MISSING` (`is_missing` / `is_present`) [event-time]
  - `ELIGIBLE_UNASSIGNED_DELIVERIES_COUNT` (`gte` / `gt` / `eq` / `lt` / `lte`) [execution-time]
  - `RECONCILIATION_HAS_UNSUCCESSFUL` (`equals` true/false) [event-time]
  - `RECONCILIATION_UNSUCCESSFUL_COUNT` (`gte` / `gt` / `eq` / `lte`) [event-time]
  - `IMPORT_COMMITTED_COUNT` (`gte` / `gt` / `eq` / `lte`) [event-time]
- **Supported Actions (allowlisted, safe preview pathways):**
  - `GENERATE_LOAD_PROPOSAL`: reuses `lib/services/load-optimizer.ts`, outputs reviewable multi-truck proposal with assumptions & staleness metadata; never commits load plans or allocates deliveries; includes live revalidation before applying.
  - `SEND_INTERNAL_NOTIFICATION`: integrates with existing Notification Center (`ActivityEvent` + `NotificationState` + `/api/notifications`), deep-linking to entity/output without duplicating alerts or exposing internal secrets.
  - `GENERATE_FOLLOWUP_SUMMARY`: deterministic breakdown using authoritative reconciliation/attempt data with operational links (`/loads/[id]`, `/deliveries/[id]`, `/dashboard#exception-center`).

### C. Durable Execution, Reliability, Security & Testing
- Transactional outbox (`AutomationEvent`) written inside business transactions; serverless-safe bounded batch + lease processor (`POST /api/internal/automations/process` gated by timing-safe `AUTOMATION_PROCESSOR_SECRET` / `CRON_SECRET` and `AUTOMATION_PROCESSING_ENABLED` kill switch).
- DB-level idempotency (`@@unique([companyId, dedupeKey])` on events, `@@unique([companyId, automationId, eventId])` on executions, `@@unique([executionId, stepId])` on action steps), lease-based claiming with expiry recovery and stale-worker ownership guard (`claimedBy === workerId`).
- Loop prevention: `origin: 'USER' | 'AUTOMATION'`; processor skips `origin === 'AUTOMATION'` and test runs never emit live events.
- Bounded limits centralized in `lib/automations/limits.ts`.
- Authorization & Demo:
  - `OWNER | ADMIN`: full create/edit/activate/pause/duplicate/archive/retry.
  - `MEMBER`: inspect workflows, runs, outputs + run read-only dry-run tests.
  - `isDemo === true`: interactive browser-local template/workflow editing & safe dry-run simulation (`POST /api/automations/test`); **server-side `403 DEMO_RESTRICTED`** on any persistent write/activation/retry; processor skips demo and inactive-subscription companies.
- Interactive Dry-Run Simulation (`POST /api/automations/test`): supports both Sample Event and Read-Only Workspace Data modes, zero mutations/notifications/live events, clear step-by-step evaluation explanations.
- Existing Guide (`lib/guidance/help-content.ts` + `components/guide/GuideExplorer.tsx`) & Command Palette extended cleanly; 7-step core onboarding checklist preserved unchanged.

---

## 4. Infrastructure & Database Guardrails

- `.env` connects to the shared Supabase project (`hmbvqqnjkwupkclenflf.supabase.co`, shared with production).
- **Do NOT apply Sprint 22 SQL migrations to the production-connected database without explicit owner approval.** Prepare additive SQL (`prisma/sql/sprint22_workflow_automation.sql`), dry-run migration script (`scripts/migrate-sprint22.ts`), validate Prisma schema + generate client, verify RLS defense-in-depth SQL, and record deployment/cron setup in `OWNER-ACTIONS.md`.
- Preserve all 417 existing passing tests and expand comprehensive unit, integration, reliability, action, security, and simulation test coverage.

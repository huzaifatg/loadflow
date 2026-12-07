# Sprint 21 — Delivery Execution, Operational Reconciliation & Exception Recovery

> Branch: `feature/sprint-21-delivery-execution` (created from `b4ac825` on `feature/sprint-20-commercial-foundation`, inheriting all Sprint 20 commercial work + landing polish).
> **Protected:** `main` remains untouched at `529fdc4` and is NOT merged or pushed.

---

## 1. Verified Baseline & Repository Audit Findings

Before writing Sprint 21 code, we inspected the actual codebase across schema, services, routes, exceptions, tracking, dashboard, recommendations, load optimizer, bulk actions, and demo seeding:

1. **Dispatch (`READY → DISPATCHED` in `lib/services/load-plan-service.ts`):**
   - Atomically guards `loadPlan.status === 'READY'`, transitions allocated `ASSIGNED` deliveries to `IN_TRANSIT`, sets `truck.status = 'IN_USE'` and `driver.status = 'ON_TRIP'`, and records `LOAD_PLAN_DISPATCHED` / `DELIVERY_IN_TRANSIT` activity + `IN_TRANSIT` customer tracking milestones.
2. **Completion (`DISPATCHED → COMPLETED` in `lib/services/load-plan-service.ts:664–713`):**
   - **Verified Root-Cause Gap:** Completing a load plan previously queried all `IN_TRANSIT` deliveries on the load and **blindly updated every single one to `DELIVERED`** (`tx.delivery.updateMany({ data: { status: 'DELIVERED' } })`), emitting `DELIVERY_DELIVERED` activity and `DELIVERED` tracking milestones regardless of what happened on the route.
3. **Independent Execution Outcomes & Attempt History:**
   - Neither `Delivery` nor `LoadPlanItem` had any execution outcome, failure reason, occurred timestamp, recorder actor, or per-trip attempt record. `DELIVERED` was a terminal state (`app/api/deliveries/[id]/route.ts`).
4. **Re-planning & `LoadPlanItem` Relationships:**
   - Good news: `LoadPlanItem` schema already uses `@@unique([loadPlanId, deliveryId])` (NOT a unique key on `deliveryId` alone), and `validateDeliveryEligibility()` in `lib/services/load-plan-validation.ts` already allows adding a `PENDING` delivery even if it appeared on a previous `COMPLETED` load plan.
   - **Verified Eligibility Query Bug:** Four UI/API queries checked `loadPlanItems: { none: {} }` (which rejected any delivery that had EVER appeared on a prior historical `COMPLETED` load plan!):
     - `app/(dashboard)/loads/[id]/page.tsx`
     - `app/api/loads/optimize/route.ts`
     - `app/api/recommendations/route.ts`
     - `lib/services/dispatch-board.ts`
5. **Reused Existing Systems (Zero Duplication):**
   - **Operational Exception Center (`lib/services/operational-exceptions.ts` & `components/operations/ExceptionCenterPanel.tsx`):** Derived, never stored; automatically disappears when resolved. Ideal home for `DELIVERY_FAILED_FOLLOWUP`, `DELIVERY_RETURNED_FOLLOWUP`, and `PLAN_UNRESOLVED_EXECUTION`.
   - **Load Plan Detail Workspace (`app/(dashboard)/loads/[id]/page.tsx` & `LoadPlanActions.tsx`):** Existing `DISPATCHED` / `COMPLETED` detail view where `AllocationPanel` is locked; replacing the locked allocation split with an integrated `LoadExecutionPanel` eliminates any duplicate delivery list or new top-level navigation route.
   - **Delivery Detail Page (`app/(dashboard)/deliveries/[id]/page.tsx`):** Houses operational status, exception banners, `CustomerTrackingPanel`, and `ActivityTimeline` — ideal home for attempt history & follow-up recovery actions.
   - **Activity Timeline & Tracking Service (`lib/services/activity.ts`, `lib/services/tracking.ts`):** Reused transactionally so execution/reconciliation/recovery events update timelines, notifications, and sanitized public tracking without duplicating engines.
   - **Demo Reset Service (`lib/services/demo-reset.ts`):** Extended cleanly in-place with realistic execution & recovery scenarios.
6. **Tenant Isolation & Authorization:**
   - Operational mutations enforce `getAuthContext()` (`companyId` + `OWNER|ADMIN|MEMBER` company membership + active subscription status). Demo users are blocked from destructive actions (`DELETE`, `isArchived=true`, admin changes) while allowed to evaluate operational execution flows safely within the company-scoped demo workspace.

---

## 2. Architecture & State-Transition Design

- **Additive `DeliveryStatus`:** `PENDING | ASSIGNED | IN_TRANSIT | DELIVERED | FAILED | RETURNED | CANCELLED`
- **Dedicated History Model `DeliveryExecutionAttempt` (`delivery_execution_attempts`):**
  - `@@unique([loadPlanId, deliveryId])` with cumulative `attemptNumber` (`1, 2, ...` per delivery across trips), `outcome` (`DELIVERED | FAILED_ATTEMPT | RETURNED | NOT_ATTEMPTED`), `reasonCode` (8 structured values when unsuccessful), optional `reasonDetail` (required for `OTHER`), private `notes`, optional validated `occurredAt`, server-authoritative `recordedAt`, `recordedByUserId`, `recordedByLabel`, and pre-closure `correctionHistory` JSON trail.
- **Additive `LoadPlan` Reconciliation Columns:** nullable `dispatchedAt`, `reconciledAt`, `reconciledByUserId`, `reconciliationSummary`.
- **Execution → Reconciliation → Recovery Flow:**
  1. Dispatch (`READY → DISPATCHED`): sets `dispatchedAt`, locks manifest, sets deliveries `IN_TRANSIT`.
  2. Execution (`DISPATCHED`): dispatchers record outcomes individually (`DELIVERED`, `FAILED_ATTEMPT`, `RETURNED`, `NOT_ATTEMPTED`) or bulk-confirm selected awaiting stops as `DELIVERED`. Pre-closure corrections log into `correctionHistory`.
  3. Reconciliation (`DISPATCHED → COMPLETED`): blocked if any non-cancelled stop has no recorded attempt (`409` with `unresolvedDeliveries`); atomically closes load plan with `reconciliationSummary` and releases truck/driver unless committed on another `DISPATCHED` load.
  4. Recovery (`FAILED | RETURNED`): after reconciling (not on an active load), dispatchers either **Reopen for Re-planning** (`→ PENDING`, requiring explicit review confirmation when `RETURNED` or `DAMAGED_GOODS`) or **Cancel** (`→ CANCELLED`), retaining every historical `LoadPlanItem` and `DeliveryExecutionAttempt` intact.

---

## 3. Implementation Checkpoints

- [x] **Baseline & Audit:** Branch `feature/sprint-21-delivery-execution` created from `b4ac825`, 10-point repository audit completed.
- [ ] **Checkpoint 1:** Prisma schema, additive SQL migration (`prisma/sql/sprint21_delivery_execution.sql`), runner (`scripts/migrate-sprint21.ts`), `lib/prisma.ts` delegate guard, dev DB apply.
- [ ] **Checkpoint 2:** Shared execution/reconciliation/recovery service, lifecycle/exception/tracking/activity integration, API routes, eligibility query fixes.
- [ ] **Checkpoint 3:** Load execution UI (`LoadExecutionPanel`, evolved `LoadPlanActions`), recovery history UI (`DeliveryExecutionHistoryPanel`), deliveries/dashboard/tracking/loads views.
- [ ] **Checkpoint 4:** Demo seed integration (`demo-reset.ts`) and full automated test suite.
- [ ] **Checkpoint 5:** Full quality gates, 22-step live acceptance verification, final documentation & commit.

*(Updated progressively as each checkpoint completes.)*

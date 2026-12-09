# Sprint 22 Owner Actions & Production Readiness Checklist

Because local `.env` shares the Supabase project (`hmbvqqnjkwupkclenflf.supabase.co`) with live production (`https://loadflow-one.vercel.app`), **none** of the Sprint 22 schema migrations or production scheduler jobs were applied automatically.

Complete the steps below when you are ready to promote `feature/sprint-22-workflow-automation` to staging/production.

---

## 1. Additive Database Migration (`S22-02`)

Review `prisma/sql/sprint22_workflow_automation.sql` first, then run:

1. Take a database snapshot/backup in Supabase before applying DDL.
2. Dry-run inspection (safe, no DB writes):
   - `npx tsx scripts/migrate-sprint22.ts`
3. Apply when authorized against your target database:
   - `npx tsx scripts/migrate-sprint22.ts --apply`
4. Verify Prisma schema parity:
   - `npx prisma validate`

*(Note: All ordinary LoadFlow features continue working normally even before this migration is applied because domain event outbox helpers and UI routes guard against unmigrated tables cleanly via `isPrismaSchemaSyncError`.)*

---

## 2. Production Environment Variables & Background Processor

Configure the following **server-only** variables in Vercel / hosting environment (never prefix with `NEXT_PUBLIC_`):

| Variable | Secret? | Required? | Purpose & Configuration |
|---|---|---|---|
| `AUTOMATION_PROCESSOR_SECRET` | Yes | Required for cron/processor | Random >= 32 char hex/base64 token sent via `Authorization: Bearer <secret>` to `POST /api/internal/automations/process`. (Also falls back to `CRON_SECRET` if configured for Vercel Cron.) |
| `AUTOMATION_PROCESSING_ENABLED` | No (`true`/`false`) | Recommended kill switch | Set to `true` to enable background automation processing. Set to `false` (or omit if failing closed when you want to pause all background automation execution globally without affecting core LoadFlow workflows). Default behavior: enabled when unset if valid secret is present; set `AUTOMATION_PROCESSING_ENABLED=false` for instant global emergency stop. |

### Safe Emergency Disablement (Kill Switch)
To halt all background automation processing immediately without touching core LoadFlow operations (deliveries, imports, loads, dispatch, tracking):
1. Set `AUTOMATION_PROCESSING_ENABLED=false` in Vercel Production env vars and redeploy (or disable the scheduled cron trigger).
2. `POST /api/internal/automations/process` immediately returns HTTP `503` (`PROCESSING_DISABLED`), while committed domain operations continue safely queuing events until re-enabled.

---

## 3. Scheduler Setup (Vercel Cron / External Scheduler)

Live background processing requires an external cron trigger calling:
- **Endpoint:** `POST https://loadflow-one.vercel.app/api/internal/automations/process` (or `GET`? Configure scheduler to send `POST` with header `Authorization: Bearer <AUTOMATION_PROCESSOR_SECRET>`, or Vercel Cron using `CRON_SECRET`).
- **Recommended schedule:** Every 1–2 minutes (`* * * * *` or `*/2 * * * *`) depending on plan tier (`vercel.json` is intentionally left unmodified until you select your Vercel plan cron cadence).
- **Verification:** Confirm HTTP `200` JSON response `{ ok: true, eventsProcessed, executionsProcessed, ... }` with the secret, and confirm HTTP `401` when called without Bearer token.

---

## 4. Carried-Forward Commercial Prerequisites (From Sprint 20 / 21)

Ensure existing Sprint 20 commercial settings remain configured before onboarding paying tenants:
- Disable public Supabase self-signups (`Allow new users to sign up` = OFF).
- Keep `SUPABASE_SERVICE_ROLE_KEY`, `PLATFORM_ADMIN_EMAILS`, `DEMO_COMPANY_ID`, and `DEMO_RESET_SECRET` configured server-side.
- Populate final legal/contact variables (`NEXT_PUBLIC_LEGAL_ENTITY_NAME`, `NEXT_PUBLIC_REGISTERED_ADDRESS`, `NEXT_PUBLIC_CONTACT_EMAIL`, `NEXT_PUBLIC_PRIVACY_EMAIL`, `NEXT_PUBLIC_HOSTING_PROVIDER`, `NEXT_PUBLIC_GOVERNING_LAW`) when finalizing legal disclosures.

---

## 5. Git Promotion & Deployment Order

1. Review branch `feature/sprint-22-workflow-automation` (all Sprint 22 changes isolated; `main` remains untouched at `9a2f171`).
2. Apply Section 1 (Supabase migration) **before** or together with deploying the updated app so `/api/automations/*` and `/automations` persist live rules cleanly.
3. Configure `AUTOMATION_PROCESSOR_SECRET` (or `CRON_SECRET`) and schedule `POST /api/internal/automations/process`.
4. Merge `feature/sprint-22-workflow-automation` into `main` and push when ready for deployment.

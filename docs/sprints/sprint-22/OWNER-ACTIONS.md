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

## 3. Scheduler Setup & Verified Vercel Hosting Compatibility

### Verified Hosting Project State
- **Vercel Team / Project:** `huzaifatgs-projects/loadflow` (`https://loadflow-one.vercel.app`, Node.js `24.x`, currently on the **Personal Hobby** tier).
- **Endpoint Ready:** Both `POST` and `GET` handlers at `/api/internal/automations/process` verify `AUTOMATION_PROCESSING_ENABLED` and timing-safe Bearer authentication (`AUTOMATION_PROCESSOR_SECRET` or Vercel's native `CRON_SECRET`, minimum 16 chars), then execute bounded batches (`maxEvents = 25`, `maxExecutions = 10`, `maxRuntimeMs = 20000`).

### Frequency, Limitations & Costs Compared

| Option | Target Environment | Cadence & Precision | Monthly Cost & Platform Limits | Recommendation |
|---|---|---|---|---|
| **Option A — Supabase `pg_cron` + `pg_net`** (Trigger `POST .../api/internal/automations/process` via SQL Vault secret) | Current **Vercel Hobby** testing / low-traffic staging | Every **2–5 minutes** (exact Postgres minute schedule) | **\$0/month** on current tiers. Supabase free-tier projects **pause after 7 days of zero activity** (pausing `pg_cron` until next request); **Vercel Hobby ToS permits non-commercial personal use only**. | **Simplest reliable \$0/mo solution** for sub-daily background processing while testing on Vercel Hobby. |
| **Option B — Vercel Hobby Daily Cron (`vercel.json`: `0 6 * * *`)** | Non-commercial testing without sub-daily urgency | **Once per day max** (±59 min execution window) | **\$0/month**. Native `vercel.json` cron expressions faster than once daily (e.g. `*/5 * * * *`) **fail Vercel Hobby deployment**. | Acceptable only as a daily sweep during development if immediate near-real-time firing isn't needed. |
| **Option C — Vercel Pro Native Cron (`vercel.json`: `*/2 * * * *`)** | **Commercial Production** | Every **1–2 minutes** (per-minute precision) | **\$20/month per seat** (Pro plan). Required anyway by Vercel Terms of Service for commercial SaaS workloads; supports automatic `CRON_SECRET` Bearer auth out of the box. | **Recommended for commercial production launch**: zero external scheduler to maintain. |

*(Why Next.js `after()` alone was not relied upon as the primary executor: although Vercel Fluid Compute gives Hobby functions up to 300s `maxDuration`, `after()` is best-effort without durable queue retries if a container terminates mid-run. Keeping durable outbox rows + scheduled `/api/internal/automations/process` sweeps ensures committed workflows never silently drop.)*

### Verification After Configuring Scheduler
1. Add `AUTOMATION_PROCESSOR_SECRET` (or `CRON_SECRET`, >= 32 random chars) and `AUTOMATION_PROCESSING_ENABLED=true` in Vercel Production env vars **only after** applying the Sprint 22 SQL migration.
2. Confirm an authenticated `POST` (or Vercel Cron `GET`) returns HTTP `200` with `{ ok: true, ... }`, and an unauthenticated call returns HTTP `401`.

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

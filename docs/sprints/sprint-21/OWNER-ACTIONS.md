# Required Owner Actions & External Configuration (Sprint 20 + Sprint 21)

This consolidated checklist carries forward all outstanding external/production requirements from [Sprint 20 Owner Actions](../sprint-20/OWNER-ACTIONS.md) and includes Sprint 21 database deployment and post-deployment verification steps. All Sprint 21 code, SQL migrations, tests, and documentation reside on `feature/sprint-21-delivery-execution` (`main` remains untouched at `529fdc4`).

---

## 1. Production Database Migrations (When Merging / Deploying)

1. **Apply Sprint 20 migration (if production DB is separate from dev):**
   - Dev status: **APPLIED** (`aws-0-eu-west-1.pooler.supabase.com:6543`) and `LoadFlow Demo Logistics` (`fae92e6a-66ec-4653-8eea-914089cf7453`) marked `is_demo = true`.
   - Production commands:
     - `npx tsx scripts/migrate-sprint20.ts` (dry-run inspect)
     - `npx tsx scripts/migrate-sprint20.ts --apply`
     - `npx tsx scripts/setup-demo-company.ts` (pins `is_demo = true` on demo workspace)
2. **Apply Sprint 21 additive migration (if production DB is separate from dev):**
   - Dev status: **APPLIED** (all 16 statements in `prisma/sql/sprint21_delivery_execution.sql` verified on dev DB).
   - Production commands:
     - `npx tsx scripts/migrate-sprint21.ts` (dry-run inspect)
     - `npx tsx scripts/migrate-sprint21.ts --apply` (adds `FAILED`/`RETURNED` to `delivery_status`, `DELIVERY_ATTEMPT_FAILED`/`DELIVERY_RETURNED`/`DELIVERY_REOPENED` to `tracking_event_type`, creates `delivery_execution_outcome` & `delivery_failure_reason` enums, adds nullable dispatch & reconciliation columns on `load_plans`, creates `delivery_execution_attempts` table + indexes + RLS policy).
3. **Optional Demo Dataset Refresh:**
   - The existing dev demo workspace was left untouched. Once Sprint 21 is deployed (or whenever you want the demo workspace to showcase the new Sprint 21 active/reconciled/recovery scenarios immediately), run `npx tsx scripts/seed-demo-data.ts` (or trigger `POST /api/demo/reset` when `ALLOW_DEMO_RESET="true"`).

---

## 2. Carried-Forward Sprint 20 Infrastructure & Launch Prerequisites

A successful Sprint 21 feature build does not bypass Sprint 20's remaining external infrastructure requirements before public commercial launch:

### A. Rotate Exposed Demo Credentials & Separate Environments
1. Rotate `demo@loadflow.app`'s password in Supabase Auth (the previous literal password existed in Git history before Sprint 20) and update `DEMO_USER_PASSWORD` in `.env` and Vercel.
2. Provision separate Supabase projects for Dev, QA (`QA_USER_EMAIL` / `QA_USER_PASSWORD`), Dedicated Public Demo (`DEMO_SUPABASE_URL` / `DEMO_SUPABASE_ANON_KEY`), and Production.

### B. Configure Host / Vercel Environment Variables

| Variable | Required For | Notes |
|---|---|---|
| `PLATFORM_ADMIN_EMAILS` | `/admin/access-requests` & `/api/admin/access-requests/*` | Comma-separated owner/admin emails. **Fail-closed if unset** (`404`/`403`). |
| `SUPABASE_SERVICE_ROLE_KEY` | Creating pre-confirmed user accounts directly on `/invite/[token]` | **Server-only** (never `NEXT_PUBLIC_`). Required when public Supabase signup is disabled. |
| `DEMO_COMPANY_ID` | Extra pin on `GET /api/demo` & `POST /api/demo/reset` | Current dev demo UUID: `fae92e6a-66ec-4653-8eea-914089cf7453`. |
| `DEMO_RESET_SECRET` / `DEMO_CRON_SECRET` | `POST /api/demo/reset` Bearer auth | `>= 16` chars (32+ hex recommended). |
| `ALLOW_DEMO_RESET` | Automated resets in production (`"true"`) | Defaults to disabled (`403`) in production. |
| `DEMO_SUPABASE_URL` / `DEMO_SUPABASE_ANON_KEY` | Dedicated Supabase project for public demo | Optional; falls back to `NEXT_PUBLIC_SUPABASE_URL` + `isDemo` DB check if unset. |
| `QA_USER_EMAIL` / `QA_USER_PASSWORD` | Running `scripts/qa-test.js` | Must differ from `DEMO_USER_EMAIL`. |
| `NEXT_PUBLIC_SITE_URL` | Canonical origin / OpenGraph metadata & fallback invite URLs | Defaults to `https://loadflow-one.vercel.app`. |

### C. Supabase Auth Dashboard Configuration
1. **Disable Public Signups:** Supabase Dashboard -> *Authentication -> Providers / User Signups* -> turn off **"Allow new users to sign up"**.
2. **Protect Demo Password Changes:** Restrict credential changes for the shared demo user (`app/reset-password/page.tsx` also blocks demo accounts).
3. **Password Recovery Redirect URL & SMTP:** Add `<YOUR_SITE_URL>/auth/callback` (and `http://localhost:3000/auth/callback`) to Redirect URLs and configure custom SMTP under *Project Settings -> Auth*.

### D. Legal / Contact Placeholders & Nightly Demo Reset Cron
1. Supply public site config vars used by `lib/site-config.ts`, `/privacy`, `/terms`, and `/contact`:
   - `NEXT_PUBLIC_LEGAL_ENTITY_NAME`
   - `NEXT_PUBLIC_REGISTERED_ADDRESS`
   - `NEXT_PUBLIC_CONTACT_EMAIL`
   - `NEXT_PUBLIC_PRIVACY_EMAIL`
   - `NEXT_PUBLIC_HOSTING_PROVIDER`
   - `NEXT_PUBLIC_GOVERNING_LAW`
2. Configure a scheduled job (Vercel Cron or GitHub Actions) to call `POST <YOUR_SITE_URL>/api/demo/reset` daily with `Authorization: Bearer <DEMO_CRON_SECRET>` when `ALLOW_DEMO_RESET="true"`. See `docs/ENVIRONMENT-SEPARATION.md`.

---

## 3. Manual Browser Walkthrough Recommended Before Merging

- Live Chrome DevTools was unavailable during automated runs (`DevToolsActivePort` ENOENT). After reviewing/deploying to preview, perform a quick interactive browser walkthrough of:
  1. Dispatching a load plan on `/loads/[id]`, recording a mix of Delivered / Failed / Returned stops via `LoadExecutionPanel`, confirming bulk Delivered confirmation, verifying premature Reconcile block, then closing cleanly.
  2. Opening a failed/returned delivery on `/deliveries/[id]` (`DeliveryExecutionHistoryPanel`) and Exception Center (`/dashboard`), reopening for re-planning, allocating onto a second load plan, and inspecting the customer `/track/[token]` view.

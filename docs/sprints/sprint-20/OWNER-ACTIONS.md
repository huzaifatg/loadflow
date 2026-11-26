# Sprint 20 — Required Owner Actions & External Configuration

All application code, idempotent database SQL, tests, and documentation for
Sprint 20 are committed on `feature/sprint-20-commercial-foundation`.
On the configured development Supabase database (`DATABASE_URL`), the additive
Sprint 20 migration (`migrate-sprint20.ts --apply`) has already been applied
and `LoadFlow Demo Logistics` (`fae92e6a-66ec-4653-8eea-914089cf7453`) has been
marked `is_demo = true`. The items below still require owner action in external
infrastructure and production deployment before public launch.

---

## 1. Production Database Migration & Demo Company Setup (When Merging/Deploying)

- **Local dev DB status:** **APPLIED** (all 17 statements in [prisma/sql/sprint20_commercial_foundation.sql](../../../prisma/sql/sprint20_commercial_foundation.sql) verified on `aws-0-eu-west-1.pooler.supabase.com:6543`, and `LoadFlow Demo Logistics` marked `is_demo = true`).
- **Production DB status (if separate from dev):** Run `npx tsx scripts/migrate-sprint20.ts --apply` and `npx tsx scripts/setup-demo-company.ts` against the production DB when deploying Sprint 20.
- **Optional curated demo data refresh:** When ready to replace the 42 existing mixed deliveries in `LoadFlow Demo Logistics` with the deterministic curated dataset (`Northwind Regional Distribution (Demo)`), run `npx tsx scripts/seed-demo-data.ts`.

---

## 2. Rotate Exposed Demo Credentials & Separate QA / Demo Projects

1. Rotate `demo@loadflow.app`'s password in Supabase Auth (the previous literal password existed in Git history before Sprint 20) and update `DEMO_USER_PASSWORD` in `.env` and Vercel.
2. Provision separate Supabase projects for Dev, QA (`QA_USER_EMAIL` / `QA_USER_PASSWORD`), Dedicated Public Demo (`DEMO_SUPABASE_URL` / `DEMO_SUPABASE_ANON_KEY`), and Production.

---

## 3. Configure Host / Vercel Environment Variables

| Variable | Required For | Notes |
|---|---|---|
| `PLATFORM_ADMIN_EMAILS` | `/admin/access-requests` & `/api/admin/access-requests/*` | Comma-separated owner/admin emails. **Fail-closed if unset** (`404`/`403`). |
| `SUPABASE_SERVICE_ROLE_KEY` | Creating pre-confirmed user accounts directly on `/invite/[token]` | **Server-only** (never `NEXT_PUBLIC_`). Required when public Supabase signup is disabled. |
| `DEMO_COMPANY_ID` | Extra pin on `GET /api/demo` & `POST /api/demo/reset` | Current dev demo UUID: `fae92e6a-66ec-4653-8eea-914089cf7453`. |
| `DEMO_RESET_SECRET` / `DEMO_CRON_SECRET` | `POST /api/demo/reset` Bearer auth | >= 16 chars (32+ hex recommended). |
| `ALLOW_DEMO_RESET` | Automated resets in production (`"true"`) | Defaults to disabled (`403`) in production. |
| `DEMO_SUPABASE_URL` / `DEMO_SUPABASE_ANON_KEY` | Dedicated Supabase project for public demo | Optional; falls back to `NEXT_PUBLIC_SUPABASE_URL` + `isDemo` DB check if unset. |
| `QA_USER_EMAIL` / `QA_USER_PASSWORD` | Running `scripts/qa-test.js` | Must differ from `DEMO_USER_EMAIL`. |
| `NEXT_PUBLIC_SITE_URL` | Canonical origin / OpenGraph metadata & fallback invite URLs | Defaults to `https://loadflow-one.vercel.app`. |

---

## 4. Supabase Auth Dashboard Configuration

1. **Disable Public Signups:** Supabase Dashboard → *Authentication → Providers / User Signups* → turn off **"Allow new users to sign up"**.
2. **Protect Demo Password Changes:** Enable **"Secure password change"** / restrict credential changes for the shared demo user (`app/reset-password/page.tsx` also blocks demo accounts).
3. **Password Recovery Redirect URL & SMTP:** Add `<YOUR_SITE_URL>/auth/callback` (and `http://localhost:3000/auth/callback`) to Redirect URLs and configure custom SMTP under *Project Settings → Auth*.

---

## 5. Supply Legal & Contact Placeholders Before Public Launch

Set these `NEXT_PUBLIC_*` environment variables (used by [lib/site-config.ts](../../../lib/site-config.ts), `/privacy`, `/terms`, `/contact`):

- `NEXT_PUBLIC_LEGAL_ENTITY_NAME`
- `NEXT_PUBLIC_REGISTERED_ADDRESS`
- `NEXT_PUBLIC_CONTACT_EMAIL`
- `NEXT_PUBLIC_PRIVACY_EMAIL`
- `NEXT_PUBLIC_HOSTING_PROVIDER`
- `NEXT_PUBLIC_GOVERNING_LAW`

---

## 6. Configure Scheduled Nightly Demo Reset

Configure an external scheduler (Vercel Cron or GitHub Actions) to call `POST <YOUR_SITE_URL>/api/demo/reset` daily with `Authorization: Bearer <DEMO_CRON_SECRET>` when `ALLOW_DEMO_RESET="true"`. See [docs/ENVIRONMENT-SEPARATION.md](../../ENVIRONMENT-SEPARATION.md).

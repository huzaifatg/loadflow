# Sprint 20 — Required Owner Actions & External Configuration

All application code, idempotent database SQL, tests, and documentation for
Sprint 20 are committed on `feature/sprint-20-commercial-foundation`. The items
below require action in external infrastructure (Supabase, hosting provider, or
legal/business inputs) by the repository owner before wider public exposure.

---

## 1. Apply the Sprint 20 Database Migration

- **What:** Execute [prisma/sql/sprint20_commercial_foundation.sql](../../../prisma/sql/sprint20_commercial_foundation.sql) against your PostgreSQL database.
- **Why:** Adds `subscription_status`, `access_request_status`, `invitation_status` enums; `companies.is_demo`, `subscription_status`, `billing_email`, `billing_owner_user_id`, `subscription_updated_at`; and tables `access_requests` & `company_invitations` + RLS policies.
- **How to preview safely (dry-run):** `npx tsx scripts/migrate-sprint20.ts`
- **How to apply when ready:** `npx tsx scripts/migrate-sprint20.ts --apply` (or paste the SQL file into the Supabase SQL Editor).
- **Safe without it?** No for Sprint 20 runtime — `AccessRequest`, `CompanyInvitation`, `Company.isDemo`, and `Company.subscriptionStatus` queries require these columns/tables once deployed.

---

## 2. Isolate Demo Workspace & Rotate Previously Exposed Demo Credentials

- **What:**
  1. Rotate the shared demo user's password in Supabase Auth (the previous password existed in `scripts/qa-test.js` Git history).
  2. Mark the dedicated demo company as `isDemo = true`: `npx tsx scripts/setup-demo-company.ts` and record the printed `DEMO_COMPANY_ID`.
  3. Seed the curated dataset: `npx tsx scripts/seed-demo-data.ts`.
  4. **Recommended:** Provision a **separate Supabase project** for the public demo and configure `DEMO_SUPABASE_URL` + `DEMO_SUPABASE_ANON_KEY`, plus a dedicated QA user (`QA_USER_EMAIL` + `QA_USER_PASSWORD`) in a separate QA/dev database.
- **Safe without `DEMO_SUPABASE_URL`?** Partially — `GET /api/demo` blocks login if the demo user's company does not have `isDemo = true` (`503`), and mutations/deletes/settings edits are blocked in code. However, separate Supabase databases remain strongly recommended so demo traffic never shares DB resources with real customers.

---

## 3. Configure Environment Variables (Host / Vercel / `.env`)

| Variable | Required For | Notes |
|---|---|---|
| `PLATFORM_ADMIN_EMAILS` | `/admin/access-requests` & `/api/admin/access-requests/*` | Comma-separated owner/admin emails. **Fail-closed if unset** (returns 404/403). |
| `SUPABASE_SERVICE_ROLE_KEY` | Creating new password accounts directly from `/invite/[token]` | **Server-only** (`NEVER` prefix with `NEXT_PUBLIC_`). Required to create pre-confirmed users when public Supabase signup is disabled. |
| `DEMO_COMPANY_ID` | Extra pin on `GET /api/demo` & `POST /api/demo/reset` | UUID of the `isDemo = true` company. |
| `DEMO_RESET_SECRET` / `DEMO_CRON_SECRET` | `POST /api/demo/reset` Bearer auth | >= 16 characters (32+ hex recommended). |
| `ALLOW_DEMO_RESET` | Automated resets in production (`"true"`) | Defaults to disabled (`403`) in production. |
| `DEMO_SUPABASE_URL` / `DEMO_SUPABASE_ANON_KEY` | Dedicated Supabase project for public demo | Optional; falls back to `NEXT_PUBLIC_SUPABASE_URL` + `isDemo` DB check if unset. |
| `QA_USER_EMAIL` / `QA_USER_PASSWORD` | Running `scripts/qa-test.js` | Must differ from `DEMO_USER_EMAIL`. |
| `NEXT_PUBLIC_SITE_URL` | Canonical origin / OpenGraph metadata & fallback invite URLs | Defaults to `https://loadflow-one.vercel.app`. |

---

## 4. Supabase Auth Dashboard Configuration

1. **Disable Public Signups:** In Supabase Dashboard → *Authentication → Providers / User Signups*, disable **"Allow new users to sign up"** (`enable_signup = false`).
   - Application fallback: even while enabled, `getAuthContext()` refuses to create a company for uninvited users and routes them to `/workspace-unavailable`.
2. **Protect Demo Password Changes:** Enable **"Secure password change"** / disable self-service credential updates for the shared demo user, and remember `/reset-password` blocks demo accounts on the app side.
3. **Password Recovery Redirect URL & SMTP:** Add `<YOUR_SITE_URL>/auth/callback` (and `http://localhost:3000/auth/callback` for dev) to *Authentication → URL Configuration → Redirect URLs*, and configure custom SMTP under *Project Settings → Auth* so `resetPasswordForEmail` delivers reliably in production.

---

## 5. Supply Legal & Contact Placeholders Before Public Launch

Configure these `NEXT_PUBLIC_*` environment variables (used by [lib/site-config.ts](../../../lib/site-config.ts), `/privacy`, `/terms`, `/contact`):

- `NEXT_PUBLIC_LEGAL_ENTITY_NAME` (replaces `[Owner input required: Legal Entity Name]`)
- `NEXT_PUBLIC_REGISTERED_ADDRESS` (replaces `[Owner input required: Registered Office Address]`)
- `NEXT_PUBLIC_CONTACT_EMAIL` (replaces `[Owner input required: Contact Email]`)
- `NEXT_PUBLIC_PRIVACY_EMAIL` (replaces `[Owner input required: Privacy Contact Email]`)
- `NEXT_PUBLIC_HOSTING_PROVIDER` (replaces `[Owner input required: Cloud & Database Hosting Region]`)
- `NEXT_PUBLIC_GOVERNING_LAW` (replaces `[Owner input required: Governing Jurisdiction / Country]`)

---

## 6. Configure Scheduled Nightly Demo Reset

See [docs/ENVIRONMENT-SEPARATION.md](../../ENVIRONMENT-SEPARATION.md). Configure a daily scheduler (Vercel Cron or GitHub Actions) to send `POST <YOUR_SITE_URL>/api/demo/reset` with `Authorization: Bearer <DEMO_CRON_SECRET>` when `ALLOW_DEMO_RESET="true"`.

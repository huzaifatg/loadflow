# LoadFlow Environment & Demo Isolation Guide

To prevent QA testing or development experiments from contaminating the public
prospect demo—and to keep real customer workspaces completely isolated—separate
four logical environments.

## Recommended 4-Environment Topology

| Environment | Database & Supabase Project | Purpose |
|---|---|---|
| **Development** | Dedicated dev Supabase project or local PostgreSQL (`localhost`) | Active engineering work, schema testing, seed experiments |
| **QA / Automated Tests** | Dedicated QA Supabase project (`QA_USER_EMAIL` / `QA_USER_PASSWORD`) | Integration tests (`scripts/qa-test.js`), pre-release verification |
| **Public Demo** | Ideally a **dedicated Demo Supabase project** (`DEMO_SUPABASE_URL`, `DEMO_SUPABASE_ANON_KEY`) OR, as an interim fallback, an isolated `Company` with `isDemo = true` | Prospect self-serve evaluation via `GET /api/demo` |
| **Production (Customers)** | Dedicated production Supabase project (`DATABASE_URL`, `DIRECT_URL`) | Paying / private-preview companies provisioned via `/request-access` |

## Important Safeguards Implemented in Code

1. **`GET /api/demo` Isolation Check:** Even if `DEMO_SUPABASE_URL` is not set yet,
   `/api/demo` signs in with `DEMO_USER_EMAIL` / `DEMO_USER_PASSWORD` and verifies
   that the user belongs to a `Company` with `isDemo === true` (and matches
   `DEMO_COMPANY_ID` if configured). If not, it immediately signs out and returns `503`.
2. **`POST /api/demo/reset` Scope & Safety:**
   - Disabled in production unless `ALLOW_DEMO_RESET="true"`.
   - Requires `Authorization: Bearer <DEMO_RESET_SECRET>` (or `DEMO_CRON_SECRET`, >= 16 chars).
   - Executes `resetDemoCompany()` strictly scoped to `companyId` and throws
     `NonDemoCompanyError` if `company.isDemo !== true`.
3. **No QA Fallback to Demo Credentials:** `scripts/qa-test.js` requires explicit
   `QA_USER_EMAIL` and `QA_USER_PASSWORD` and aborts if `QA_USER_EMAIL === DEMO_USER_EMAIL`.

## Scheduled Reset Dependency (Owner Configuration)

LoadFlow does not ship a background daemon inside Next.js. To enable automated
nightly demo resets:
1. Set `ALLOW_DEMO_RESET="true"` and `DEMO_CRON_SECRET` (random >= 32 hex chars)
   in the demo/production host environment.
2. Configure an external cron scheduler (e.g., GitHub Actions scheduled workflow,
   Vercel Cron, or cloud scheduler) to `POST https://<your-domain>/api/demo/reset`
   daily at e.g. `03:00 UTC` with header `Authorization: Bearer <DEMO_CRON_SECRET>`.

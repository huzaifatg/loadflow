# Required Owner Actions & External Configuration (Sprint 20 + Sprint 21)

This consolidated checklist carries forward all outstanding external/production requirements from Sprint 20 and adds Sprint 21 database deployment steps. Application code and migrations for Sprint 21 live on `feature/sprint-21-delivery-execution`.

---

## 1. Production Database Migrations (When Merging / Deploying)

1. **Apply Sprint 20 migration (if production DB is separate from dev):**
   - `npx tsx scripts/migrate-sprint20.ts` (dry-run inspect)
   - `npx tsx scripts/migrate-sprint20.ts --apply`
   - `npx tsx scripts/setup-demo-company.ts` (pins `is_demo = true` on demo workspace)
2. **Apply Sprint 21 additive migration:**
   - `npx tsx scripts/migrate-sprint21.ts` (dry-run inspect)
   - `npx tsx scripts/migrate-sprint21.ts --apply` (adds `FAILED`/`RETURNED` to `delivery_status`, `DELIVERY_ATTEMPT_FAILED`/`DELIVERY_RETURNED`/`DELIVERY_REOPENED` to `tracking_event_type`, creates `delivery_execution_outcome` & `delivery_failure_reason` enums, adds nullable reconciliation columns on `load_plans`, creates `delivery_execution_attempts` table + indexes + RLS policy).
3. **Optional Demo Dataset Refresh:**
   - Once Sprint 21 is deployed, run `npx tsx scripts/seed-demo-data.ts` if you want the demo company reset to showcase the new Sprint 21 active/reconciled/recovery scenarios immediately.

---

## 2. Carried-Forward Sprint 20 Infrastructure & Launch Prerequisites

1. **Rotate Demo Password & Separate Environments:**
   - Rotate the shared demo user's password in Supabase Auth and update `DEMO_USER_PASSWORD`.
   - Use separate Supabase projects for Dev, QA (`QA_USER_EMAIL` / `QA_USER_PASSWORD`), Dedicated Public Demo (`DEMO_SUPABASE_URL` / `DEMO_SUPABASE_ANON_KEY`), and Production.
2. **Host / Vercel Environment Variables:**
   - `PLATFORM_ADMIN_EMAILS` (fail-closed admin allowlist for `/admin/access-requests`)
   - `SUPABASE_SERVICE_ROLE_KEY` (server-only for invite acceptance provisioning)
   - `DEMO_COMPANY_ID`, `DEMO_RESET_SECRET` / `DEMO_CRON_SECRET`, `ALLOW_DEMO_RESET`
   - `NEXT_PUBLIC_SITE_URL`
   - Legal/contact placeholders: `NEXT_PUBLIC_LEGAL_ENTITY_NAME`, `NEXT_PUBLIC_REGISTERED_ADDRESS`, `NEXT_PUBLIC_CONTACT_EMAIL`, `NEXT_PUBLIC_PRIVACY_EMAIL`, `NEXT_PUBLIC_HOSTING_PROVIDER`, `NEXT_PUBLIC_GOVERNING_LAW`.
3. **Supabase Auth Dashboard Settings:**
   - Turn OFF **"Allow new users to sign up"** (enforce invite-only access at the IdP too).
   - Protect demo credential changes & configure custom SMTP + `<YOUR_SITE_URL>/auth/callback` redirect URLs.
4. **Nightly Demo Reset Scheduler:**
   - Configure cron to `POST <YOUR_SITE_URL>/api/demo/reset` with `Authorization: Bearer <DEMO_CRON_SECRET>` when `ALLOW_DEMO_RESET="true"`.

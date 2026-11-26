# Sprint 20 — Commercial Foundation, Customer Access & SaaS Readiness

> Final execution record on branch `feature/sprint-20-commercial-foundation` (branched from `main` @ `529fdc4`).
> **Never merged to main.**

## Objective
Make LoadFlow a trustworthy, invite-only B2B SaaS capable of onboarding SMB distribution teams: truthful public positioning, request-access lead capture, isolated & protected demonstration workspace, backend-enforced invite-only authentication with company roles, and subscription-ready company schema without premature billing.

## Workstream & Acceptance Checklist
Legend: `[x]` Implemented and verified · `[P]` Prepared (awaiting external infra/owner config)

### Workstream 1 — Public Website & Commercial Positioning
- [x] Truthful landing page (`"Dispatch and load planning, simplified."`), capabilities (clarifying weight/capacity optimizer vs routing, dispatch-managed tracking vs live telemetry), operational workflow, SMB distributor fit + explicit scope boundaries
- [x] Removed fabricated metrics/claims (`LandingHero`, `LandingShowcase`, `LandingStats`, etc. and AI-generated hero/OG PNGs)
- [x] Replaced programmatic `app/opengraph-image.tsx` and updated `app/layout.tsx` metadata via `lib/site-config.ts`
- [x] `/privacy`, `/terms`, and `/contact` pages created with explicit `[Owner input required: ...]` placeholders + pre-launch warning banners
- [x] `/signup` aligned with invite-only model; `/login` updated with `/forgot-password`, `/request-access`, safe relative `next` redirect, and `/api/demo`
- [x] `lib/security/public-routes.ts` integrated into `lib/supabase/middleware.ts`

### Workstream 2 — Request Access & Lead Capture
- [x] `AccessRequest` Prisma model + SQL DDL (`access_requests`, RLS enabled with no anon/authenticated grants/policies)
- [x] `lib/services/access-requests.ts`: HTML/text sanitization, input validation, honeypot suppression, 24h duplicate suppression, lifecycle (`PENDING → REVIEWED → APPROVED | REJECTED`)
- [x] `POST /api/access-requests`: rate-limited (`5 / 15min` per IP via bounded in-memory sliding window)
- [x] `/request-access` responsive UI + `RequestAccessForm`
- [x] Platform-admin review console (`/admin/access-requests`, returns `404` for non-admins) & `GET/PATCH /api/admin/access-requests*` gated by `PLATFORM_ADMIN_EMAILS` (fail-closed)
- [x] Approval transactionally provisions non-demo `PILOT` `Company` + hashed single-use `OWNER` `CompanyInvitation`

### Workstream 3 — Demo Environment Isolation & Protection
- [x] `Company.isDemo` schema flag + SQL column
- [x] `lib/services/demo-reset.ts`: strictly refuses `isDemo !== true`, scopes all 13 delete passes to `companyId`, seeds deterministic date-relative dataset (trucks, drivers, completed/overdue/in-transit/pending deliveries, load plans with intentional conflict, active tracking links & milestones, activity log, saved views, CSV import job)
- [x] `GET /api/demo` verifies `company.isDemo === true` (and optional `DEMO_COMPANY_ID`) and signs out + returns `503` otherwise; supports `DEMO_SUPABASE_URL` / `DEMO_SUPABASE_ANON_KEY`
- [x] `POST /api/demo/reset` refactored to call `resetDemoCompany()` cleanly without shell `exec`; Bearer secret (`DEMO_RESET_SECRET` / `DEMO_CRON_SECRET`) + production `ALLOW_DEMO_RESET=true` guard
- [x] Demo protections: `403 DEMO_RESTRICTED` on `PATCH /api/company`, `DELETE` routes (`/trucks`, `/drivers`, `/deliveries`, `/loads`, `/tracking`), `isArchived=true` on fleet/deliveries, destructive bulk delivery actions (`archive`/`cancel`), invitations/member mutations, and `/reset-password`
- [x] `DemoBanner` + `Sidebar` (`Demo Workspace` / `Company Workspace`) UI indicators + `Request Private Workspace` CTA
- [x] Hardcoded credentials removed from `scripts/qa-test.js`; `scripts/setup-demo-company.ts` & `docs/ENVIRONMENT-SEPARATION.md` created
- [P] Owner infrastructure actions documented in `OWNER-ACTIONS.md` (credential rotation, separate Supabase project, scheduled cron)

### Workstream 4 — Invite-Only Auth, Invitations, Roles & Recovery
- [x] Removed auto-provisioning from `lib/auth.ts`; added pure `resolveWorkspaceAccess()` + `getWorkspaceAccessState()`
- [x] `/workspace-unavailable` page + `app/(dashboard)/layout.tsx` gate
- [x] `CompanyInvitation` model + `lib/services/invitations.ts` (32-byte random token, SHA-256 hash stored, 7-day expiry, conditional atomic `updateMany` single-use claim, email + company + role binding, activity logging)
- [x] `/api/invitations`, `/api/invitations/[id]`, `/api/invitations/accept` (supports signed-in acceptance and server-side pre-confirmed account creation via `createAdminClient()` + rollback on DB failure), `/api/company/members*`
- [x] Minimal `OWNER | ADMIN | MEMBER` permissions enforced via `lib/security/roles.ts`
- [x] `/invite/[token]` + `AcceptInvitationClient` UI; `TeamManagementPanel` inside Settings
- [x] Password recovery (`/api/auth/forgot-password`, `/forgot-password`, `/reset-password`, `/auth/callback` safe `next`)
- [P] Supabase public signup toggle & custom SMTP/redirect URLs documented in `OWNER-ACTIONS.md`

### Workstream 5 — Subscription-Ready Company Architecture
- [x] `SubscriptionStatus` enum + `Company` fields (`subscriptionStatus`, `billingEmail`, `billingOwnerUserId`, `subscriptionUpdatedAt`)
- [x] `lib/services/subscription.ts` + active subscription gate (`SUSPENDED`/`CANCELED` block workspace access)
- [x] Read-only Workspace Subscription panel + `OWNER`-only billing email edit in Settings
- [x] `docs/SUBSCRIPTION-ARCHITECTURE.md` extension guide (no Stripe/billing tiers added)

### Database Migrations & Security Docs
- [x] Additive SQL: `prisma/sql/sprint20_commercial_foundation.sql`
- [x] Dry-run/apply script: `scripts/migrate-sprint20.ts` (verified 17 statements cleanly in dry-run; `--apply` left for authorized owner execution)
- [x] Corrected `prisma/rls/README.md` to accurately reflect application-layer runtime enforcement + prepared `withRLS()` helper

## Environment Variables Introduced / Used
- `PLATFORM_ADMIN_EMAILS` (server-only comma-separated allowlist for `/admin/access-requests`)
- `SUPABASE_SERVICE_ROLE_KEY` (server-only for creating user accounts from `/invite/[token]`)
- `DEMO_COMPANY_ID`, `DEMO_RESET_SECRET` / `DEMO_CRON_SECRET`, `ALLOW_DEMO_RESET`
- `DEMO_SUPABASE_URL`, `DEMO_SUPABASE_ANON_KEY` (optional isolated demo Supabase project)
- `QA_USER_EMAIL`, `QA_USER_PASSWORD`, `QA_BASE_URL` (for `scripts/qa-test.js`)
- Public site/legal placeholders: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_LEGAL_ENTITY_NAME`, `NEXT_PUBLIC_REGISTERED_ADDRESS`, `NEXT_PUBLIC_CONTACT_EMAIL`, `NEXT_PUBLIC_PRIVACY_EMAIL`, `NEXT_PUBLIC_HOSTING_PROVIDER`, `NEXT_PUBLIC_GOVERNING_LAW`

## Validation Results (Verified After Final Code Edits)
- `npx prisma validate` → **Passed** (`prisma/schema.prisma` valid)
- `npm run prisma:generate` (within `npm run build`) → **Passed** (`v6.19.3`, all 17 models verified)
- `npx tsx --test` (all 21 `.test.ts` files under `lib/`) → **Passed (`402/402` tests across `157` suites, `0` failures)**
- `npm run build` → **Passed (Exit `0`)** — Turbopack compiled in `5.5s`, TypeScript finished in `5.3s` (`0` errors), all `60` routes generated cleanly
- `npx eslint` on Sprint 20 modified/created files → **0 errors, 0 warnings** across all Sprint 20 files (note: untouched pre-existing `react-hooks/set-state-in-effect` at `components/layout/DashboardLayoutShell.tsx:90`)

## Git Branch & Checkpoints
- Branch: `feature/sprint-20-commercial-foundation` (from `main` @ `529fdc4`)
- Commits:
  1. `fb65dfb` — Sprint 20 execution setup and agent handoff
  2. `bbbadda` — Schema, SQL migration, and commercial security foundations
  3. `f495ec7` — Public website, commercial positioning, and legal/auth pages
  4. `9f4b301` — Request-access lead capture and platform-admin review
  5. `9a7c916` — Demo environment isolation, curated reset, and guards
  6. `693a914` — Invite-only auth, invitations, roles, password recovery, subscription readiness
  7. Final test + doc checkpoint (committed immediately after this update)

## External / Owner Dependencies
All owner actions are itemized in [OWNER-ACTIONS.md](./OWNER-ACTIONS.md).

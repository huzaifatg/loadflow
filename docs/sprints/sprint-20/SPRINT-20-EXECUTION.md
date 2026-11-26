# Sprint 20 — Commercial Foundation, Customer Access & SaaS Readiness

> Living execution log. Source of truth for any agent resuming this sprint.
> Branch: `feature/sprint-20-commercial-foundation` (from `main` @ `529fdc4`). **Never merge to main.**

## Objective
Make LoadFlow a credible, invite-only B2B SaaS that can onboard its first SMB distribution customers:
truthful public site, request-access lead capture, isolated/protected demo, backend-enforced invite-only
access with roles, and subscription-ready company fields (no billing).

## Strategic decisions (fixed by product owner)
- Positioning: "Dispatch and load planning, simplified." Not an ERP. Load Optimizer = capacity/weight based, NOT route optimization.
- Market: SMB depot-based distributors (3–30 vehicles is a hypothesis, not a restriction).
- Access: invite-only; request-access applications + guided pilots.
- Model: one company = one subscription, many users. No Stripe/pricing this sprint.

## Architecture decisions (this sprint)
| Topic | Decision |
|---|---|
| Platform admin (reviews access requests) | Env allowlist `PLATFORM_ADMIN_EMAILS` (comma-separated). Console at `/admin/access-requests`; returns 404 for everyone else. No platform-admin DB table yet. |
| Auto-provisioning | **Removed.** `getAuthContext()` no longer creates a company for unknown users. Users without membership see `/workspace-unavailable`. |
| Invitations | `CompanyInvitation` model, 32-byte random token (base64url), SHA-256 hash stored, 7-day expiry, single-use via conditional `updateMany`, bound to email + company + role. Link delivered manually (copy once) — no email sender configured. |
| New-account creation on invite accept | Server-side via Supabase Admin API (`SUPABASE_SERVICE_ROLE_KEY`, server-only) with `email_confirm: true`, so provider-level public signup can be disabled. Existing accounts must sign in first. |
| Roles | OWNER (all), ADMIN (company settings, invite MEMBER, remove MEMBER), MEMBER (operations only). Only platform-admin approval creates OWNER invitations. |
| Demo | `Company.isDemo` flag. Demo login refuses unless the demo user's company `isDemo = true`. Demo company is reset by `resetDemoCompany()` (company-scoped, transactional, refuses non-demo companies). Destructive/admin actions blocked for demo. |
| Subscription readiness | `Company.subscriptionStatus` (PILOT/TRIALING/ACTIVE/PAST_DUE/SUSPENDED/CANCELED, default ACTIVE for existing rows) + `billingEmail`. SUSPENDED/CANCELED block workspace access. OWNER = billing owner. |
| DB changes | Additive, idempotent SQL in `prisma/sql/sprint20_commercial_foundation.sql`, applied via `scripts/migrate-sprint20.ts --apply` (dry-run default). **Not applied by the agent.** |
| Public pages | Light, restrained marketing design; no fabricated screenshots/metrics. Legal pages use owner-input placeholders via `lib/site-config.ts`. |

## Workstream checklist
Legend: [x] done · [~] in progress · [ ] pending · [B] blocked/owner action

### WS1 Public website
- [ ] Rewrite landing (positioning, capabilities, workflow, use cases, CTAs, footer)
- [ ] Remove fabricated claims / AI-generated hero screenshot / old OG image
- [ ] Privacy, Terms, Contact pages with owner placeholders
- [ ] Invite-only signup page, login updates (forgot password, request access, `next`)
- [ ] Public route allowlist update (middleware)

### WS2 Request access
- [ ] `AccessRequest` model + validation + abuse protection (honeypot, rate limit, duplicate suppression)
- [ ] `/request-access` page + `POST /api/access-requests`
- [ ] Platform-admin console + review/approve APIs

### WS3 Demo
- [ ] `Company.isDemo`, demo guards on destructive/admin endpoints, demo banner
- [ ] Deterministic date-relative dataset + company-scoped transactional reset
- [ ] Reset endpoints (manual secret + cron) without `exec`
- [ ] Remove hardcoded credentials from QA script; QA uses separate account
- [ ] Demo setup script (dedicated demo company); environment docs

### WS4 Invite-only auth
- [ ] Remove auto-provisioning; workspace-unavailable page
- [ ] Invitation service + accept flow + team management (Settings → Team)
- [ ] Role enforcement on company settings / invitations / member removal
- [ ] Password recovery (forgot + reset)

### WS5 Subscription readiness
- [ ] Company subscription fields + access gate + docs

### Quality
- [ ] New tests (access requests, invitations, roles, workspace resolution, demo reset, rate limit, public routes)
- [ ] Full test suite, prisma validate/generate, eslint (touched files), build
- [ ] Owner actions documented

## Files changed
_(updated per milestone)_

## Database migrations
_(updated per milestone)_

## Environment variables introduced
_(updated per milestone)_

## External / owner dependencies
See `OWNER-ACTIONS.md` (created during the sprint).

## Test commands
```powershell
# Unit/service tests (needs network the first time for npx tsx)
$t = Get-ChildItem -Path lib -Recurse -Filter *.test.ts | % FullName; npx tsx --test $t
npx prisma validate
npm run build          # runs scripts/prisma-generate.mjs then next build
npx eslint <touched files>
```

## Known issues
_(updated per milestone)_

## Next steps
Start WS1.

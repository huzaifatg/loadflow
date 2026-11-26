# Sprint 20 — Agent Handoff

**Current agent:** Gemini (Antigravity)
**Branch:** `feature/sprint-20-commercial-foundation` (base `main` @ `529fdc4`)
**Status:** Implementation, unit/service tests, Prisma validation, TypeScript, ESLint, and production build are complete and passing. Ready for owner review and external configuration (`OWNER-ACTIONS.md`).

## Accomplished & Verified
- Implemented all 5 Sprint 20 workstreams across logical checkpoint commits (`fb65dfb`, `bbbadda`, `f495ec7`, `9f4b301`, `9a7c916`, `693a914`, plus final test/doc checkpoint).
- Verified `npx tsx --test` across all 21 test files (`402/402` tests passed across `157` suites).
- Verified `npx prisma validate`, `npm run prisma:generate`, `npx tsx scripts/migrate-sprint20.ts` (dry-run: 17 clean statements), and `npm run build` (`0` TypeScript errors, `60/60` routes).
- Confirmed `main` remains untouched at `529fdc4` and Sprint 20 has not been merged or pushed.

## Blocked / Remaining Owner Actions
See `docs/sprints/sprint-20/OWNER-ACTIONS.md`:
1. Apply `prisma/sql/sprint20_commercial_foundation.sql` (`npx tsx scripts/migrate-sprint20.ts --apply`).
2. Rotate previously exposed demo credentials, run `scripts/setup-demo-company.ts` & `scripts/seed-demo-data.ts`, and provision dedicated Supabase projects for Dev/QA/Demo.
3. Configure host env vars (`PLATFORM_ADMIN_EMAILS`, `SUPABASE_SERVICE_ROLE_KEY`, `DEMO_COMPANY_ID`, `DEMO_RESET_SECRET` / `DEMO_CRON_SECRET`, `ALLOW_DEMO_RESET`, legal `NEXT_PUBLIC_*` placeholders).
4. Disable public Supabase signups, enable demo password-change protection, and configure password recovery redirect URLs + SMTP in Supabase Auth Dashboard.
5. Configure external cron scheduler for nightly `POST /api/demo/reset`.

## Rules for any continuing agent
- Never merge to `main`, force-push, or run destructive database commands without explicit authorization.

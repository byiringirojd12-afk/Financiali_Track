# FINTRACK Test Report

> Historical report. Its earlier claims that production schema and credentials were unavailable are superseded by [FINTRACK_SMOKE_TEST_REPORT.md](./FINTRACK_SMOKE_TEST_REPORT.md). Use that report for current verification status.

## Executed commands

- `npm install` — **VERIFIED** — dependencies installed; no missing-package failure.
- `npm test` — **VERIFIED** — 2 test files passed, 6 tests passed.
- `npm run lint` — **VERIFIED** — command completed; one React effect warning remains.
- `npm run build` — **VERIFIED** — TypeScript and Vite production build passed; PWA assets generated.
- Supabase environment check — **VERIFIED** — no VITE or Supabase environment variables were detected.

## Financial tests

VERIFIED:

- Starting source balance FRw 0.
- Income FRw 100,000 increases source to FRw 100,000.
- Expense FRw 20,000 decreases source to FRw 80,000.
- Transfer FRw 10,000 decreases source to FRw 70,000 and increases destination to FRw 10,000.
- Combined balance remains FRw 80,000.
- Edit/delete reversal restores balances exactly.
- Savings, transfer, and invalid unsafe amount behavior are covered.

These tests use only in-memory values and do not insert records into any database.

## Build configuration

VERIFIED:

- RWF integer parsing and formatting tests pass.
- PWA manifest and service worker are generated.
- Application compiles without TypeScript errors.

## Not executed

- Live registration and login.
- Live password recovery.
- Live account and transaction CRUD.
- Live RLS cross-user isolation.
- Live PostgreSQL trigger updates.
- Live migration execution.
- Live scheduled notification generation.
- Push notification delivery.

These require a configured Supabase project and credentials.

## Live Supabase acceptance status

- Supabase connection status: **VERIFIED** — the public project URL and publishable key initialize successfully, and the Supabase REST and Auth settings endpoints are reachable.
- Supabase schema status: **FAILED** — unauthenticated account-table probe returned `PGRST205`, indicating `public.accounts` is missing or migrations are not applied.
- Migration execution: **CONFIGURATION REQUIRED** — live DDL requires a database password/direct PostgreSQL connection or an authenticated Supabase CLI session. The publishable key cannot apply migrations.
- Supabase CLI authentication: **CONFIGURATION REQUIRED** — `npx supabase whoami` and project listing both report that no access token is configured.
- Migration retry: **FAILED** on the user's first production attempt at `end loop` in `generate_bill_notifications()`. The loop was replaced locally with a set-based `INSERT ... SELECT`; the corrected migration has not yet been applied or tested against PostgreSQL.
- Cron migration retry: **FAILED** in the user's next reported attempt with SQLSTATE `XX000` because `cron.unschedule('fintrack-daily-notifications')` did not find a job belonging to the executing role. The local migration no longer calls `unschedule`; the corrected ownership-aware block has not been applied to production.

## Cron scheduling correction

- **IMPLEMENTED, not production-verified:** checks `cron.job` for this database and named job before scheduling.
- Leaves an already-correct active job owned by the migration role untouched.
- Raises an explicit conflict for any job owned by another role or assigned to another database instead of altering or duplicating it.
- Uses the named `cron.schedule` overload when no job exists (its named-job upsert is scoped to the scheduling role); repairs a mismatched/inactive job with `cron.alter_job` only after verifying its job ID, database, and owner.
- Rejects non-UTC/GMT `cron.timezone` settings to preserve 03:15 UTC (05:15 Africa/Kigali).
- Requires a role with `SUPERUSER` or `BYPASSRLS` visibility on `cron.job`; otherwise it stops with an explicit error rather than risking a hidden cross-role duplicate.
- Revokes public/anonymous execution of security-definer trigger and notification routines; grants notification generation to `service_role`.
- Restricts `mark_bill_paid` execution to authenticated users; its function still verifies `auth.uid()` ownership.
- PostgreSQL syntax/catalog behavior: **NOT VERIFIED against a local or production PostgreSQL instance**. No `psql` or Docker executable is available in this environment.

## Checks after cron migration change

- `npm test` — **VERIFIED** — 2 test files passed, 6 tests passed.
- `npm run lint` — **VERIFIED** — command passed with one existing React effect warning.
- `npm run build` — **VERIFIED** — production/PWA build passed; Vite reports a bundle-size advisory.
- Static migration checks — **VERIFIED** — dollar-quote delimiters are balanced, the blind `cron.unschedule` call is absent, named scheduling and the UTC timezone guard are present.
- Live migration application — **CONFIGURATION REQUIRED** — not attempted; no authenticated CLI/database session is available here.
- Registration, login, logout, password recovery, and session persistence: **NOT IMPLEMENTED** — credentials and a live project are required.
- Database operation testing: **NOT IMPLEMENTED** — no dedicated test project or test accounts were created.
- RLS security testing: **NOT IMPLEMENTED** — no live database session was available.
- Financial database calculations: **NOT IMPLEMENTED** — only isolated in-memory test values passed.
- Scheduled notification generation: **NOT IMPLEMENTED** — live `pg_cron` and Supabase infrastructure were not available.
- Push delivery: **NOT IMPLEMENTED** — no delivery mechanism was configured or tested.
- Test data: no test transactions or financial records were inserted.

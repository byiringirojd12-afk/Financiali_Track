# FINTRACK Audit Report

> Historical pre-production report. Its configuration and schema statuses were superseded by the production verification in [FINTRACK_PRODUCTION_AUDIT.md](./FINTRACK_PRODUCTION_AUDIT.md). Use that report for current findings.

## Audit scope

Inspected the existing React/TypeScript source, PWA configuration, package manifest, Supabase migration, notification function, environment template, and deployment documentation. Reproduction was performed locally with `npm test`, `npm run lint`, and `npm run build`.

## Existing working features

- Responsive React application shell with desktop/mobile navigation.
- Supabase client initialization and setup screen.
- Authentication UI for sign-in and registration.
- Account, transaction, budget, savings, bill, settings, and notification screens.
- Integer RWF parsing and formatting helpers.
- PWA manifest and service worker generation.
- Supabase RLS policy definitions and database trigger definitions.
- Notification preference and notification inbox UI.

## Incomplete features

- Password reset is missing.
- Account edit and delete are missing.
- Transaction edit and delete are missing.
- Transaction filtering and searching are missing.
- Budget edit/delete and limit warnings are incomplete.
- Savings withdrawals are not implemented.
- Savings goal edit/delete is missing.
- Bill edit/delete and mark-paid workflow are missing.
- Notifications are read-only in the app; push delivery is not implemented or verified.
- Loading and per-request error states are inconsistent.
- Protected routes are implicit because the app only renders authenticated UI after a Supabase session check.

## Identified bugs

- The original migration contains invalid PL/pgSQL syntax in `handle_new_user` and transaction triggers.
- The original migration has multiple `end;` statements where `end if;` is required.
- Transaction updates are handled by reversing old values and applying new values, but the implementation must be validated against live PostgreSQL.
- Account opening balances are mutable in UI because no edit workflow exists.
- Budget spending currently includes all matching historical expenses, not only the active monthly period.
- Dashboard totals are limited to the first 500 transactions and therefore may not represent all database records.
- Dashboard net worth includes every account currently returned, including no distinction for credit accounts.
- Data-loading failures are silently converted to empty arrays.
- Bill next-due dates are handled in the UI but `last_paid_at` is not updated and paid bills are not advanced.
- Sign-up confirmation and password-reset URLs are not configured.
- Supabase credentials are not present, so live database operations cannot be tested.

## Security problems

- No live RLS verification is possible without credentials.
- Service-role key handling must remain server-only; the Edge Function is server-side.
- Frontend data operations rely on RLS and include ownership fields; database triggers verify ownership for core transaction references.
- The current migration grants authenticated DML to every public table. RLS remains the authorization boundary.
- No live test proves cross-user isolation.

## Database problems

- The migration may fail atomically because of invalid syntax.
- Scheduled notification generation is documented but not live-verified.
- `pg_cron` availability and scheduling permissions are not verified.
- Trigger functions use `security definer` and should be reviewed/kept narrow.
- Savings contribution currently debits only `account_id`; the goal account field is not used as a transfer source.
- `goal_contributions` is not populated by transaction trigger.
- Bills have no explicit paid/unpaid status history.
- Account delete can fail when referenced by transactions due to foreign keys unless archival is used.

## Required external configuration

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- Supabase Auth redirect URL for password recovery
- Supabase migration application
- Optional production scheduler credentials for notification generation
- HTTPS deployment for PWA installation

## Status summary

- Local build: currently passing.
- Automated money helpers: passing.
- Live Supabase: **CONFIGURATION REQUIRED**.
- Migration execution: **NOT VERIFIED**.
- Cross-user isolation: **NOT VERIFIED**.
- Push notification delivery: **NOT IMPLEMENTED**.

## Repairs completed

- Corrected invalid PL/pgSQL syntax in the core migration.
- Added a hardening migration for paid bills and savings withdrawals.
- Added password reset requests.
- Added account edit and archive actions.
- Added transaction edit, delete, search, and type filtering.
- Added bill mark-paid and delete actions.
- Added current-month budget calculations, remaining amounts, and limit warnings.
- Added load-failure reporting and removed the 500-row dashboard transaction limit.
- Added exact integer financial scenario and edit/delete reversal tests.

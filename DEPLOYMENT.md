# FINTRACK deployment and final staging status

## Current acceptance status

- Staging: `FINTRACK-staging`, reference `efxwxswmxiyzzjtocoer`, active/healthy.
- Production: `jfslgnxjqtimcaqwoajo`; read-only catalog checks and anonymous REST GET probes were run, with no writes, migrations, cron modifications, or synthetic data.
- Staging migrations `20261223194157`, `20261223195702`, `20261223211248`, and `20261223222513` are applied. The latest revokes anonymous public-schema privileges; it has not been applied to production.
- **PASS:** Prior staging financial API/UI workflows, two-user RLS isolation, and ownership constraints.
- **PASS:** Final local dependency audit, 18 tests, lint, and production build.
- **PENDING:** Real Auth email delivery/link completion.
- **FAIL:** Production ACLs still grant anon broad table privileges, including TRUNCATE, and broad postgres-owned default ACLs. No production remediation was applied.
- **NOT TESTED:** Scheduled cron execution (next run is 2026-12-24 03:15 UTC / 05:15 Kigali), two-user logout/revocation, physical Android installation, and offline financial synchronization.

## Staging Auth email provider

**PASS (public settings only):** The staging Auth settings show signup enabled (`disable_signup=false`) and email auto-confirm disabled (`mailer_autoconfirm=false`).

**BLOCKED:** SMTP fields are not returned by the public settings endpoint or supported project CLI commands. The staging Dashboard Auth page failed to load (`ERR_CONNECTION_RESET`), so the current SMTP provider configuration could not be inspected.

**NOT TESTED:** No owner-controlled inbox or deliverable test address was available. Previous requests to reserved `.invalid` recipients cannot establish email delivery or the provider's configuration.

To enable an end-to-end staging test, configure privately in the staging Supabase Dashboard:

1. Authentication email settings: enable custom SMTP and enter the chosen provider's SMTP host and port (commonly 587/STARTTLS or 465/TLS).
2. Enter that provider's SMTP username and SMTP password/API credential.
3. Set the sender name and sender address on a provider-verified sending domain.
4. Add provider-required SPF and DKIM DNS records; follow the provider's DMARC recommendations.
5. Keep signup enabled and email auto-confirm disabled.
6. Set the staging Site URL and allowlist exact staging and local redirect URLs, including `http://127.0.0.1:5173/**` for local tests and the staging HTTPS origin.
7. Keep confirmation and recovery templates directed to staging URLs. Test only with a controlled, deliverable staging inbox; `.invalid` addresses cannot receive mail.

Do not configure production email settings for this task. Keep SMTP credentials in the staging Dashboard; never put them in `VITE_*`, source code, logs, or chat. After configuration, verify actual inbox receipt, complete both links, then verify login with the confirmed/new password. Email remains **PENDING**; the actual delivery and link checks are **NOT TESTED**.

## Staging migrations

Verify the project reference before every database operation. The staging migration ledger currently contains all four local versions, including the anonymous-privilege fix.

```powershell
npx supabase projects list
npx supabase migration list --remote=efxwxswmxiyzzjtocoer
```

Only when deliberately applying pending migrations to staging:

```powershell
npx supabase db push --remote=efxwxswmxiyzzjtocoer --skip-vault
```

Review the target and pending versions at the prompt. Never substitute the production project reference. The owner-scoped migration aborts on missing or cross-owner parents and adds constraints without deleting or rewriting financial rows.

Run the frontend against staging with the ignored `.env.staging.local` containing only the staging URL and public anon/publishable key:

```powershell
npm run dev -- --mode staging
```

Never put a service-role key in the browser or frontend environment.

## Anonymous access and grants

The earlier `ANON_ACCOUNT_ROWS=1` result was a test-harness counting error: PowerShell wrapped the empty JSON array `[]` and counted the wrapper as one. Before the privilege fix, the exact anonymous request `GET https://efxwxswmxiyzzjtocoer.supabase.co/rest/v1/accounts?select=id&limit=1` returned HTTP 200 with 0 rows. The legacy anon JWT was used only in the `apikey` header; no Authorization header or credentials were printed. All ten public financial tables had 0 rows before and after the ACL-only migration.

However, staging catalog ACLs showed anon had SELECT, INSERT, UPDATE, DELETE, TRUNCATE, MAINTAIN, REFERENCES, and TRIGGER privileges on all ten tables. RLS predicates limited row operations, but did not protect TRUNCATE. No destructive operation was run. Migration `20261223222513_revoke_anon_public_privileges.sql` removed anon privileges from existing public tables, sequences, and functions, and removed postgres-owner defaults for new public tables, sequences, and functions. RLS was not disabled or weakened; authenticated grants remain.

Run the read-only/denial regression against staging:

```powershell
npm run test:staging-anon-rls
```

The test uses only `.env.staging.local` and refuses a non-anon JWT. It first validates the public key through Auth settings (HTTP 200), then checks GET, PATCH, and DELETE against all ten public tables, plus one notification insert using a nonexistent user UUID; it prints only endpoint, HTTP status, and row count. Post-fix all 31 PostgREST probes returned HTTP 401. Catalog checks show anon table DML/TRUNCATE false, sequence privileges 0, function execution 0, and RLS still enabled on all ten tables.

**BLOCKED (future objects):** Platform-owned `supabase_admin` default ACLs still include anon privileges and cannot be changed by the project `postgres` role. All current FINTRACK public tables are owned by `postgres`, whose anon defaults are now revoked. Audit ownership and ACLs before adding any future table created by another role.

**FAIL (production audit, read-only):** Production anon ACLs still include DML and TRUNCATE on all ten tables, and postgres default ACLs still grant anon broad access to future public objects. Anonymous REST GET probes returned no rows under RLS, but this does not remove the excessive grants. No production writes or migrations were attempted. See the production audit section below; any remediation requires separate explicit approval.

## Scheduled notifications

The staging job `fintrack-daily-notifications` is active with schedule `15 3 * * *` (03:15 UTC / 05:15 Kigali), command `select public.generate_bill_notifications();`, and `cron.timezone=GMT`. `cron.log_run` and `cron.launch_active_jobs` are enabled.

**NOT TESTED:** Staging `cron.job_run_details` had no execution rows at 2026-12-23 20:32 UTC. At the 2026-12-23 20:41 UTC audit time, the next scheduled run on 2026-12-24 03:15 UTC / 05:15 Kigali was still in the future. The current staging notification table had no bill-reminder rows and no owner mismatches. Earlier manual staging function generation passed owner checks, but did not prove cron delivery.

After the next expected staging run on **2026-12-24 03:15 UTC / 05:15 Kigali**, inspect:

```sql
select jobid, status, start_time, end_time, return_message
from cron.job_run_details
where jobid = 1
order by start_time desc
limit 10;
```

Do not manually invoke notification generation or alter cron in production. A successful manual staging function call is not proof of scheduled execution. Check the returned job status/message and verify generated notification `user_id` matches the associated bill's owner.

## Logout and session behavior

**PASS (code/tests):** The app now attempts global sign-out, falls back to local sign-out when remote revocation errors, and reports when server-side revocation could not be confirmed. Three focused tests cover success, local fallback, and fallback failure.

**NOT TESTED:** A two-user staging UI logout/reload test and stale-token replay were not possible without active staging login credentials. The current no-session `/accounts` route and refresh display the authentication screen; anonymous REST reads returned no rows. Supabase Auth documents that refresh-token revocation does not immediately invalidate an already-issued access JWT, which remains valid until expiry.

For acceptance, use two controlled staging logins. Verify successful logout response, local session removal, refresh staying at the sign-in screen, refresh-token rejection, and no cross-user data exposure. Treat any requirement for immediate access-JWT invalidation as a separate security decision; do not claim that ordinary sign-out provides it.

## Production database permission audit

Read-only production catalog and REST checks were performed on **2026-12-23 20:41 UTC** against verified project `jfslgnxjqtimcaqwoajo`; staging comparisons targeted `efxwxswmxiyzzjtocoer`. No production writes, migrations, or cron changes were made.

**FAIL — production ACL drift:** RLS is enabled on all ten public financial tables, with policies requiring `auth.uid()` to match the row owner. The production anon role also has SELECT, INSERT, UPDATE, DELETE, and TRUNCATE privileges on all ten tables, plus MAINTAIN, REFERENCES, and TRIGGER. Anonymous GET probes using the production publishable key in `apikey` only returned HTTP 200 and empty arrays for all ten tables; no record values were logged. RLS denies row access for an anonymous UID, but does not protect TRUNCATE, and no destructive or write probe was attempted.

Anon has public-schema USAGE but not CREATE. No current public sequences exist and no current public functions are executable by anon. Production postgres default ACLs grant anon broad access to future public tables, sequences, and functions. Staging revoked the postgres-owned defaults and current table privileges; platform-owned `supabase_admin` defaults remain outside project-role control.

Do not treat this audit as a production permission **PASS**. The production grants remain unremediated. Review a least-privilege migration and obtain separate explicit authorization before changing production.

## PWA, offline, and hosting

**PASS:** The final production build contains a standalone manifest, `/` start URL, 192/512 SVG icons, generated service worker, and Workbox precache. A fresh isolated production-preview page had one active service-worker registration and was controlled by it.

**PASS (prior staging evidence):** The app shell loaded offline in the earlier staging browser test.

The current build's Workbox precache includes the app shell and static assets, not a financial API cache. The repository has no identified offline write queue or sync indicator.

**NOT TESTED:** Offline reload on the final production preview did not return a result in browser automation; the isolated page was restored online. Offline financial-write queuing/synchronization, actual installation, and Android device/emulator behavior have not been verified. App-shell caching is not proof of financial data synchronization; do not present offline writes as synced.

For hosting, publish `dist/` over HTTPS with SPA fallback to `/index.html`. Physical device installation is a separate acceptance step:

- Windows: use Install app in supported Chrome/Edge.
- Android: use Install app/Add to home screen in Chrome on a physical device or approved emulator.

## Local validation

Latest results: `npm install` **PASS**, `npm audit` **PASS** with zero vulnerabilities, `npm test` **PASS** (18 tests in 5 files), `npm run lint` **PASS**, and `npm run build` **PASS**. The production build retains a 524.43 kB chunk-size advisory.

## Production release

**NO-GO.** Email remains **PENDING**, production ACL drift needs a separately approved remediation, the scheduled staging cron run is still pending, live two-user logout/revocation is unverified, and Android installation was not tested. Do not apply migrations, write test data, modify cron, or change Auth email configuration in production without separate explicit approval.

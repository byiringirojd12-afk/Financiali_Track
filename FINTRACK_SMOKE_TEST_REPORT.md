# FINTRACK Final Staging Smoke Test Report

## Result

**FAIL - do not release to production.** Staging anonymous ACLs were hardened and verified. A read-only production audit found broad anonymous table privileges still present; production was not modified. Email is **PENDING**. Scheduled cron execution, live two-user logout/revocation, and Android acceptance remain unverified.

## Environment and protection

- Staging target verified: `FINTRACK-staging` (`efxwxswmxiyzzjtocoer`), active/healthy.
- Production (`jfslgnxjqtimcaqwoajo`) received read-only catalog checks and anonymous REST GET probes only; no production writes, migrations, cron changes, or test data.
- Production audit time: 2026-12-23 20:41 UTC (22:41 Kigali). No private row values or credentials were printed.
- Four staging migrations are recorded remotely: `20261223194157`, `20261223195702`, `20261223211248`, `20261223222513`.
- All synthetic users and financial test rows were cleaned up successfully.
- Staging Auth public settings show signup enabled and email auto-confirm disabled. SMTP settings are not exposed by that endpoint or the available CLI.
- The staging Dashboard Auth page could not be reached (`ERR_CONNECTION_RESET`); no SMTP values were inspected or changed.

## Smoke-test matrix

| Check | Status | Result |
|---|---|---|
| Composite ownership constraints | **PASS** | Four composite unique constraints and 11 composite FKs exist, are validated, and rejected cross-owner references. |
| RLS | **PASS** | Enabled on all ten user-owned tables; authenticated two-user API tests denied cross-user access and mutations. |
| Anonymous read discrepancy | **PASS (no record exposed)** | Before hardening, `GET https://efxwxswmxiyzzjtocoer.supabase.co/rest/v1/accounts?select=id&limit=1` with legacy anon JWT in `apikey` only returned HTTP 200 and JSON `[]` (0 rows). The earlier count of 1 was PowerShell empty-array wrapper counting. All ten tables returned 0 rows. |
| Anonymous grants before hardening | **FAIL (fixed in staging)** | Catalog ACLs gave anon SELECT/INSERT/UPDATE/DELETE/TRUNCATE/MAINTAIN/REFERENCES/TRIGGER on every public financial table. RLS filtered row operations, but does not stop TRUNCATE. No destructive operation was executed; all ten staging tables had 0 rows. |
| Staging privilege fix | **PASS** | Migration `20261223222513_revoke_anon_public_privileges.sql` applied to staging only. RLS remains enabled and authenticated privileges remain granted. |
| Anonymous regression after fix | **PASS** | Public-key preflight returned HTTP 200; GET, PATCH, and DELETE on each of ten public tables plus the anon notification INSERT probe returned 401. Post-migration catalog shows no anon table DML/TRUNCATE, sequence privileges, or function execution. |
| Production anonymous REST reads | **PASS (no rows exposed)** | With production publishable key in `apikey` only and no `Authorization` header, all ten public financial-table GET probes returned HTTP 200 and `[]`; response data was not logged. |
| Production RLS policies | **PASS (owner predicates present)** | All ten tables have RLS enabled and policies compare `user_id` (or profile `id`) to `auth.uid()`. |
| Production anonymous table ACLs | **FAIL (unresolved)** | Catalog checks show anon SELECT/INSERT/UPDATE/DELETE/TRUNCATE on all ten tables, plus MAINTAIN/REFERENCES/TRIGGER. RLS does not protect TRUNCATE. No production write or destructive probe was attempted. |
| Production sequences/functions/schema | **PASS / NOT PRESENT** | No current public sequences and no current public functions executable by anon; anon has schema USAGE but not CREATE. |
| Production default ACLs | **FAIL (unresolved)** | `postgres` defaults grant anon privileges on future public tables, sequences, and functions; platform `supabase_admin` defaults also include anon. |
| Staging vs production privilege comparison | **FAIL (drift)** | Staging revoked anon privileges from current tables and postgres-owned defaults; production still has broad grants/defaults. No production remediation was applied. |
| Anonymous access | **PASS (staging)** | Staging `/accounts` and refresh display the authentication screen; after the ACL fix, anonymous REST requests return HTTP 401. Production anonymous GET behavior is reported separately above. |
| Registration confirmation email/link | **NOT TESTED** | Reserved `.invalid` test addresses cannot receive mail; no real inbox receipt or link completion was verified. |
| Login | **PASS (admin-confirmed test users)** | Two disposable users authenticated through the UI. This does not verify post-email-confirmation login. |
| Recovery email/link | **NOT TESTED** | No real email receipt or recovery link was verified. |
| Recovery token/password update | **PASS (API token flow)** | Generated staging recovery token verified; new password login passed and old password failed. |
| Two-user staging logout | **NOT TESTED** | No active staging users or login credentials were available in the shared browser. The prior global logout request was canceled, so remote revocation was not proven. |
| Logout fallback behavior | **PASS (unit-tested)** | App now attempts global sign-out, falls back to local sign-out when the remote call fails, and reports when server-side revocation is unconfirmed. Three tests cover success/fallback/fallback failure. |
| Post-logout access-token replay | **NOT TESTED** | No live staging access token was available to replay. Supabase Auth documents access JWTs remain valid until their expiry even after refresh-token revocation. |
| Accounts | **PASS** | Create/edit/archive/restore UI; direct API balances verified. |
| Transactions | **PASS** | UI income create/edit, savings contribution/withdrawal create/edit, invalid amount validation; API income/expense/transfers/edit/delete and trigger reversals passed. |
| Budgets | **PASS** | UI create/edit/delete and monthly progress; independent category/month expense totals passed. |
| Goals | **PASS** | UI create/edit/contribution/withdrawal and progress; API withdrawal edit/delete reversal passed. |
| Bills | **PASS** | UI create/edit/mark paid/delete; due date advanced and payment timestamps recorded. |
| Notifications | **PASS** | Staging generation, panel refresh-on-open, read-all, and two-user ownership verified. |
| Settings | **PASS** | Display name and reminder preference saved and persisted after refresh. |
| Dashboard | **PASS** | User A account/savings/net-worth/income/expense values matched independent calculations; transfer and savings logic preserved net worth. |
| User B isolation in UI | **PASS** | User B saw no User A accounts, transactions, or notifications. |
| Desktop 1365px/mobile 390px | **PASS** | No horizontal overflow; navigation, modal, and form interactions exercised. |
| Production PWA prerequisites | **PASS** | Build generated standalone manifest, `/` start URL, 192/512 SVG icons, and Workbox service worker. Fresh isolated production-preview page had one active registration and was controlled by it. |
| Offline app shell | **NOT TESTED (current production preview)** | Earlier staging offline-shell test passed. Current production-preview offline-reload automation did not return a result; the isolated page was restored online. Do not count this as a production-build offline pass. |
| Offline financial write/synchronization | **NOT TESTED (unsupported)** | No offline write queue, API runtime caching, or synchronization implementation was found. No claim of offline financial data synchronization is made. |
| Android install/device | **NOT TESTED** | No physical Android device or emulator was used. |
| Daily cron execution | **NOT TESTED (scheduled run still in future)** | Read-only staging query returned no run rows or return message at 2026-12-23 20:32 UTC. At the 2026-12-23 20:41 UTC audit time, the next run (2026-12-24 03:15 UTC / 05:15 Kigali) had not occurred. |
| Current reminder ownership | **PASS (no current rows)** | Staging query found 0 bill reminder rows and 0 owner mismatches. Earlier manual staging generation passed ownership checks; that does not verify scheduled execution. |

## Staging Auth email findings

| Check | Status | Result |
|---|---|---|
| Auth configuration | **PASS (public settings only)** | `/auth/v1/settings` reports `disable_signup=false` and `mailer_autoconfirm=false`. |
| SMTP provider inspection | **BLOCKED** | Public settings and supported CLI project commands do not expose SMTP fields; the staging Dashboard page failed to load. Owner Dashboard access is required. |
| Confirmation/recovery email receipt and completion | **NOT TESTED** | No real owner-controlled inbox or deliverable test address was available. Previous `.invalid` recipient errors do not establish SMTP configuration. |

Configure a staging-only SMTP host/port, provider username/credential, verified sender address/domain, and staging callback allowlist privately in the Supabase Dashboard. Use a controlled deliverable test inbox. Do not put SMTP credentials in frontend environment variables or share them in chat.

## Cron

**PASS:** The staging job is active with schedule `15 3 * * *` and the expected notification-generator command. `cron.timezone=GMT`, run logging, and active-job launch are enabled. **NOT TESTED:** The scheduled job has no history row yet. At audit time (2026-12-23 20:41 UTC), the next run at **2026-12-24 03:15 UTC / 05:15 Kigali** was still in the future. Inspect `cron.job_run_details` after it runs and verify its status, return message, notification ownership, and duplicate prevention. No production function invocation or cron modification occurred.

## Production permissions audit

Read-only queries explicitly targeted production reference `jfslgnxjqtimcaqwoajo` and staging reference `efxwxswmxiyzzjtocoer`; no production write was attempted.

**FAIL — production ACL drift:** RLS is enabled on all ten public financial tables, and owner policies require `auth.uid()`. The production anon role nevertheless has SELECT, INSERT, UPDATE, DELETE, and TRUNCATE privileges on all ten tables, plus MAINTAIN, REFERENCES, and TRIGGER. An anon REST GET probe returned HTTP 200 with an empty array for each table, so no rows were exposed through those requests. RLS filters row operations, but does not protect TRUNCATE; no destructive test was attempted.

No current public sequences exist, and no current public functions are executable by anon. Anon has public-schema USAGE but not CREATE. Production `postgres` default ACLs still grant anon broad privileges for future public tables, sequences, and functions. Staging has revoked current table privileges and postgres-owned defaults; the platform-owned `supabase_admin` defaults remain there as well.

**No production migration or configuration change was made.** A least-privilege production remediation requires separate explicit approval.

## Local regression checks

| Command | Status | Result |
|---|---|---|
| `npm install` | **PASS** | Up to date; zero vulnerabilities. |
| `npm audit` | **PASS** | Zero vulnerabilities. |
| `npm test` | **PASS** | 18 tests passed in 5 files. |
| `npm run test:staging-anon-rls` | **PASS** | Ten reads, ten updates, ten deletes, and one denied anonymous insert probe passed against staging; no record data or credentials printed. |
| `npm run lint` | **PASS** | No warnings. |
| `npm run build` | **PASS** | Build succeeded; 524.43 kB chunk-size advisory remains. |

## Release recommendation

**NO-GO.** Email remains **PENDING**, production ACL drift is unresolved, the next scheduled cron execution has not occurred yet, live logout/revocation is unverified, and Android installation was not tested. Obtain explicit approval before any production ACL remediation. The app-shell cache does not provide offline financial synchronization.

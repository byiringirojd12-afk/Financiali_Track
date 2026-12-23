# FINTRACK Production Audit and Final Staging Acceptance

## Release recommendation

**FAIL - do not release to production.** Staging anonymous ACLs are hardened, but the read-only production audit found the same broad anonymous table privileges before the staging fix. No production remediation was applied. Email is **PENDING**; scheduled cron execution, live logout/revocation, and Android installation are also not yet verified.

Production received no writes, migrations, cron changes, or synthetic data. Read-only catalog checks and anonymous REST GET probes were performed on 2026-12-23 20:41 UTC (22:41 Kigali).

## Target and evidence

- Staging: `FINTRACK-staging`, project reference `efxwxswmxiyzzjtocoer`.
- Production: `jfslgnxjqtimcaqwoajo`.
- The staging migration ledger now includes `20261223222513_revoke_anon_public_privileges.sql`; it has not been applied to production.
- The CLI project list verified production `jfslgnxjqtimcaqwoajo` and staging `efxwxswmxiyzzjtocoer`; staging was linked. Every read-only database query explicitly named its project reference. The CLI's `environment: production` label on staging output refers to that project's primary DB branch, not the production project.
- Staging users and records were synthetic and disposable. The two-user UI test cleanup passed.
- No SMTP password, service-role key, access token, or real user financial data is included here.

## Phase 1 - Auth email configuration

| Requirement | Status | Evidence |
|---|---|---|
| Public Auth settings | **PASS** | Staging `/auth/v1/settings` returned `disable_signup=false` and `mailer_autoconfirm=false`. |
| Inspect custom SMTP fields | **BLOCKED** | The public Auth settings response and supported CLI project commands do not expose SMTP fields. The staging Dashboard page failed to load (`ERR_CONNECTION_RESET`); owner Dashboard access is required. |
| Identify signup/recovery failure | **NOT TESTED** | Attempts using reserved `.invalid` recipients returned Auth email-delivery/confirmation errors. Such addresses cannot receive mail, so this does not establish whether SMTP is absent, misconfigured, or rejecting the recipient. |
| Real confirmation email receipt/link | **NOT TESTED** | No deliverable staging inbox was configured or inspected. |
| Login after email confirmation | **NOT TESTED** | UI logins used disposable users created and confirmed administratively; they do not prove the email-confirmation path. |
| Real recovery email/link | **NOT TESTED** | No recovery email receipt or emailed-link completion was verified. |
| Recovery token/password completion | **PASS (API token flow)** | A staging recovery token generated administratively was verified, password changed, new-password login succeeded, and old-password login was rejected. This does not verify email delivery or the email link. |

### Staging-only email configuration still needed

In the **staging** Supabase Dashboard, under Authentication email/SMTP settings:

1. Enable custom SMTP and use the SMTP host and port specified by the chosen provider (commonly 587 with STARTTLS or 465 with TLS).
2. Set the SMTP username and provider-issued SMTP password/API credential.
3. Set a sender name and sender address on a domain verified with that provider.
4. Publish the provider-required SPF and DKIM DNS records; follow its DMARC guidance.
5. Keep signup enabled and email auto-confirm disabled to test confirmation.
6. Set the staging Site URL and allowlist exact staging and local callback URLs, including `http://127.0.0.1:5173/**` for local tests and the staging HTTPS origin. Do not add production redirects for this test.
7. Keep the staging confirmation and recovery templates pointed at those staging redirects. Use a controlled test inbox on a deliverable address; `.invalid` addresses are intentionally non-deliverable.
8. Enter provider credentials privately in the staging Dashboard only. Never put them in `VITE_*` variables, source, logs, or this report.

No email settings were changed. Actual SMTP field values and successful delivery must be verified by the project owner in the staging Dashboard and test inbox.

## Phase 2 - Daily cron

| Requirement | Status | Evidence |
|---|---|---|
| Schedule and active state | **PASS** | Read-only query explicitly targeted staging `efxwxswmxiyzzjtocoer`; job `fintrack-daily-notifications` is active, owned by `postgres`, scheduled `15 3 * * *`, and runs `select public.generate_bill_notifications();`. |
| Timezone and logging | **PASS** | Staging reports `cron.timezone=GMT`, `cron.log_run=on`, and `cron.launch_active_jobs=on`. |
| Function behavior | **PASS (staging manual function test)** | The function was invoked through the staging test process with due synthetic bills; notifications were generated and retrieved by the correct owners. |
| Scheduled execution/history/return message | **NOT TESTED** | Staging `cron.job_run_details` returned no rows for job 1 at 2026-12-23 20:32 UTC. No scheduled return message exists yet. No production cron was changed or invoked. |
| Existing bill-notification ownership | **PASS (no current rows)** | Read-only staging check found 0 bill reminders and 0 owner mismatches. This does not verify a scheduled generation. The earlier manual staging function test generated owner-scoped notifications; those disposable records were cleaned up. |

The next expected staging run is **2026-12-24 03:15 UTC / 05:15 Africa/Kigali**. Inspect `cron.job_run_details` and the run result after that time. A manual function invocation is not evidence that cron dispatched successfully.

## Anonymous access and privilege findings

| Check | Status | Evidence |
|---|---|---|
| Historical anonymous read discrepancy | **PASS (no row exposure)** | Exact staging request `GET https://efxwxswmxiyzzjtocoer.supabase.co/rest/v1/accounts?select=id&limit=1`, with only the legacy anon JWT in `apikey` and no `Authorization`, returned HTTP 200 and JSON `[]` (0 rows). The earlier `ANON_ACCOUNT_ROWS=1` was a PowerShell empty-array wrapper-counting error: wrapping an empty JSON array in `@(...)` counted the wrapper as one. No record was returned. |
| Other public financial-table reads before hardening | **PASS (no row exposure)** | The same key/header method returned HTTP 200 and 0 rows for profiles, transactions, categories, budgets, savings goals, goal contributions, bills, notifications, and notification preferences. Staging contained 0 rows across all ten tables before and after remediation. |
| Anonymous table ACLs before hardening | **FAIL (fixed in staging)** | Catalog ACLs gave `anon` SELECT, INSERT, UPDATE, DELETE, TRUNCATE, MAINTAIN, REFERENCES, and TRIGGER on all ten tables. RLS filtered row operations, but does not protect TRUNCATE. No destructive operation was executed. |
| Staging ACL remediation | **PASS** | Applied migration `20261223222513_revoke_anon_public_privileges.sql` to staging only. It revokes anon table/sequence/function privileges and removes postgres-owner defaults for new public tables, sequences, and functions. |
| Anonymous regression requests after hardening | **PASS** | `npm run test:staging-anon-rls` first validated the public key with Auth settings HTTP 200, then returned HTTP 401 for GET, PATCH, and DELETE on each of ten tables and a harmless notification INSERT probe using a nonexistent user UUID. No row contents were logged or inserted. |
| Effective privileges after hardening | **PASS** | Catalog checks show anon SELECT/INSERT/UPDATE/DELETE/TRUNCATE false on all ten tables, anon sequence privileges 0, anon function execution 0, and RLS still enabled on all ten. Authenticated SELECT/INSERT remain granted. |
| Production anonymous REST reads | **PASS (no rows exposed)** | Using the production publishable key in `apikey` only and no `Authorization` header, GET with `select=id&limit=1` (profile preferences use `user_id`) returned HTTP 200 and `[]` for all ten public financial tables. Response bodies were not logged beyond the empty/non-empty check. |
| Production RLS/policies | **PASS (row ownership checks present)** | All ten public financial tables have RLS enabled. Policies use `auth.uid()` for row ownership (`profiles.id = auth.uid()`, other tables `user_id = auth.uid()`). Production tables are owned by `postgres`; `FORCE ROW LEVEL SECURITY` is off. |
| Production anonymous table ACLs | **FAIL (not remediated)** | Read-only catalog queries show anon has SELECT, INSERT, UPDATE, DELETE, and TRUNCATE privileges on all ten tables (plus MAINTAIN, REFERENCES, and TRIGGER). RLS filters row access, but does not protect TRUNCATE. No production write or destructive probe was attempted. |
| Production schema, sequence, and function privileges | **PASS / NOT PRESENT** | Anon has public-schema USAGE but not CREATE. No public sequences exist and no current public function is executable by anon. |
| Production default ACLs | **FAIL (future-object scope)** | `postgres` default ACLs grant anon broad privileges for public tables, sequences, and functions; platform-owned `supabase_admin` defaults also include anon privileges. Staging removed the `postgres` defaults only; its platform-owned defaults remain. |
| Production vs staging | **FAIL (privilege drift)** | Staging has anon table DML/TRUNCATE false on all ten current tables and no anon defaults for postgres-owned objects; production still has those grants/defaults. No production remediation was applied. |
| Production privilege remediation | **BLOCKED pending explicit approval** | The staging ACL migration is not applied to production. Review the proposed production migration and obtain separate explicit authorization before any production change. |
| Platform-owned default ACL | **BLOCKED (future-object scope)** | `supabase_admin` default ACLs cannot be changed by project role `postgres`. Current FINTRACK tables are postgres-owned; audit ownership/ACLs for any future object created by another role. |

## Phase 3 - Authenticated UI and security

Disposable users were administratively confirmed because public email confirmation is unverified. Financial operations used authenticated public-key clients and the staging UI.

| Requirement | Status | Evidence |
|---|---|---|
| Two-user staging logout/session revocation | **NOT TESTED** | No active staging sessions or login credentials were available in the shared browser for this run. The prior global logout request was canceled, so its server-side revocation was not proven. |
| Anonymous protected-route behavior | **PASS** | In the current no-session browser, `/accounts` and a subsequent refresh displayed the authentication screen. Anonymous REST requests returned 0 rows for each of the ten RLS-protected tables. |
| RLS policy/table status | **PASS** | Staging catalogs show RLS enabled on all ten user-owned tables; each policy checks `auth.uid()` against the row owner. Anonymous REST reads exposed no rows. |
| Immediate access-token invalidation | **NOT TESTED** | No stale bearer replay test was possible without a staging login. Supabase Auth documents that access JWTs remain valid until expiry after sign-out; refresh-token revocation and local client clearing must be distinguished. |
| App logout failure handling | **PASS (code/tests)** | `signOutWithLocalFallback` now attempts global revocation, clears the local session on remote failure, and surfaces whether revocation could not be confirmed. Three focused tests cover success, local fallback, and fallback failure. This is not a staging logout test. |
| Session after browser refresh | **PASS** | User A remained authenticated after refresh; settings loaded persisted values afterward. |
| Dashboard | **PASS** | User A dashboard showed RWF 11,000 net worth, RWF 7,500 account balances, RWF 3,500 goal balance, RWF 11,000 income, and RWF 0 expenses. The independent totals included account and goal balances and did not treat savings contributions as expenses. |
| Account UI | **PASS** | Create, edit, archive, active-list filtering, restore, and displayed balance verified. |
| Transaction UI | **PASS** | Income create/edit and savings contribution/withdrawal create/edit verified. Invalid amount validation displayed an error after required fields were supplied. |
| Budget UI | **PASS** | Create/edit/delete verified. Dashboard displayed the monthly budget and remaining amount. |
| Savings goal UI | **PASS** | Goal create/edit, contribution, withdrawal edit/reversal, and progress displayed. |
| Bill UI | **PASS** | Create/edit, mark paid with recurring due-date advancement, and delete verified. |
| Notification UI | **PASS** | Staging generator created a due-bill notification; opening the panel refreshed it, and mark-all-read succeeded. |
| Notification refresh fix | **PASS** | Opening the panel now fetches current rows instead of relying only on the initial app-load snapshot. |
| Settings UI | **PASS** | Profile display name and reminder lead time saved and persisted after refresh. |
| Two-user isolation in prior staging run | **PASS (prior evidence)** | User B saw no User A records; authenticated API tests denied cross-user reads/updates/deletes and 11 cross-owner references. A fresh two-session test was not possible this run. |
| Public registration flow | **NOT TESTED** | The email-confirmation path could not be verified without a deliverable test inbox. |
| Email recovery UI flow | **NOT TESTED** | No real recovery message/link was received. |

The staging database has RLS enabled on all ten user-owned tables. All four composite unique constraints and all 11 owner-scoped foreign keys are present and validated. Same-owner relationships succeeded; cross-owner references were rejected. Optional nullable references use PostgreSQL `MATCH SIMPLE`; non-null references must match the row's non-null `user_id`.

The test users and synthetic rows were removed successfully after UI testing. No production data was used.

## Phase 4 - Responsive UI and PWA

| Requirement | Status | Evidence |
|---|---|---|
| Desktop at 1365px | **PASS** | Measured browser viewport was 1365 CSS px; no horizontal overflow. Navigation, dashboard, and authenticated forms were exercised. |
| Mobile at 390px | **PASS** | Measured browser viewport was 390 CSS px; no horizontal overflow. Mobile menu, account modal, and form interactions were exercised. |
| Dialogs, menus, forms, validation | **PASS** | Account/budget/goal/bill/transaction dialogs, mobile navigation, confirmation dialogs, and invalid-amount validation were exercised. |
| Browser refresh | **PASS** | Auth session and saved settings survived refresh. |
| Production-build manifest/install prerequisites | **PASS** | Final `npm run build` generated the standalone manifest, root start URL, and 192/512 SVG icons. Production preview returned manifest/icons successfully on secure localhost; a service worker was active and controlled the page. |
| Offline app shell | **PASS (prior staging only); NOT TESTED (current production preview)** | The earlier staging browser test loaded the app shell offline. Current production-preview offline-reload automation did not return a result; the isolated browser page was restored online. |
| Offline financial writes/synchronization | **NOT TESTED** | No offline write queue or later synchronization was verified. |
| Actual PWA installation | **NOT TESTED** | Installation prompt/installation was not completed. |
| Android device/emulator | **NOT TESTED** | No Android device or emulator was used. |

## Phase 5 - Regression checks

| Command | Status | Result |
|---|---|---|
| `npm install` | **PASS** | Up to date; zero vulnerabilities reported. |
| `npm audit` | **PASS** | Zero vulnerabilities. |
| `npm test` | **PASS** | 5 test files, 18 tests passed, including financial calculations, notifications, and logout-fallback behavior. |
| `npm run test:staging-anon-rls` | **PASS** | Ten reads, ten updates, ten deletes, and one safe insert probe denied; exact statuses and row counts are logged without record contents or credentials. |
| `npm run lint` | **PASS** | Completed without warnings. |
| `npm run build` | **PASS** | TypeScript/Vite/PWA production build succeeded. Vite reports a 524.43 kB minified chunk advisory. |

## Release blockers

1. Owner must inspect/configure SMTP in the **staging Dashboard** and provide a controlled, deliverable test inbox; complete actual signup confirmation and recovery email/link flows.
2. Inspect the staging cron history after **2026-12-24 03:15 UTC / 05:15 Kigali**; confirm status and return message, then verify notifications generated by that scheduled run.
3. Use two controlled staging logins to test UI logout, refresh-token revocation, protected requests after logout, browser refresh, and cross-user isolation. Clarify whether the release requirement expects an already-issued access JWT to stop working before its normal expiry.
4. Production permissions are a separate blocker: review and approve a least-privilege ACL remediation. No production writes or migration were made. Current production grants include TRUNCATE, which is not constrained by RLS.
5. Test PWA installation on a real Android device or approved emulator. The production build precaches app-shell assets, but Android installation and a final production-preview offline reload were not tested. Offline financial-write synchronization is not implemented or verified.

**Production release recommendation: NO-GO.** Email remains pending, production ACL drift is unresolved, and scheduled cron, live logout/revocation, and Android acceptance are not verified. Do not deploy or modify production until the permission issue has an approved remediation and required acceptance tests pass.

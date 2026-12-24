# GitHub Pages deployment

FINTRACK can be built for the repository site at:

<https://byiringirojd12-afk.github.io/Financiali_Track/>

GitHub Pages is not enabled or deployed by this change. Do not merge this workflow to `main`, enable Pages, or authorize a deployment until the production Supabase anonymous privileges have been safely remediated and independently verified. In particular, verify that `anon` has no `TRUNCATE` privilege on financial tables. No production database changes are part of this deployment setup.

## Repository setup

1. In GitHub, open **Settings → Pages** and select **GitHub Actions** as the build and deployment source only after the security gate is cleared.
2. Under **Settings → Secrets and variables → Actions → Secrets**, add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Use the existing production Supabase project URL and its public anon/publishable client key. Never use a service-role key. These `VITE_` values are compiled into the browser bundle and are public client configuration, not private secrets.
4. The workflow also has a deployment guard. Leave the Actions repository variable `FINTRACK_PRODUCTION_SECURITY_VERIFIED` unset or set to anything other than `true` until an independent, read-only production privilege check confirms remediation. Only after that verification, an authorized repository administrator may set it to `true`. Builds and tests can run while deployment remains skipped. Consider protecting the `github-pages` environment with required reviewers as an additional release control.
5. After setting Pages to use GitHub Actions and satisfying the security gate, pushes to `main` and manual workflow dispatches build and publish `dist`. Do not push or merge this branch as part of the current task.

The workflow requires only `contents: read` for its build job. The deploy job receives `pages: write` and `id-token: write` only when the explicit security guard passes. Workflow concurrency prevents overlapping Pages deployments.

## Supabase Auth redirect allowlist

In the existing Supabase project's **Authentication → URL Configuration → Redirect URLs**, add:

```text
https://byiringirojd12-afk.github.io/Financiali_Track/
```

Keep any existing Vercel and local development redirect URLs that are still needed. Do not change Supabase settings as part of this code change. FINTRACK's password-reset request uses Vite's configured base URL, so the GitHub Pages build redirects to the repository-site root while local and Vercel builds retain `/`.

## Routing, assets, and PWA

- Production Pages builds set `GITHUB_PAGES=true`, giving Vite the `/Financiali_Track/` base. Local development and ordinary Vercel builds keep `/`.
- The app uses hash-based routes (for example `/Financiali_Track/#/accounts`) so direct navigation and refresh do not require GitHub Pages to provide a single-page-app fallback.
- The HTML favicon, generated manifest `start_url`, manifest scope and PWA icons are emitted under the configured base path.
- The service worker is generated for the Pages base scope. Do not copy the app to a different path without changing and testing the base path.
- A previously installed PWA may retain an older service worker/cache. After a Pages release, verify a fresh install and an update from the previous cached version on desktop and Android.
- The authentication callback returns to the repository-site root; Supabase Auth processes its callback parameters before the authenticated hash route is rendered.

## Local checks

To reproduce the GitHub Pages build path locally without changing project settings:

```powershell
$env:GITHUB_PAGES = 'true'
$env:VITE_SUPABASE_URL = 'https://example.supabase.co'
$env:VITE_SUPABASE_ANON_KEY = 'local-build-placeholder'
npm run build
Remove-Item Env:GITHUB_PAGES
Remove-Item Env:VITE_SUPABASE_URL
Remove-Item Env:VITE_SUPABASE_ANON_KEY
```

The placeholder values are only for verifying build output paths. Configure the real public client values as GitHub Actions secrets for an authorized build; never place them in source files or commit them.

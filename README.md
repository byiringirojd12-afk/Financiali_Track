# FINTRACK

FINTRACK is a responsive React + TypeScript personal finance application with Supabase authentication and PostgreSQL storage. It supports accounts, income and expense entries, internal transfers, savings contributions, budgets, savings goals, bills, notifications, and an installable PWA.

## Stack

- React 19, TypeScript, Vite
- Supabase Auth and PostgreSQL
- Row-level security
- vite-plugin-pwa
- Vitest
- Integer (bigint) RWF amounts

## Local setup

1. Install dependencies:
   ```powershell
   npm install
   ```
2. Copy `.env.example` to `.env.local`; its configuration values are blank intentionally. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` only for the environment you intend to use. Use staging for all database verification; never run CRUD tests against production.
3. Use a dedicated staging Supabase project for database validation. Link the CLI to staging and apply all migrations there before considering production:
   ```powershell
   npx supabase link --project-ref <STAGING_PROJECT_REF>
   npx supabase db push
   ```
   The owner-scoped FK migration checks existing references and aborts if it finds cross-user or missing links. Do not link this workflow to production or push that migration there until the staging acceptance tests pass and production changes are separately approved.
4. Start the app:
   ```powershell
   npm run dev
   ```

Do not place the service-role key in `.env.local` or any frontend code.
Do not run authenticated CRUD or synthetic financial-data tests against a personal production project.

## Validation

```powershell
npm test
npm run lint
npm run build
```

For GitHub Pages deployment, repository secrets, Supabase redirect allowlisting, and the production security gate, see [GITHUB_PAGES_DEPLOYMENT.md](./GITHUB_PAGES_DEPLOYMENT.md).

## Financial rules

- Money is represented by integer RWF amounts and parsed without floating-point arithmetic.
- Internal transfers update two accounts and are excluded from income and expenses.
- Savings contributions debit an account and credit a savings goal; they are not expenses.
- Account balances and savings balances are maintained by database triggers.
- Transaction inserts are ownership-checked by database triggers.

# Ratify

Ratify is a Spotify Family cost-sharing ledger with monthly credit tracking and member self-service receipt uploads to a private Google Drive folder. It uses OAuth2 `drive.file`, Supabase Postgres and Auth (Google OAuth and Email/Password), a React + Vite + Tailwind SPA on GitHub Pages, and a Hono TypeScript API on Vercel by default with a Cloud Run Dockerfile fallback.

## Layout

- `packages/shared`: shared types and domain logic
- `apps/api`: Hono API
- `apps/web`: React SPA
- `supabase/migrations`: database schema and policies
- `scripts`: maintenance and import tools
- `.github/workflows`: CI and deployment
- `.agents/skills/`: project rules; read the relevant skill before changing its area

## Commands

Run from the repository root:

```sh
npm install
npm run build
npm test
npm run typecheck
npm run dev:api
npm run dev:web
```

## Invariants

- Store money as integer cents (`INTEGER`), never floating-point. The initial monthly share is `681` cents (R$ 6.81) in `plan_pricing`; Admin changes add rows with a new `effective_from` so historical calculations remain stable.
- Member submissions are immediately credited with `status = 'confirmed'`. Admins edit or soft-revert them using `status = 'reverted'` and `reverted_reason`; never hard-delete payments.
- `members.user_id` is nullable so historical statements can be imported before members sign in. A database trigger links accounts by lowercase email on signup.
- Google Drive credentials stay server-side and use an OAuth2 refresh token with only `https://www.googleapis.com/auth/drive.file`. Do not use a Service Account on a personal `@gmail.com` account (0 GB quota). Keep receipts private and stream them through `GET /api/payments/:id/receipt`.
- API runtime variables are listed in `.env.example`; the Hono API uses the Supabase secret key only server-side and accepts comma-separated `CORS_ORIGIN` values.
- Enable RLS on every `public` table. Views use `WITH (security_invoker = true)`. Never use `user_metadata` in RLS. Policies use `TO authenticated` with ownership predicates. `SECURITY DEFINER` helpers belong only in the non-exposed `private` schema.
- Configure Vite with `base: '/ratify/'` and use `HashRouter` for GitHub Pages. The PKCE OAuth callback lands at the root before `#`.
- User-facing UI copy is Portuguese (PT-BR); code, identifiers, and documentation are English.

## Workflow & Documentation

- **Always work on a branch**: Never commit feature, fix, or refactor work directly to `main`. Create a scoped branch (`feat/<name>`, `fix/<name>`, `chore/<name>`, `docs/<name>`) or work inside an Orca child worktree branch, and merge into `main` only after build and tests pass.
- **Always commit completed changes**: Every finished unit of work must be committed using Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`) so the working tree is clean before finishing or handing off. Never commit `.env` files, credentials, or secrets.
- **Always update documentation**: Whenever a change affects architecture, commands, environment variables, schema, API contracts, or business rules, update the corresponding docs (`README.md`, `.env.example`, `AGENTS.md`, and the relevant `.agents/skills/*/SKILL.md`) in the same branch and commit.


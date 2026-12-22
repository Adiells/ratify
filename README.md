# Ratify

Ratify is a Spotify Family cost-sharing ledger. It tracks monthly credits, lets members upload receipts, and keeps those receipts private in Google Drive.

## Stack

- React, Vite, and Tailwind SPA deployed to GitHub Pages
- Hono TypeScript API deployed to Vercel, with a Cloud Run Dockerfile fallback
- Supabase Postgres and Auth (Google OAuth and Email/Password)
- Google Drive OAuth2 with the `drive.file` scope

User-facing copy will be in Portuguese (PT-BR); source code and documentation are in English.

## Repository layout

- `packages/shared`: shared types and domain logic
- `apps/api`: API
- `apps/web`: frontend
- `supabase/migrations`: database schema and policies
- `scripts`: repository tools
- `.github/workflows`: CI and deployment

## Quickstart

Use Node.js 20 or newer. Copy `.env.example` to `.env` and fill in the credentials needed for the service you are running.

```sh
npm install
npm run dev:api
```

In a second terminal, start the frontend with `npm run dev:web`. Build, test, and typecheck workspace packages with `npm run build`, `npm test`, and `npm run typecheck`.

## Database

Apply migrations from `supabase/migrations` with the Supabase CLI. The initial migration creates the non-exposed `private` schema, all `public` tables with RLS enabled, the `member_balances` view (`security_invoker = true`), and seed rows for `plan_pricing` and `app_settings`.

## API

The API requires `SUPABASE_URL`, the server-only `SUPABASE_SECRET_KEY`, Google OAuth client credentials, a Drive refresh token, and a private Drive folder ID. `CORS_ORIGIN` accepts a comma-separated origin list (use `*` for local development); `PORT` defaults to `8080`. Keep these values on the server. The Drive OAuth grant uses the `drive.file` scope. Receipts are proxied through the authenticated API.

API workspace checks can be run with `npm run typecheck --workspace=apps/api`, `npm run build --workspace=apps/api`, and `npm test --workspace=apps/api`.

## Deployment

The web app targets GitHub Pages with custom domain `https://ratify.adiels.me` (`apps/web/public/CNAME`). `.github/workflows/deploy-pages.yml` builds `packages/shared` and `apps/web` and deploys `apps/web/dist` on pushes to `main` or manual dispatch. Configure repository variables (or secrets) `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_API_BASE_URL`; the workflow sets `VITE_BASE_PATH` to `/`.

The API targets Vercel by default and can use the Cloud Run Dockerfile fallback.

`.github/workflows/supabase-keepalive.yml` pings the Supabase REST API every five days to keep the free-tier project active. Configure repository secrets `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`.

## Scripts

One-time Google Drive OAuth setup and historical bank statement import tools live in `scripts/`. See [scripts/README.md](scripts/README.md) for prerequisites, `--dry-run` previews, `--commit` imports, and sample CSV/JSON/OFX formats.

See [AGENTS.md](AGENTS.md) for architecture invariants and exact repository conventions.

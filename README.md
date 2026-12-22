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

## Deployment

The web app targets GitHub Pages. The API targets Vercel by default and can use the Cloud Run Dockerfile fallback.

## Scripts

One-time Google Drive OAuth setup and historical bank statement import tools live in `scripts/`. See [scripts/README.md](scripts/README.md) for prerequisites, `--dry-run` previews, `--commit` imports, and sample CSV/JSON/OFX formats.

See [AGENTS.md](AGENTS.md) for architecture invariants and exact repository conventions.

# Ratify — Spotify Family Cost-Sharing Ledger

<p align="center">
  <em>A web ledger for organizing monthly Spotify Family cost-sharing among friends, with automatic monthly credit calculation, private Google Drive receipt storage, and historical bank statement imports.</em>
</p>

<p align="center">
  <a href="#key-features">Features</a> ·
  <a href="#tech-stack">Stack</a> ·
  <a href="#project-structure">Structure</a> ·
  <a href="#running-locally">Local Setup</a> ·
  <a href="#deployment">Deployment</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Frontend-React%2019%20%C2%B7%20Vite%20%C2%B7%20Tailwind%20v4-1D5BFF?style=flat-square&logo=react&logoColor=white&labelColor=142442" alt="React 19 · Vite · Tailwind v4">
  <img src="https://img.shields.io/badge/Backend-Hono%20%C2%B7%20TypeScript-E36002?style=flat-square&logo=hono&logoColor=white&labelColor=142442" alt="Hono · TypeScript">
  <img src="https://img.shields.io/badge/Database-Supabase%20Postgres%20%2B%20RLS-0F8B6D?style=flat-square&logo=supabase&logoColor=white&labelColor=142442" alt="Supabase Postgres + RLS">
  <img src="https://img.shields.io/badge/Storage-Google%20Drive%20OAuth2-4285F4?style=flat-square&logo=googledrive&logoColor=white&labelColor=142442" alt="Google Drive OAuth2">
  <img src="https://img.shields.io/badge/Tests-18%20passing-0F8B6D?style=flat-square&labelColor=142442" alt="18 tests passing">
</p>

---

## Key Features

- **Monthly Credit Tracking & Residual Balance**:
  - All monetary values are stored as **integer cents (`INTEGER`)**, eliminating floating-point rounding drift.
  - Advance payments (e.g. 2 or 3 months at once) and partial amounts are automatically converted into credited months (`ROUND(amount_cents / unit_price_cents, 4)`), residual balance, and coverage date (**paid until**).
  - **Pricing History (`plan_pricing`)**: starts at **R$ 6.81** (`681` cents) per member and lets admins add new pricing rows with an `effective_from` date so historical calculations remain immutable.
- **Mobile-First Member Self-Service**:
  - Sign in with **Google OAuth** or **Email/Password** (Supabase Auth with PKCE), automatically linking pre-registered members by lowercase email on first login.
  - **Live Credit Simulator**: typing a PIX amount immediately previews how many months of credit will be added and the projected balance.
  - **One-Click PIX QR Code & Copy-Paste Card**, Light/Dark mode toggle (zero-FOUC), interactive 12-month Track Strip, option to pay on behalf of another active member, and chronological payment history with status badges (**Ahead**, **Up to date**, **Overdue**). *(User-facing UI copy is in Portuguese PT-BR.)*
- **Private Google Drive Receipt Storage (`drive.file`)**:
  - Server-validated receipt uploads (JPG, PNG, WebP, or PDF up to 5 MB) stored in `YYYY/MM` subfolders inside a private Google Drive folder using standardized filenames (`YYYY-MM-DD_Member-Name_R$XX-XX.<ext>`).
  - Uses **OAuth2 with the minimal `drive.file` scope** (the app can only access the folder and files it creates) with automatic orphan-file rollback if the database insert fails.
  - Receipts stay private in Drive and are streamed in-app through `GET /api/payments/:id/receipt`, restricted to admins and the payment owner.
- **Monthly Spotify Invoice Forwarding (Admin → Members)**:
  - Admins can upload the monthly Spotify Family invoice receipt (stored in `Faturas/YYYY/` on private Google Drive), display it transparently on every active member's dashboard, and automatically email the receipt as an attachment to all active members via **Resend** (`RESEND_API_KEY` + `RESEND_FROM_EMAIL`).
- **Immediate Credit with Admin Audit & Statement Import**:
  - Member submissions are credited immediately (`confirmed`); admins can inspect receipts, edit amounts/dates (recalculating credits server-side), or soft-revert entries (`reverted` + required reason) without ever hard-deleting payment history.
  - Admin panel for member management (`pix_aliases`), plan pricing updates, PIX/due-day settings, and batch bank statement imports (**CSV, JSON, and OFX**) with `--dry-run` previews and idempotent deduplication via `external_ref`.

---

## Tech Stack

| Layer | Technologies | Hosting |
| :--- | :--- | :--- |
| **Frontend SPA** | React 19, Vite 6, TypeScript (`strict`), Tailwind CSS v4, React Router (`HashRouter`), Lucide Icons | **GitHub Pages** (`ratify.adiels.me`) |
| **Backend API** | Node.js 22, Hono, TypeScript, Zod, `googleapis` (Drive API v3) | **Vercel Serverless** (`gru1`) or **Google Cloud Run** (`Dockerfile`) |
| **Database & Auth** | Supabase PostgreSQL 17, Row-Level Security (RLS), `security_invoker` Views, Supabase Auth | **Supabase** (`sa-east-1`) |
| **Shared Package** | `@ratify/shared` (shared TypeScript contracts and pure credit math) | npm workspaces |
| **Automation & CLI** | GitHub Actions (Pages deploy + 5-day Supabase keep-alive), TypeScript CLI (`tsx`) | GitHub Actions / Local CLI |

---

## Project Structure

```text
ratify/
├── .agents/skills/             # Domain, security/Drive, and bank-import rules for coding agents
├── .github/workflows/
│   ├── deploy-pages.yml        # Automated frontend build and deploy to GitHub Pages
│   └── supabase-keepalive.yml  # Lightweight 5-day ping to keep free-tier Supabase active
├── apps/
│   ├── api/                    # Hono API (Vercel Serverless + Cloud Run Dockerfile)
│   │   ├── src/
│   │   │   ├── app.ts          # Native Vercel Hono entrypoint (`export default app`)
│   │   │   ├── middleware/     # Supabase JWT validation and admin guard
│   │   │   ├── routes/         # Payments, private receipt streaming, and batch import
│   │   │   ├── services/       # Supabase admin client and Google Drive OAuth2 service
│   │   │   └── app.test.ts     # Route and security unit tests
│   │   ├── Dockerfile          # Ready-to-use Google Cloud Run fallback
│   │   └── vercel.json
│   └── web/                    # React + Vite + Tailwind SPA (Cobalt Hi-Fi design system)
│       ├── public/CNAME        # Custom domain (ratify.adiels.me)
│       └── src/
│           ├── components/     # Track Strip hero, payment modal, and private receipt viewer
│           ├── context/        # AuthContext (Supabase PKCE + member linking)
│           ├── lib/            # Supabase client, API client, and BRL formatters
│           └── pages/          # Login, Pending Access, Dashboard, and Admin Panel
├── packages/
│   └── shared/                 # Shared types, pure credit math, and unit tests
├── scripts/
│   ├── setup-drive-oauth.ts    # One-time OAuth2 (`drive.file`) setup + private folder creation
│   ├── import-statement.ts     # Bank statement CLI importer (CSV/JSON/OFX) with `--dry-run`
│   └── README.md
└── supabase/
    └── migrations/
        └── 0001_initial_schema.sql  # Tables, triggers, RLS policies, and `member_balances` view
```

---

## Running Locally

### Prerequisites
- **Node.js** `>= 20` and **npm**
- A **Supabase** project with `supabase/migrations/0001_initial_schema.sql` applied
- **Google Cloud** OAuth2 credentials with the Google Drive API enabled

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Use `.env.example` as a reference:
- **Frontend (`apps/web/.env`)**: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_API_BASE_URL`, and `VITE_BASE_PATH`.
- **Backend (`apps/api/.env`)**: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_DRIVE_REFRESH_TOKEN`, `GOOGLE_DRIVE_FOLDER_ID`, `CORS_ORIGIN`, and `PORT`.

To generate `GOOGLE_DRIVE_REFRESH_TOKEN` and create the private Google Drive folder in one command, see [scripts/README.md](./scripts/README.md):
```bash
GOOGLE_CLIENT_ID="..." GOOGLE_CLIENT_SECRET="..." npx tsx scripts/setup-drive-oauth.ts
```

### 3. Start the dev servers
In one terminal, start the Hono API (port `8080`):
```bash
npm run dev:api
```

In a second terminal, start the Vite frontend:
```bash
npm run dev:web
```

---

## Available Scripts

- `npm run dev:api`: Starts the Hono API in watch mode (`http://localhost:8080`).
- `npm run dev:web`: Starts the React + Vite frontend dev server.
- `npm run build`: Builds `@ratify/shared`, `@ratify/api`, and `@ratify/web`.
- `npm test`: Runs all unit and route tests (`packages/shared` + `apps/api`).
- `npm run typecheck`: Runs strict TypeScript type-checking across all workspaces.
- `npx tsx scripts/import-statement.ts --file <statement.csv>`: Previews (`--dry-run`) a bank statement import before writing with `--commit`.

---

## Deployment

1. **Frontend on GitHub Pages (`https://ratify.adiels.me`)**:
   - Automated via `.github/workflows/deploy-pages.yml` on every push to `main` (with `apps/web/public/CNAME` and `VITE_BASE_PATH=/`).
   - Configure repository variables/secrets `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_API_BASE_URL`.
2. **Backend on Vercel (default) or Google Cloud Run**:
   - **Vercel**: point Root Directory to `apps/api` (region `gru1`) and configure the server environment variables from `.env.example`.
   - **Cloud Run**: deploy using the included `apps/api/Dockerfile`.
3. **Supabase Keep-Alive**:
   - `.github/workflows/supabase-keepalive.yml` performs a lightweight read every 5 days using `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` secrets to prevent free-tier pausing.

---

> For technical invariants, architecture rules, and agent workflow conventions, see [AGENTS.md](./AGENTS.md).

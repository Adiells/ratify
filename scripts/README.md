# Ratify CLI scripts

Standalone TypeScript utilities run with `npx tsx`. They use Node built-ins (`node:http`, `node:crypto`, `node:fs`, `fetch`), so no extra runtime dependencies are required.

Both scripts read variables from the process environment or a `.env` file at the repository root (or scripts directory). Neither script writes credentials to tracked files.

## Prerequisites

- Node.js 20 or newer
- `npx tsx` available (run `npx tsx --version` to check)
- A Google Cloud project with the Google Drive API enabled
- A Supabase project with the Ratify schema and migrations applied

## Google Drive OAuth2 setup

Use `scripts/setup-drive-oauth.ts` once to obtain the refresh token and private receipts folder id used by the API.

1. In Google Cloud Console, create an OAuth 2.0 Client ID with application type **Web application**.
2. Add this exact authorized redirect URI:
   `http://127.0.0.1:53682/oauth2callback`
3. Put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env` (or export them in your shell).
4. Run:

```sh
npx tsx scripts/setup-drive-oauth.ts
```

The script starts a temporary local callback server on `127.0.0.1:53682`, prints a Google consent URL requesting only the minimal `https://www.googleapis.com/auth/drive.file` scope with `access_type=offline` and `prompt=consent`, exchanges the returned code, and creates a private folder named `Ratify - Comprovantes Spotify`.

To reuse an existing Drive folder instead of creating a new one:

```sh
npx tsx scripts/setup-drive-oauth.ts --folder-id <drive-folder-id>
```

The folder must be accessible to this OAuth client under the `drive.file` scope. On success, the script prints `GOOGLE_DRIVE_REFRESH_TOKEN` and `GOOGLE_DRIVE_FOLDER_ID` to stdout. Paste those values into Vercel / Cloud Run server-side environment variables; do not commit them or expose them to the browser.

> **Important:** Keep the Google Cloud OAuth Consent Screen in **Production** mode (Publishing status: In production). Apps left in **Testing** mode receive refresh tokens that expire after 7 days, which breaks receipt uploads. If the token already expired, set the app to Production and run the setup again.

## Historical bank statement import

`scripts/import-statement.ts` imports incoming PIX credits from CSV, JSON, or OFX statements. It requires these server-side variables in `.env` or the environment:

```sh
SUPABASE_URL=
SUPABASE_SECRET_KEY=
```

The script defaults to **dry-run** mode and never writes unless `--commit` is explicitly passed.

```sh
# Preview only (default); prints matched, unmatched/review, duplicate, invalid, and total credits
npx tsx scripts/import-statement.ts --file statement.csv

# Explicit dry-run
npx tsx scripts/import-statement.ts --file statement.ofx --format ofx --dry-run

# Insert matched, non-duplicate rows (source = bank_import, status = confirmed)
npx tsx scripts/import-statement.ts --file statement.json --commit
```

### Options

| Option | Description |
| --- | --- |
| `--file <path>` | Statement file to import (required) |
| `--format <csv\|json\|ofx>` | Override format inference from `.csv`, `.json`, `.ofx`/`.qfx` extension |
| `--dry-run` | Preview only; cannot be combined with `--commit` (default anyway) |
| `--commit` | Write matched, non-duplicate rows |
| `--api-url <url>` | With `--commit`, POST items to the Ratify API instead of direct Supabase writes. A base URL uses `POST /api/payments/import`; a full endpoint URL is used as-is |
| `--token <jwt>` | Supabase Auth bearer JWT for `--api-url` (required together) |
| `--help` | Show usage |

### Matching and credit rules

- CSV and OFX rows with negative or outgoing debit amounts (or debit type/`D` markers) are ignored.
- Sender text is normalized to lowercase, NFD accents removed, and whitespace collapsed. It is matched against `members.pix_aliases` and `members.display_name` fetched from Supabase. Unmatched and ambiguous rows remain visible in the preview flagged for review.
- `external_ref` is the SHA-256 hex digest of `paid_at|amount_cents|normalized_sender|fitid_or_row_index`:
  - OFX uses `FITID` when present (otherwise row index).
  - JSON may supply an `external_ref` string/number to use as the source reference (otherwise row index).
  - CSV uses the 1-based data row index.
- Existing `external_ref` values in `payments` and duplicates within the same file are skipped, so re-running an import is idempotent.
- `months_credited` uses `ROUND(amount_cents / unit_price_cents, 4)`, where `unit_price_cents` comes from the latest `plan_pricing` row with `effective_from <= paid_at`, falling back to `681` cents.
- Committed rows use `source = 'bank_import'`, `status = 'confirmed'`, and store `external_ref`. Direct writes use the Supabase REST API with `SUPABASE_SECRET_KEY`; API mode sends the shared `ImportStatementRequest` shape (`{ items, dry_run: false }`).

### Sample CSV

Semicolon or comma separated; common Brazilian headers are recognized (for example `Data`, `Descrição`/`Histórico`/`Remetente`, `Valor`):

```csv
Data;Descrição;Valor
15/01/2025;PIX recebido João Silva;6,81
16/01/2025;PIX recebido Maria Souza;20,43
17/01/2025;Pagamento farmácia;-12,50
```

Dates accept `DD/MM/YYYY` or `YYYY-MM-DD`. Amounts accept `6,81`, `6.81`, `20,43`, `R$ 20,43`, and negative/outgoing formats; positive incoming credits are processed.

### Sample JSON

```json
[
  {
    "paid_at": "2025-01-15",
    "amount_cents": 681,
    "sender": "João Silva",
    "notes": "PIX janeiro",
    "external_ref": "bank-row-001"
  },
  {
    "paid_at": "2025-01-16",
    "amount_cents": 2043,
    "sender": "Maria Souza"
  }
]
```

### Sample OFX

Basic `<STMTTRN>` blocks are parsed for `DTPOSTED`, `TRNAMT`, `FITID`, and `NAME`/`MEMO`:

```ofx
<OFX>
  <BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
    <STMTTRN>
      <TRNTYPE>CREDIT</TRNTYPE>
      <DTPOSTED>20250115120000[-3:BRT]</DTPOSTED>
      <TRNAMT>6.81</TRNAMT>
      <FITID>PIX-20250115-001</FITID>
      <NAME>João Silva</NAME>
      <MEMO>PIX recebido</MEMO>
    </STMTTRN>
  </BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>
```

## Verification

Type-check both scripts from the repository root:

```sh
npx tsc -p scripts/tsconfig.json
```

Show CLI help without touching any credentials or database:

```sh
npx tsx scripts/setup-drive-oauth.ts --help
npx tsx scripts/import-statement.ts --help
```

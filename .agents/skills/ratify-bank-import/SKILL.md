---
name: ratify-bank-import
description: Apply Ratify's safe historical bank statement import rules when building or running CSV, OFX, or JSON import workflows.
---

# Ratify bank import

- Support historical statements in CSV, OFX, or JSON and normalize input before matching or writing.
- Match senders against `members.pix_aliases` case-insensitively and with accents normalized. Make ambiguous or unmatched rows visible in the preview for manual resolution.
- Require a `--dry-run` preview before any writes. Show proposed matches, skipped duplicates, and invalid rows; do not write in dry-run mode.
- Deduplicate idempotently with a deterministic hash stored as `external_ref`. Re-running the same import must not create duplicate payments.
- Mark imported payments with `source = 'bank_import'` and preserve the source reference for auditability.


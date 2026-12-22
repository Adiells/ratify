---
name: ratify-security-drive
description: Apply Ratify's Supabase, authentication, and private receipt handling rules when implementing or reviewing security policies, API routes, or Google Drive integration.
---

# Ratify security and Drive

## Supabase and API authentication

- Enable RLS on every table in `public`. Use `TO authenticated` and explicit ownership predicates; never base authorization on mutable `user_metadata`.
- Views use `WITH (security_invoker = true)`. Place `SECURITY DEFINER` helpers only in the non-exposed `private` schema and restrict their grants.
- In Hono, validate the Supabase bearer JWT with Supabase Auth before trusting the user identity. Reject missing, malformed, expired, or invalid tokens; derive ownership from the validated identity and database relationships.
- Keep secret keys, OAuth credentials, and refresh tokens server-side. The browser receives only the publishable Supabase key.

## Google Drive receipts

- Use Google OAuth2 with only `https://www.googleapis.com/auth/drive.file`; use an OAuth refresh token, never a Service Account for a personal `@gmail.com` Drive.
- Validate MIME type against `image/jpeg`, `image/png`, `image/webp`, and `application/pdf`; reject files larger than 5 MB. Do not trust the filename or client-supplied MIME type alone.
- Upload receipts into `YYYY/MM` subfolders. Use filenames in this form: `YYYY-MM-DD_<Sanitized-Name>_R$<reais>-<cents>.<ext>`.
- If Drive upload succeeds but the database write fails, attempt to delete the newly uploaded orphan file and report cleanup failure for operational recovery.
- Keep Drive files private. `GET /api/payments/:id/receipt` streams a file only after authorizing an Admin or the owner of the payment; never expose a public Drive URL.


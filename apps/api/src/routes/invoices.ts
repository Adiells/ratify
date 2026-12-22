import { Hono } from 'hono';
import { z } from 'zod';
import {
  ALLOWED_RECEIPT_MIME_TYPES,
  MAX_RECEIPT_SIZE_BYTES,
} from '@ratify/shared';
import type { DriveService } from '../services/drive.js';
import type { EmailService } from '../services/email.js';
import { createAuth, requireAdmin, type AuthContext } from '../middleware/auth.js';

export interface InvoiceDeps {
  supabase: any;
  drive: DriveService;
  email: EmailService;
}

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const parsed = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === v;
  });

const billingMonthSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-01$/)
  .refine((v) => {
    const parsed = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === v;
  });

const positiveCents = z.coerce.number().int().positive();

function extensionFor(mime: string, name: string): string {
  const suffix = name.split('.').pop()?.toLowerCase();
  if (suffix && /^[a-z0-9]{1,8}$/.test(suffix)) return suffix;
  return (
    (
      {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
        'application/pdf': 'pdf',
      } as Record<string, string>
    )[mime] ?? 'bin'
  );
}

function hasExpectedSignature(mime: string, bytes: Uint8Array): boolean {
  const starts = (...signature: number[]) =>
    signature.every((byte, index) => bytes[index] === byte);
  if (mime === 'image/jpeg') return starts(0xff, 0xd8, 0xff);
  if (mime === 'image/png')
    return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  if (mime === 'image/webp')
    return (
      starts(0x52, 0x49, 0x46, 0x46) &&
      String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
    );
  if (mime === 'application/pdf')
    return String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-';
  return false;
}

function buildInvoiceFileName(
  billingMonth: string,
  amountCents: number,
  ext: string,
): string {
  const ym = billingMonth.slice(0, 7);
  const reais = Math.floor(amountCents / 100);
  const cents = String(amountCents % 100).padStart(2, '0');
  return `${ym}_Fatura-Spotify_R$${reais}-${cents}.${ext}`;
}

function isRealEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return (
    normalized.includes('@') &&
    !normalized.endsWith('@ratify.pending') &&
    !normalized.endsWith('.invalid')
  );
}

export function createInvoiceRoutes(deps: InvoiceDeps) {
  const routes = new Hono<AuthContext>();
  routes.use('*', createAuth(deps));

  routes.post('/invoices', requireAdmin, async (c) => {
    let form: FormData;
    try {
      form = await c.req.formData();
    } catch {
      return c.json({ error: 'Invalid multipart form' }, 400);
    }

    const parsed = z
      .object({
        billing_month: billingMonthSchema,
        paid_at: isoDate,
        amount_cents: positiveCents,
        notes: z.string().optional(),
        send_email: z.string().optional(),
      })
      .safeParse({
        billing_month: form.get('billing_month'),
        paid_at: form.get('paid_at'),
        amount_cents: form.get('amount_cents'),
        notes: form.get('notes') || undefined,
        send_email: form.get('send_email') || undefined,
      });

    if (!parsed.success) {
      return c.json(
        { error: 'Invalid invoice fields', details: parsed.error.flatten() },
        400,
      );
    }

    const receipt = form.get('receipt');
    if (!(receipt instanceof File)) {
      return c.json({ error: 'Receipt is required' }, 400);
    }
    if (!ALLOWED_RECEIPT_MIME_TYPES.includes(receipt.type as any)) {
      return c.json({ error: 'Unsupported receipt MIME type' }, 415);
    }
    if (receipt.size > MAX_RECEIPT_SIZE_BYTES) {
      return c.json({ error: 'Receipt exceeds 5 MB' }, 413);
    }

    const receiptBuffer = Buffer.from(await receipt.arrayBuffer());
    if (!hasExpectedSignature(receipt.type, receiptBuffer)) {
      return c.json(
        { error: 'Receipt content does not match its MIME type' },
        415,
      );
    }

    const ext = extensionFor(receipt.type, receipt.name);
    const driveFileName = buildInvoiceFileName(
      parsed.data.billing_month,
      parsed.data.amount_cents,
      ext,
    );

    let uploaded: { fileId: string; webViewLink: string | null } | undefined;
    try {
      uploaded = deps.drive.uploadInvoiceReceipt
        ? await deps.drive.uploadInvoiceReceipt({
            buffer: receiptBuffer,
            mimeType: receipt.type,
            fileName: driveFileName,
            billingMonth: parsed.data.billing_month,
          })
        : await deps.drive.uploadReceipt({
            buffer: receiptBuffer,
            mimeType: receipt.type,
            fileName: driveFileName,
            paidAt: parsed.data.paid_at,
          });

      const shouldSendEmail = parsed.data.send_email !== 'false';
      let sentEmails: string[] = [];
      let skippedEmails: string[] = [];
      let emailError: string | undefined;

      if (shouldSendEmail) {
        const membersRes = await deps.supabase
          .from('members')
          .select('email,role,is_active')
          .eq('is_active', true);

        const activeMembers: Array<{ email: string; role: string }> =
          membersRes.data ?? [];
        const targets = activeMembers.filter((m) => m.role !== 'admin');
        const validRecipients = targets
          .map((m) => m.email.trim().toLowerCase())
          .filter(isRealEmail);
        skippedEmails = targets
          .map((m) => m.email.trim().toLowerCase())
          .filter((email) => !isRealEmail(email));

        if (validRecipients.length > 0) {
          const delivery = await deps.email.sendInvoiceReceipt({
            recipients: validRecipients,
            billingMonth: parsed.data.billing_month,
            paidAt: parsed.data.paid_at,
            amountCents: parsed.data.amount_cents,
            notes: parsed.data.notes ?? null,
            fileName: driveFileName,
            fileBuffer: receiptBuffer,
          });
          sentEmails = delivery.sent;
          emailError = delivery.error;
        }
      }

      const row = {
        billing_month: parsed.data.billing_month,
        paid_at: parsed.data.paid_at,
        amount_cents: parsed.data.amount_cents,
        receipt_drive_file_id: uploaded.fileId,
        receipt_drive_url: uploaded.webViewLink,
        receipt_file_name: driveFileName,
        receipt_mime_type: receipt.type,
        notes: parsed.data.notes?.trim() || null,
        notified_emails: sentEmails,
        notified_at: sentEmails.length > 0 ? new Date().toISOString() : null,
        created_by: c.get('authUserId'),
      };

      const saved = await deps.supabase
        .from('plan_invoices')
        .upsert(row, { onConflict: 'billing_month' })
        .select('*')
        .single();

      if (saved.error) {
        console.error('Invoice upsert failed', saved.error);
        if (uploaded) {
          try {
            await deps.drive.deleteFile(uploaded.fileId);
          } catch (cleanupError) {
            console.error('Failed to clean orphan Drive invoice', cleanupError);
          }
        }
        return c.json({ error: 'Invoice save failed' }, 500);
      }

      return c.json(
        {
          invoice: saved.data,
          email_delivery: {
            sent: sentEmails,
            skipped: skippedEmails,
            ...(emailError ? { error: emailError } : {}),
          },
        },
        201,
      );
    } catch (error) {
      if (uploaded) {
        try {
          await deps.drive.deleteFile(uploaded.fileId);
        } catch (cleanupError) {
          console.error('Failed to clean orphan Drive invoice', cleanupError);
        }
      }
      console.error('Invoice creation failed', error);
      return c.json({ error: 'Invoice creation failed' }, 500);
    }
  });

  routes.get('/invoices/:id/receipt', async (c) => {
    const { data: invoice, error } = await deps.supabase
      .from('plan_invoices')
      .select('*')
      .eq('id', c.req.param('id'))
      .maybeSingle();

    if (error) return c.json({ error: 'Invoice lookup failed' }, 500);
    if (!invoice || !invoice.receipt_drive_file_id) {
      return c.json({ error: 'Invoice receipt not found' }, 404);
    }

    try {
      const receipt = await deps.drive.streamReceipt(
        invoice.receipt_drive_file_id,
      );
      return new Response(receipt.stream as any, {
        headers: {
          'Content-Type': receipt.mimeType,
          'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(receipt.name)}`,
          'Cache-Control': 'private, no-store',
        },
      });
    } catch {
      return c.json({ error: 'Receipt unavailable' }, 502);
    }
  });

  return routes;
}

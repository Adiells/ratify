import { Hono } from 'hono';
import { z } from 'zod';
import { ALLOWED_RECEIPT_MIME_TYPES, buildReceiptFileName, calculateMonthsCredited, INITIAL_MONTHLY_SHARE_CENTS, MAX_RECEIPT_SIZE_BYTES, type ImportStatementItem } from '@ratify/shared';
import type { DriveService } from '../services/drive.js';
import { createAuth, requireAdmin, type AuthContext } from '../middleware/auth.js';

export interface PaymentDeps { supabase: any; drive: DriveService }
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => {
  const parsed = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === v;
});
const positiveCents = z.coerce.number().int().positive();

async function unitPrice(supabase: any, paidAt: string): Promise<number> {
  const { data, error } = await supabase.from('plan_pricing').select('monthly_share_cents').lte('effective_from', paidAt).order('effective_from', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data?.monthly_share_cents ?? INITIAL_MONTHLY_SHARE_CENTS;
}

function extensionFor(mime: string, name: string): string {
  const suffix = name.split('.').pop()?.toLowerCase();
  if (suffix && /^[a-z0-9]{1,8}$/.test(suffix)) return suffix;
  return ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' } as Record<string, string>)[mime] ?? 'bin';
}

function hasExpectedSignature(mime: string, bytes: Uint8Array): boolean {
  const starts = (...signature: number[]) => signature.every((byte, index) => bytes[index] === byte);
  if (mime === 'image/jpeg') return starts(0xff, 0xd8, 0xff);
  if (mime === 'image/png') return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  if (mime === 'image/webp') return starts(0x52, 0x49, 0x46, 0x46) && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
  if (mime === 'application/pdf') return String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-';
  return false;
}

function parseImportItem(item: ImportStatementItem) { return item; }

export function createPaymentRoutes(deps: PaymentDeps) {
  const routes = new Hono<AuthContext>();
  routes.use('*', createAuth(deps));
  routes.post('/payments', async (c) => {
    const member = c.get('member');
    let form: FormData;
    try { form = await c.req.formData(); } catch { return c.json({ error: 'Invalid multipart form' }, 400); }
    const paidAt = form.get('paid_at');
    const amount = form.get('amount_cents');
    const notes = form.get('notes');
    const override = form.get('member_id');
    const receipt = form.get('receipt');
    const parsed = z.object({ paid_at: date, amount_cents: positiveCents, notes: z.string().optional(), member_id: z.string().uuid().optional() }).safeParse({ paid_at: paidAt, amount_cents: amount, notes: notes || undefined, member_id: override || undefined });
    if (!parsed.success) return c.json({ error: 'Invalid payment fields', details: parsed.error.flatten() }, 400);
    if (receipt && !(receipt instanceof File)) return c.json({ error: 'Invalid receipt' }, 400);
    if (!receipt && member.role !== 'admin') return c.json({ error: 'Receipt is required' }, 400);
    if (receipt instanceof File && !ALLOWED_RECEIPT_MIME_TYPES.includes(receipt.type as any)) return c.json({ error: 'Unsupported receipt MIME type' }, 415);
    if (receipt instanceof File && receipt.size > MAX_RECEIPT_SIZE_BYTES) return c.json({ error: 'Receipt exceeds 5 MB' }, 413);
    const receiptBuffer = receipt instanceof File ? Buffer.from(await receipt.arrayBuffer()) : undefined;
    if (receipt instanceof File && !hasExpectedSignature(receipt.type, receiptBuffer!)) return c.json({ error: 'Receipt content does not match its MIME type' }, 415);
    const targetId = parsed.data.member_id ?? member.id;
    const { data: target, error: memberError } = await deps.supabase.from('members').select('id,display_name,is_active').eq('id', targetId).maybeSingle();
    if (memberError) return c.json({ error: 'Member lookup failed' }, 500);
    if (!target || (target.is_active === false && member.role !== 'admin')) return c.json({ error: 'Member not found' }, 404);
    const paidForOther = targetId !== member.id;
    const payerName = typeof member.display_name === 'string' && member.display_name.trim() ? member.display_name.trim() : member.email;
    const finalNotes = paidForOther
      ? parsed.data.notes?.trim()
        ? `Pago por ${payerName} · ${parsed.data.notes.trim()}`
        : `Pago por ${payerName}`
      : (parsed.data.notes ?? null);
    let file: { fileId: string; webViewLink: string | null } | undefined;
    try {
      const price = await unitPrice(deps.supabase, parsed.data.paid_at);
      const months = calculateMonthsCredited(parsed.data.amount_cents, price);
      if (receipt instanceof File) {
        file = await deps.drive.uploadReceipt({ buffer: receiptBuffer!, mimeType: receipt.type, paidAt: parsed.data.paid_at, fileName: buildReceiptFileName(parsed.data.paid_at, target.display_name, parsed.data.amount_cents, extensionFor(receipt.type, receipt.name)) });
      }
      const row = { member_id: targetId, paid_at: parsed.data.paid_at, amount_cents: parsed.data.amount_cents, unit_price_cents: price, months_credited: months, status: 'confirmed', source: member.role === 'admin' && !receipt ? 'admin_manual' : 'member_submission', receipt_drive_file_id: file?.fileId ?? null, receipt_drive_url: file?.webViewLink ?? null, receipt_file_name: receipt instanceof File ? receipt.name : null, receipt_mime_type: receipt instanceof File ? receipt.type : null, notes: finalNotes, created_by: c.get('authUserId') };
      const inserted = await deps.supabase.from('payments').insert(row).select('*').single();
      if (inserted.error) {
        console.error('Payment insert failed', inserted.error);
        if (file) { try { await deps.drive.deleteFile(file.fileId); } catch (cleanupError) { console.error('Failed to clean orphan Drive receipt', cleanupError); } }
        return c.json({ error: 'Payment insert failed' }, 500);
      }
      const balance = await deps.supabase.from('member_balances').select('*').eq('member_id', targetId).maybeSingle();
      if (balance.error) return c.json({ error: 'Balance lookup failed' }, 500);
      return c.json({ payment: inserted.data, balance: balance.data }, 201);
    } catch (error) {
      if (file) { try { await deps.drive.deleteFile(file.fileId); } catch (cleanupError) { console.error('Failed to clean orphan Drive receipt', cleanupError); } }
      console.error('Payment creation failed', error);
      return c.json({ error: 'Payment creation failed' }, 500);
    }
  });

  routes.get('/payments/:id/receipt', async (c) => {
    const { data: payment, error } = await deps.supabase.from('payments').select('*').eq('id', c.req.param('id')).maybeSingle();
    if (error) return c.json({ error: 'Payment lookup failed' }, 500);
    if (!payment || !payment.receipt_drive_file_id) return c.json({ error: 'Receipt not found' }, 404);
    const member = c.get('member');
    const authUserId = c.get('authUserId');
    if (member.role !== 'admin' && payment.member_id !== member.id && payment.created_by !== authUserId) return c.json({ error: 'Forbidden' }, 403);
    try {
      const receipt = await deps.drive.streamReceipt(payment.receipt_drive_file_id);
      return new Response(receipt.stream as any, { headers: { 'Content-Type': receipt.mimeType, 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(receipt.name)}`, 'Cache-Control': 'private, no-store' } });
    } catch { return c.json({ error: 'Receipt unavailable' }, 502); }
  });

  routes.patch('/payments/:id', requireAdmin, async (c) => {
    const schema = z.object({ amount_cents: positiveCents.optional(), paid_at: date.optional(), notes: z.string().nullable().optional(), status: z.enum(['confirmed', 'reverted']).optional(), reverted_reason: z.string().nullable().optional() }).strict();
    let body: unknown;
    try { body = await c.req.json(); } catch { return c.json({ error: 'Invalid JSON' }, 400); }
    const parsed = schema.safeParse(body);
    if (!parsed.success) return c.json({ error: 'Invalid payment fields', details: parsed.error.flatten() }, 400);
    if (parsed.data.status === 'reverted' && !parsed.data.reverted_reason?.trim()) return c.json({ error: 'reverted_reason is required for a reversal' }, 400);
    const current = await deps.supabase.from('payments').select('*').eq('id', c.req.param('id')).maybeSingle();
    if (current.error) return c.json({ error: 'Payment lookup failed' }, 500);
    if (!current.data) return c.json({ error: 'Payment not found' }, 404);
    const update: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.amount_cents !== undefined || parsed.data.paid_at !== undefined) {
      const amount = parsed.data.amount_cents ?? current.data.amount_cents;
      const paidAt = parsed.data.paid_at ?? current.data.paid_at;
      const price = await unitPrice(deps.supabase, paidAt);
      update.unit_price_cents = price;
      update.months_credited = calculateMonthsCredited(amount, price);
    }
    const result = await deps.supabase.from('payments').update(update).eq('id', c.req.param('id')).select('*').single();
    if (result.error) return c.json({ error: 'Payment update failed' }, 500);
    return c.json({ payment: result.data });
  });

  routes.post('/admin/import', requireAdmin, async (c) => {
    let input: unknown;
    try { input = await c.req.json(); } catch { return c.json({ error: 'Invalid JSON' }, 400); }
    const schema = z.object({ items: z.array(z.object({ member_id: z.string().uuid(), paid_at: date, amount_cents: positiveCents, external_ref: z.string().min(1), notes: z.string().nullable().optional() }).strict()), dry_run: z.boolean().optional() }).strict();
    const parsed = schema.safeParse(input);
    if (!parsed.success) return c.json({ error: 'Invalid import', details: parsed.error.flatten() }, 400);
    const dryRun = parsed.data.dry_run ?? true;
    const refs = [...new Set(parsed.data.items.map((item) => item.external_ref))];
    const existing = await deps.supabase.from('payments').select('external_ref').in('external_ref', refs);
    if (existing.error) return c.json({ error: 'Duplicate lookup failed' }, 500);
    const known = new Set((existing.data ?? []).map((row: { external_ref: string }) => row.external_ref));
    const results: Array<{ external_ref: string; member_id: string; status: string; months_credited?: number }> = [];
    for (const raw of parsed.data.items) {
      const item = parseImportItem(raw);
      if (known.has(item.external_ref)) { results.push({ external_ref: item.external_ref, member_id: item.member_id, status: 'skipped_duplicate' }); continue; }
      const price = await unitPrice(deps.supabase, item.paid_at);
      const months = calculateMonthsCredited(item.amount_cents, price);
      if (dryRun) { results.push({ external_ref: item.external_ref, member_id: item.member_id, status: 'would_insert', months_credited: months }); known.add(item.external_ref); }
      else {
        const write = await deps.supabase.from('payments').insert({ ...item, unit_price_cents: price, months_credited: months, status: 'confirmed', source: 'bank_import', created_by: c.get('authUserId') });
        if (write.error) {
          console.error('Import insert failed', write.error);
          return c.json({ error: 'Import insert failed', external_ref: item.external_ref }, 500);
        }
        known.add(item.external_ref);
        results.push({ external_ref: item.external_ref, member_id: item.member_id, status: 'inserted', months_credited: months });
      }
    }
    return c.json({ inserted: results.filter((x) => x.status === 'inserted').length, skipped: results.filter((x) => x.status === 'skipped_duplicate').length, dry_run: dryRun, results });
  });
  return routes;
}

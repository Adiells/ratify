import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL ??= 'https://example.supabase.co';
process.env.SUPABASE_SECRET_KEY ??= 'test-secret';
process.env.GOOGLE_CLIENT_ID ??= 'test-client';
process.env.GOOGLE_CLIENT_SECRET ??= 'test-secret';
process.env.GOOGLE_DRIVE_REFRESH_TOKEN ??= 'test-refresh';
process.env.GOOGLE_DRIVE_FOLDER_ID ??= 'test-folder';

const { createApp } = await import('./app.js');

function harness(opts: { role?: 'admin' | 'member'; insertError?: boolean; payments?: any[] } = {}) {
  const paymentRows = opts.payments ?? [];
  const tables: Record<string, any[]> = { members: [{ id: '00000000-0000-4000-8000-000000000001', user_id: opts.role === 'admin' ? 'admin-1' : 'user-1', email: 'member@example.com', display_name: 'Membro', role: opts.role ?? 'member', is_active: true }, { id: '00000000-0000-4000-8000-000000000002', user_id: 'user-2', email: 'other@example.com', display_name: 'Other', role: 'member', is_active: true }], plan_pricing: [], payments: paymentRows, member_balances: [] };
  const supabase = {
    auth: { getUser: async (token: string) => token === 'good' ? { data: { user: { id: opts.role === 'admin' ? 'admin-1' : 'user-1', email: 'member@example.com' } } } : { data: { user: null }, error: new Error('bad token') } },
    from(table: string) {
      let rows = tables[table] ?? [];
      let one = false;
      let insertMode = false;
      let updateMode = false;
      let values: any;
      const q: any = {
        select() { return q; }, eq(key: string, value: unknown) { rows = rows.filter((r) => r[key] === value); return q; }, ilike(key: string, value: string) { rows = rows.filter((r) => String(r[key]).toLowerCase() === value.toLowerCase()); return q; }, lte() { return q; }, order() { return q; }, limit() { return q; }, in(key: string, values: unknown[]) { rows = rows.filter((r) => values.includes(r[key])); return q; }, maybeSingle() { one = true; return q; }, single() { one = true; return q; }, insert(value: any) { values = value; insertMode = true; return q; }, update(value: any) { values = value; updateMode = true; return q; }, then(resolve: (v: any) => void) { resolve(finish()); },
      };
      function finish() {
        if (insertMode) {
          if (opts.insertError) return { data: null, error: new Error('insert failed') };
          const records = Array.isArray(values) ? values : [values];
          const added = records.map((row: any, i: number) => ({ id: `payment-${paymentRows.length + i + 1}`, ...row }));
          tables[table] = [...(tables[table] ?? []), ...added];
          return { data: one ? added[0] : added, error: null };
        }
        if (updateMode) { const changed = rows.map((r) => Object.assign(r, values)); return { data: one ? changed[0] : changed, error: null }; }
        return { data: one ? rows[0] ?? null : rows, error: null };
      }
      return q;
    },
  };
  const calls: string[] = [];
  const drive = { uploadReceipt: async () => { calls.push('upload'); return { fileId: 'drive-1', webViewLink: null }; }, deleteFile: async () => { calls.push('delete'); }, streamReceipt: async () => ({ stream: new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('receipt')); controller.close(); } }), mimeType: 'application/pdf', name: 'receipt.pdf' }) };
  return { app: createApp({ supabase, drive: drive as any }), supabase, calls, tables };
}
const auth = { Authorization: 'Bearer good' };

test('GET /api/health', async () => { const { app } = harness(); const res = await app.request('/api/health'); assert.equal(res.status, 200); assert.deepEqual(await res.json(), { ok: true, service: 'ratify-api' }); });
test('requires auth and admin role for patch/import', async () => {
  const { app } = harness();
  assert.equal((await app.request('/api/payments')).status, 401);
  assert.equal((await app.request('/api/payments/payment-1', { method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' }, body: '{}' })).status, 403);
  assert.equal((await app.request('/api/admin/import', { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: '{"items":[]}' })).status, 403);
});
test('rejects unsupported, oversized, and missing member receipts', async () => {
  const { app } = harness();
  async function post(file?: File) { const form = new FormData(); form.set('paid_at', '2026-01-01'); form.set('amount_cents', '681'); if (file) form.set('receipt', file); return app.request('/api/payments', { method: 'POST', headers: auth, body: form }); }
  assert.equal((await post()).status, 400);
  assert.equal((await post(new File(['x'], 'x.txt', { type: 'text/plain' }))).status, 415);
  assert.equal((await post(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'x.pdf', { type: 'application/pdf' }))).status, 413);
});
test('creates payment with server-calculated credit and uploads receipt', async () => {
  const { app, calls } = harness(); const form = new FormData();
  form.set('paid_at', '2026-01-01'); form.set('amount_cents', '2043'); form.set('receipt', new File(['%PDF-1.4'], 'proof.pdf', { type: 'application/pdf' }));
  const res = await app.request('/api/payments', { method: 'POST', headers: auth, body: form });
  assert.equal(res.status, 201); assert.equal((await res.json() as any).payment.months_credited, 3); assert.deepEqual(calls, ['upload']);
});
test('deletes uploaded receipt when payment insert fails', async () => {
  const { app, calls } = harness({ insertError: true }); const form = new FormData();
  form.set('paid_at', '2026-01-01'); form.set('amount_cents', '681'); form.set('receipt', new File(['%PDF-1.4'], 'proof.pdf', { type: 'application/pdf' }));
  assert.equal((await app.request('/api/payments', { method: 'POST', headers: auth, body: form })).status, 500); assert.deepEqual(calls, ['upload', 'delete']);
});
test('receipt is owner/admin only', async () => {
  const payment = { id: 'p1', member_id: '00000000-0000-4000-8000-000000000002', receipt_drive_file_id: 'd1' };
  const { app } = harness({ payments: [payment] });
  assert.equal((await app.request('/api/payments/p1/receipt', { headers: auth })).status, 403);
  const own = harness({ payments: [{ ...payment, member_id: '00000000-0000-4000-8000-000000000001' }] });
  assert.equal((await own.app.request('/api/payments/p1/receipt', { headers: auth })).status, 200);
  const admin = harness({ role: 'admin', payments: [payment] });
  assert.equal((await admin.app.request('/api/payments/p1/receipt', { headers: auth })).status, 200);
});
test('admin patch recalculates credits and requires reversal reason', async () => {
  const { app, tables } = harness({ role: 'admin', payments: [{ id: 'p1', member_id: '00000000-0000-4000-8000-000000000001', paid_at: '2026-01-01', amount_cents: 681 }] });
  const headers = { Authorization: 'Bearer good', 'Content-Type': 'application/json' };
  assert.equal((await app.request('/api/payments/p1', { method: 'PATCH', headers, body: JSON.stringify({ status: 'reverted' }) })).status, 400);
  assert.equal((await app.request('/api/payments/p1', { method: 'PATCH', headers, body: JSON.stringify({ amount_cents: 1362, status: 'reverted', reverted_reason: 'duplicate' }) })).status, 200);
  assert.equal(tables.payments[0].months_credited, 2);
});
test('admin import dry-run and duplicate skipping', async () => {
  const { app } = harness({ role: 'admin', payments: [{ external_ref: 'old-ref' }] });
  const res = await app.request('/api/admin/import', { method: 'POST', headers: { Authorization: 'Bearer good', 'Content-Type': 'application/json' }, body: JSON.stringify({ items: [{ member_id: '00000000-0000-4000-8000-000000000001', paid_at: '2026-01-01', amount_cents: 681, external_ref: 'new-ref' }, { member_id: '00000000-0000-4000-8000-000000000001', paid_at: '2026-01-01', amount_cents: 681, external_ref: 'old-ref' }] }) });
  assert.equal(res.status, 200); const data = await res.json() as any; assert.deepEqual(data.results.map((x: any) => x.status), ['would_insert', 'skipped_duplicate']);
});

import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { config } from './config.js';
import { createPaymentRoutes, type PaymentDeps } from './routes/payments.js';
import { createInvoiceRoutes } from './routes/invoices.js';
import { supabase } from './services/supabase.js';
import { driveService } from './services/drive.js';
import { emailService, type EmailService } from './services/email.js';

export type AppDeps = PaymentDeps & { email?: EmailService };

export function createApp(deps: AppDeps = { supabase, drive: driveService, email: emailService }) {
  const app = new Hono();
  const origins = config.CORS_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean);
  app.use('/api/*', cors({ origin: origins.includes('*') ? '*' : origins, allowHeaders: ['Authorization', 'Content-Type'], allowMethods: ['GET', 'POST', 'PATCH', 'OPTIONS'] }));
  app.get('/api/health', (c) => c.json({ ok: true, service: 'ratify-api' }));
  app.route('/api', createPaymentRoutes(deps));
  app.route('/api', createInvoiceRoutes({ supabase: deps.supabase, drive: deps.drive, email: deps.email ?? emailService }));
  app.notFound((c) => c.json({ error: 'Not found' }, 404));
  app.onError((error, c) => { console.error(error); return c.json({ error: 'Internal server error' }, 500); });
  return app;
}

export const app = createApp();
export default app;

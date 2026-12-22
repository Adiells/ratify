import { formatCurrencyBrl } from '@ratify/shared';

export interface SendInvoiceEmailInput {
  recipients: string[];
  billingMonth: string; // YYYY-MM-01
  paidAt: string; // YYYY-MM-DD
  amountCents: number;
  notes?: string | null;
  fileName: string;
  fileBuffer: Buffer;
}

export interface EmailService {
  sendInvoiceReceipt(
    input: SendInvoiceEmailInput,
  ): Promise<{ sent: string[]; error?: string }>;
}

const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

function formatBillingMonthPt(isoMonth: string): string {
  const [y, m] = isoMonth.split('-');
  const idx = Number(m) - 1;
  return `${MONTH_NAMES_PT[idx] ?? m}/${y}`;
}

function formatDatePt(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function createResendEmailService(): EmailService {
  return {
    async sendInvoiceReceipt(input) {
      const apiKey = process.env.RESEND_API_KEY?.trim() || '';
      const from =
        process.env.RESEND_FROM_EMAIL?.trim() || 'Ratify <onboarding@resend.dev>';
      const appUrl =
        process.env.APP_PUBLIC_URL?.trim() || 'https://ratify.adiels.me';

      if (input.recipients.length === 0) {
        return { sent: [] };
      }

      if (!apiKey) {
        return {
          sent: [],
          error:
            'RESEND_API_KEY não configurada no servidor. Fatura salva no app e no Drive, mas e-mails não foram enviados.',
        };
      }

      const monthLabel = formatBillingMonthPt(input.billingMonth);
      const amountLabel = formatCurrencyBrl(input.amountCents);
      const paidDateLabel = formatDatePt(input.paidAt);

      const subject = `Fatura Spotify Família paga — ${monthLabel} (${amountLabel})`;
      const notesHtml = input.notes?.trim()
        ? `<p style="margin:12px 0 0;color:#51607A;font-size:14px;"><strong>Observação:</strong> ${escapeHtml(input.notes.trim())}</p>`
        : '';

      const html = `
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#EEF2F6;padding:24px;">
          <div style="max-width:520px;margin:0 auto;background:#FFFFFF;border-radius:20px;overflow:hidden;border:1px solid #D5DEE9;">
            <div style="background:#142442;padding:24px 28px;color:#FFFFFF;">
              <p style="margin:0;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#94A3BD;">Ratify · Spotify Família</p>
              <h1 style="margin:8px 0 0;font-size:22px;font-weight:800;">Fatura de ${escapeHtml(monthLabel)} paga ✓</h1>
            </div>
            <div style="padding:24px 28px;color:#101B2D;">
              <p style="margin:0;font-size:15px;line-height:1.5;">
                A assinatura mensal do <strong>Spotify Família</strong> referente a <strong>${escapeHtml(monthLabel)}</strong> foi quitada em <strong>${escapeHtml(paidDateLabel)}</strong> no valor de <strong>${escapeHtml(amountLabel)}</strong>.
              </p>
              <p style="margin:12px 0 0;font-size:14px;color:#51607A;">
                O comprovante está anexado neste e-mail e também disponível no painel do Ratify.
              </p>
              ${notesHtml}
              <div style="margin-top:22px;">
                <a href="${escapeHtml(appUrl)}" style="display:inline-block;background:#1D5BFF;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 20px;border-radius:12px;">
                  Abrir Ratify
                </a>
              </div>
            </div>
          </div>
        </div>
      `;

      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: input.recipients,
          subject,
          html,
          attachments: [
            {
              filename: input.fileName,
              content: input.fileBuffer.toString('base64'),
            },
          ],
        }),
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        console.error('Resend email failed', response.status, errorText);
        return {
          sent: [],
          error: `Falha ao enviar e-mail via Resend (HTTP ${response.status}).`,
        };
      }

      return { sent: input.recipients };
    },
  };
}

export const emailService = createResendEmailService();

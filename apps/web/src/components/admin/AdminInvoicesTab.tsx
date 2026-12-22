import { useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileImage,
  Loader2,
  Mail,
  Send,
  Upload,
} from 'lucide-react';
import {
  ALLOWED_RECEIPT_MIME_TYPES,
  MAX_RECEIPT_SIZE_BYTES,
  formatCurrencyBrl,
} from '@ratify/shared';
import type { PlanInvoice } from '@ratify/shared';
import { submitInvoice } from '../../lib/api';
import {
  centsToInputValue,
  formatDateBr,
  formatMonthShort,
  getCurrentMonthIso,
  getTodayIso,
  parseBrlToCents,
} from '../../lib/format';
import { useToast } from '../ToastProvider';

interface AdminInvoicesTabProps {
  invoices: PlanInvoice[];
  defaultTotalCents: number;
  onRefresh: () => Promise<void>;
  onOpenReceipt: (invoice: PlanInvoice) => void;
}

export function AdminInvoicesTab({
  invoices,
  defaultTotalCents,
  onRefresh,
  onOpenReceipt,
}: AdminInvoicesTabProps) {
  const { showToast } = useToast();
  const [billingMonth, setBillingMonth] = useState<string>(() =>
    getCurrentMonthIso().slice(0, 7),
  );
  const [paidAt, setPaidAt] = useState<string>(getTodayIso);
  const [amountInput, setAmountInput] = useState<string>(() =>
    centsToInputValue(defaultTotalCents || 4090),
  );
  const [notes, setNotes] = useState('');
  const [sendEmail, setSendEmail] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deliveryNotice, setDeliveryNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setDeliveryNotice(null);

    const amountCents = parseBrlToCents(amountInput);
    if (!amountCents) {
      setError('Informe um valor válido em reais (ex: 40,90).');
      return;
    }
    if (!billingMonth || !/^\d{4}-\d{2}$/.test(billingMonth)) {
      setError('Selecione o mês de referência da fatura.');
      return;
    }
    if (!file) {
      setError('Anexe o comprovante da fatura do Spotify (imagem ou PDF).');
      return;
    }
    const allowed: readonly string[] = ALLOWED_RECEIPT_MIME_TYPES;
    if (!allowed.includes(file.type)) {
      setError('Formato não suportado. Envie JPG, PNG, WebP ou PDF.');
      return;
    }
    if (file.size > MAX_RECEIPT_SIZE_BYTES) {
      setError('O arquivo excede o limite de 5 MB.');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('billing_month', `${billingMonth}-01`);
      formData.append('paid_at', paidAt);
      formData.append('amount_cents', String(amountCents));
      formData.append('send_email', sendEmail ? 'true' : 'false');
      if (notes.trim()) formData.append('notes', notes.trim());
      formData.append('receipt', file);

      const res = await submitInvoice(formData);
      setFile(null);
      setNotes('');
      if (fileRef.current) fileRef.current.value = '';

      if (res.email_delivery.error) {
        setDeliveryNotice(res.email_delivery.error);
        showToast('Fatura salva no app e no Drive!', 'info');
      } else if (res.email_delivery.sent.length > 0) {
        const msg = `Fatura salva e enviada por e-mail para ${res.email_delivery.sent.length} membro(s)!`;
        setDeliveryNotice(
          res.email_delivery.skipped.length > 0
            ? `${msg} (${res.email_delivery.skipped.length} sem e-mail real cadastrado.)`
            : msg,
        );
        showToast(msg, 'success');
      } else {
        const msg =
          res.email_delivery.skipped.length > 0
            ? `Fatura salva! Nenhum e-mail enviado pois ${res.email_delivery.skipped.length} membro(s) ainda estão com e-mail temporário (@ratify.pending).`
            : 'Fatura salva e disponibilizada no painel dos membros!';
        setDeliveryNotice(msg);
        showToast('Fatura do Spotify registrada!', 'success');
      }

      await onRefresh();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível registrar a fatura.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Upload Form */}
      <section className="rounded-3xl border border-line bg-surface p-5 shadow-xs sm:p-6 lg:col-span-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-cobalt/12 text-cobalt">
            <Send className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-lg font-extrabold text-ink">
              Registrar fatura do Spotify
            </h2>
            <p className="text-xs text-ink-muted">
              Salva em Faturas/AAAA no Drive e encaminha aos membros.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-overdue/30 bg-overdue/8 px-3.5 py-2.5 text-xs font-medium text-overdue"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          {deliveryNotice ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-2xl border border-credit/30 bg-credit/10 px-3.5 py-2.5 text-xs font-medium text-credit"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{deliveryNotice}</span>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="invoice-month"
                className="mb-1 block text-xs font-semibold text-ink-muted"
              >
                Mês de referência
              </label>
              <input
                id="invoice-month"
                type="month"
                required
                value={billingMonth}
                onChange={(e) => setBillingMonth(e.target.value)}
                className="tabular-nums-mono w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-cobalt focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="invoice-paid-at"
                className="mb-1 block text-xs font-semibold text-ink-muted"
              >
                Data do pagamento
              </label>
              <input
                id="invoice-paid-at"
                type="date"
                required
                value={paidAt}
                max={getTodayIso()}
                onChange={(e) => setPaidAt(e.target.value)}
                className="tabular-nums-mono w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-cobalt focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="invoice-amount"
              className="mb-1 block text-xs font-semibold text-ink-muted"
            >
              Valor pago (R$)
            </label>
            <input
              id="invoice-amount"
              type="text"
              inputMode="decimal"
              required
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="tabular-nums-mono w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm font-bold text-ink focus:border-cobalt focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="invoice-file"
              className="mb-1 block text-xs font-semibold text-ink-muted"
            >
              Comprovante da fatura (PDF ou imagem, até 5 MB)
            </label>
            <input
              ref={fileRef}
              id="invoice-file"
              type="file"
              accept={ALLOWED_RECEIPT_MIME_TYPES.join(',')}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="block w-full rounded-xl border border-dashed border-line bg-canvas px-3 py-2.5 text-xs text-ink file:mr-3 file:rounded-lg file:border-0 file:bg-cobalt/12 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-cobalt hover:file:bg-cobalt/20 cursor-pointer"
            />
          </div>

          <div>
            <label
              htmlFor="invoice-notes"
              className="mb-1 block text-xs font-semibold text-ink-muted"
            >
              Observação (opcional)
            </label>
            <input
              id="invoice-notes"
              type="text"
              placeholder="Ex.: Fatura Ebanx debitada dia 16"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-cobalt focus:outline-none"
            />
          </div>

          <label className="flex items-start gap-2.5 rounded-2xl border border-line bg-canvas px-3.5 py-3 text-xs text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={sendEmail}
              onChange={(e) => setSendEmail(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-cobalt"
            />
            <span>
              <strong className="block font-semibold">
                Encaminhar por e-mail para os membros ativos
              </strong>
              <span className="text-ink-muted">
                Envia o comprovante em anexo via Resend para todos os e-mails reais cadastrados.
              </span>
            </span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-cobalt px-4 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-cobalt-hover disabled:opacity-60 cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            <span>{submitting ? 'Enviando fatura...' : 'Salvar e encaminhar fatura'}</span>
          </button>
        </form>
      </section>

      {/* Invoices History */}
      <section className="rounded-3xl border border-line bg-surface p-5 shadow-xs sm:p-6 lg:col-span-7">
        <h2 className="font-display text-lg font-extrabold text-ink">
          Faturas registradas ({invoices.length})
        </h2>
        <p className="mt-0.5 text-xs text-ink-muted">
          Todos os membros ativos podem visualizar estes comprovantes no painel.
        </p>

        {invoices.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-dashed border-line bg-canvas/70 px-5 py-10 text-center text-sm text-ink-muted">
            Nenhuma fatura mensal do Spotify foi enviada ainda.
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {invoices.map((inv) => (
              <li
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-1 last:pb-1"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-bold text-ink">
                      {formatMonthShort(inv.billing_month)}
                    </span>
                    <span className="tabular-nums-mono rounded-lg bg-credit/12 px-2 py-0.5 text-xs font-bold text-credit">
                      {formatCurrencyBrl(inv.amount_cents)}
                    </span>
                    <span className="text-xs text-ink-muted">
                      Pago em {formatDateBr(inv.paid_at)}
                    </span>
                  </div>
                  {inv.notes ? (
                    <p className="mt-1 text-xs text-ink-muted">{inv.notes}</p>
                  ) : null}
                  <p className="mt-1 inline-flex items-center gap-1.5 text-[11px] text-ink-muted">
                    <Mail className="h-3 w-3 text-cobalt" />
                    {inv.notified_emails.length > 0
                      ? `Enviado para ${inv.notified_emails.length} membro(s)`
                      : 'Disponível no app (sem envio por e-mail)'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenReceipt(inv)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-canvas px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-cobalt/40 hover:text-cobalt cursor-pointer"
                >
                  <FileImage className="h-3.5 w-3.5" />
                  <span>Ver comprovante</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

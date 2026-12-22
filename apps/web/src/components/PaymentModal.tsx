import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Loader2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  ALLOWED_RECEIPT_MIME_TYPES,
  MAX_RECEIPT_SIZE_BYTES,
  calculateMonthsCredited,
  computeBalanceSummary,
  formatCurrencyBrl,
} from '@ratify/shared';
import type { MemberBalance, PlanPricing } from '@ratify/shared';
import { submitPayment } from '../lib/api';
import {
  centsToInputValue,
  formatBalanceHeadline,
  formatMonthShort,
  formatMonthsDecimal,
  getCurrentMonthIso,
  getTodayIso,
  parseBrlToCents,
} from '../lib/format';

interface PaymentModalProps {
  open: boolean;
  balance: MemberBalance | null;
  members?: MemberBalance[];
  currentMemberId?: string;
  pricingHistory: PlanPricing[];
  currentShareCents: number;
  onClose: () => void;
  onSuccess: () => void;
}

function getApplicablePriceCents(
  paidAt: string,
  pricingHistory: PlanPricing[],
  fallbackCents: number,
): number {
  if (!pricingHistory.length) return fallbackCents;
  const sorted = [...pricingHistory].sort((a, b) =>
    b.effective_from.localeCompare(a.effective_from),
  );
  const match = sorted.find((row) => row.effective_from <= paidAt);
  return match?.monthly_share_cents ?? sorted[sorted.length - 1]?.monthly_share_cents ?? fallbackCents;
}

export function PaymentModal({
  open,
  balance,
  members = [],
  currentMemberId,
  pricingHistory,
  currentShareCents,
  onClose,
  onSuccess,
}: PaymentModalProps) {
  const defaultMemberId = currentMemberId || balance?.member_id || '';
  const [selectedMemberId, setSelectedMemberId] = useState<string>(defaultMemberId);
  const [paidAt, setPaidAt] = useState<string>(getTodayIso);
  const [amountInput, setAmountInput] = useState<string>(() =>
    centsToInputValue(currentShareCents),
  );
  const [notes, setNotes] = useState<string>('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setSelectedMemberId(currentMemberId || balance?.member_id || '');
      setPaidAt(getTodayIso());
      setAmountInput(centsToInputValue(currentShareCents));
      setNotes('');
      setFile(null);
      setError(null);
    }
  }, [open, currentShareCents, currentMemberId, balance?.member_id]);

  const targetBalance = useMemo(() => {
    if (!selectedMemberId) return balance;
    return members.find((m) => m.member_id === selectedMemberId) ?? balance;
  }, [members, selectedMemberId, balance]);

  const isPayingForOther =
    Boolean(selectedMemberId) &&
    Boolean(defaultMemberId) &&
    selectedMemberId !== defaultMemberId;

  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, submitting, onClose]);

  const parsedAmountCents = useMemo(
    () => parseBrlToCents(amountInput),
    [amountInput],
  );

  const unitPriceCents = useMemo(
    () => getApplicablePriceCents(paidAt, pricingHistory, currentShareCents),
    [paidAt, pricingHistory, currentShareCents],
  );

  const simulation = useMemo(() => {
    if (!parsedAmountCents || parsedAmountCents <= 0) return null;
    try {
      const addedMonths = calculateMonthsCredited(
        parsedAmountCents,
        unitPriceCents,
      );
      const currentCredited = targetBalance?.total_months_credited ?? 0;
      const monthsDue = targetBalance?.months_due ?? 0;
      const joinedMonth = targetBalance?.joined_month ?? getCurrentMonthIso();

      const projected = computeBalanceSummary({
        totalMonthsCredited: currentCredited + addedMonths,
        monthsDue,
        currentUnitPriceCents: currentShareCents,
        joinedMonth,
      });

      return { addedMonths, projected };
    } catch {
      return null;
    }
  }, [parsedAmountCents, unitPriceCents, targetBalance, currentShareCents]);

  if (!open) return null;

  function handleSelectFile(candidate: File | null) {
    setError(null);
    if (!candidate) {
      setFile(null);
      return;
    }

    const allowed: readonly string[] = ALLOWED_RECEIPT_MIME_TYPES;
    if (!allowed.includes(candidate.type)) {
      setError(
        'Formato não suportado. Envie uma imagem (JPG, PNG, WebP) ou PDF.',
      );
      return;
    }

    if (candidate.size > MAX_RECEIPT_SIZE_BYTES) {
      setError('O arquivo excede o limite de 5 MB. Reduza o tamanho e tente novamente.');
      return;
    }

    setFile(candidate);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (!parsedAmountCents) {
      setError('Informe um valor válido em reais (ex: 6,81 ou 20,43).');
      return;
    }

    if (!paidAt) {
      setError('Informe a data do pagamento.');
      return;
    }

    if (!file) {
      setError('Anexe o comprovante do PIX (imagem ou PDF).');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('paid_at', paidAt);
      formData.append('amount_cents', String(parsedAmountCents));
      if (isPayingForOther && selectedMemberId) {
        formData.append('member_id', selectedMemberId);
      }
      if (notes.trim()) {
        formData.append('notes', notes.trim());
      }
      formData.append('receipt', file);

      await submitPayment(formData);
      onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível registrar o pagamento. Tente novamente.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  const quickPresets = [1, 2, 3, 6];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="animate-sheet-up flex max-h-[94dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-line bg-surface shadow-2xl sm:rounded-3xl">
        {/* Mobile sheet drag handle */}
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-line" />
        </div>
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2
              id="payment-modal-title"
              className="text-lg font-extrabold text-ink"
            >
              Registrar pagamento
            </h2>
            <p className="text-xs text-ink-muted">
              Crédito aplicado na hora após o envio do comprovante PIX.
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-xl border border-line p-2 text-ink-muted transition-colors hover:bg-canvas hover:text-ink disabled:opacity-50 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6"
        >
          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl border border-overdue/30 bg-overdue/8 px-3.5 py-3 text-sm text-overdue"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          {members.length > 1 ? (
            <div>
              <label
                htmlFor="payment-beneficiary"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-muted"
              >
                Para quem é este pagamento?
              </label>
              <select
                id="payment-beneficiary"
                value={selectedMemberId}
                onChange={(e) => setSelectedMemberId(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm font-semibold text-ink focus:border-cobalt focus:outline-none"
              >
                {members.map((m) => (
                  <option key={m.member_id} value={m.member_id}>
                    {m.member_id === defaultMemberId
                      ? `${m.display_name} (você)`
                      : m.display_name}
                  </option>
                ))}
              </select>
              {isPayingForOther && targetBalance ? (
                <p className="mt-1.5 text-xs font-medium text-cobalt">
                  Os créditos serão adicionados no saldo de{' '}
                  <strong>{targetBalance.display_name}</strong> e registrados como pagos por você.
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="payment-date"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-muted"
              >
                Data do PIX
              </label>
              <input
                id="payment-date"
                type="date"
                required
                value={paidAt}
                max={getTodayIso()}
                onChange={(e) => setPaidAt(e.target.value)}
                className="tabular-nums-mono w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm font-medium text-ink focus:border-cobalt focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="payment-amount"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-muted"
              >
                Valor pago (R$)
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-ink-muted">
                  R$
                </span>
                <input
                  id="payment-amount"
                  type="text"
                  inputMode="decimal"
                  required
                  placeholder="6,81"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="tabular-nums-mono w-full rounded-xl border border-line bg-surface py-2.5 pl-10 pr-3.5 text-sm font-bold text-ink focus:border-cobalt focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Quick month shortcuts */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-ink-muted">Atalhos:</span>
            {quickPresets.map((months) => {
              const presetCents = months * unitPriceCents;
              const isSelected = parsedAmountCents === presetCents;
              return (
                <button
                  key={months}
                  type="button"
                  onClick={() => setAmountInput(centsToInputValue(presetCents))}
                  className={`tabular-nums-mono rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-cobalt bg-cobalt/10 text-cobalt'
                      : 'border-line bg-canvas text-ink-muted hover:border-ink/30 hover:text-ink'
                  }`}
                >
                  {months} {months === 1 ? 'mês' : 'meses'} (
                  {formatCurrencyBrl(presetCents)})
                </button>
              );
            })}
          </div>

          {/* Live Credit Simulator */}
          <div className="rounded-2xl border border-cobalt/20 bg-cobalt/[0.04] p-4">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-cobalt">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Simulação do crédito</span>
            </div>

            {simulation ? (
              <div className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div>
                  <span className="block text-[11px] font-medium text-ink-muted">
                    Meses creditados
                  </span>
                  <span className="tabular-nums-mono mt-0.5 block text-base font-bold text-ink">
                    +{formatMonthsDecimal(simulation.addedMonths)}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] font-medium text-ink-muted">
                    Novo saldo
                  </span>
                  <span className="tabular-nums-mono mt-0.5 block text-base font-bold text-credit">
                    {formatBalanceHeadline(
                      simulation.projected.fullMonthsBalance,
                      simulation.projected.creditBalanceMonths,
                    )}
                  </span>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <span className="block text-[11px] font-medium text-ink-muted">
                    Pago até
                  </span>
                  <span className="tabular-nums-mono mt-0.5 block text-base font-bold text-ink">
                    {formatMonthShort(simulation.projected.paidUntilMonth)}
                    {simulation.projected.residualCents > 0 ? (
                      <span className="ml-1.5 text-xs font-semibold text-analog">
                        +{formatCurrencyBrl(simulation.projected.residualCents)}
                      </span>
                    ) : null}
                  </span>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-xs text-ink-muted">
                Digite um valor válido acima para ver quantos meses serão
                creditados (cota vigente: {formatCurrencyBrl(unitPriceCents)}).
              </p>
            )}
          </div>

          {/* Receipt dropzone */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Comprovante PIX (imagem ou PDF, até 5 MB)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => handleSelectFile(e.target.files?.[0] ?? null)}
              className="sr-only"
              id="receipt-file-input"
            />
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                handleSelectFile(e.dataTransfer.files?.[0] ?? null);
              }}
              className={`rounded-2xl border-2 border-dashed p-4 transition-colors ${
                dragOver
                  ? 'border-cobalt bg-cobalt/5'
                  : file
                    ? 'border-credit/45 bg-credit/[0.04]'
                    : 'border-line bg-canvas/60 hover:border-ink/30'
              }`}
            >
              {file ? (
                <div className="flex items-center gap-3.5">
                  {previewUrl ? (
                    <img
                      src={previewUrl}
                      alt="Prévia do comprovante"
                      className="h-16 w-16 rounded-xl border border-line object-cover"
                    />
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-cobalt">
                      <FileText className="h-7 w-7" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">
                      {file.name}
                    </p>
                    <p className="tabular-nums-mono text-xs text-ink-muted">
                      {(file.size / 1024).toFixed(0)} KB • Pronto para envio
                    </p>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="mt-1 text-xs font-semibold text-cobalt hover:underline cursor-pointer"
                    >
                      Trocar arquivo
                    </button>
                  </div>
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-credit" />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full flex-col items-center justify-center gap-2 py-4 text-center cursor-pointer"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-surface text-cobalt shadow-xs border border-line">
                    <Upload className="h-5 w-5" />
                  </span>
                  <span className="text-sm font-semibold text-ink">
                    Toque para escolher ou arraste o comprovante
                  </span>
                  <span className="text-xs text-ink-muted">
                    JPG, PNG, WebP ou PDF • Mantido privado no Google Drive
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Optional notes */}
          <div>
            <label
              htmlFor="payment-notes"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-muted"
            >
              Observação (opcional)
            </label>
            <input
              id="payment-notes"
              type="text"
              maxLength={200}
              placeholder="Ex: Trimestre Jan–Mar"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/60 focus:border-cobalt focus:outline-none"
            />
          </div>

          {/* Actions */}
          <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-xl border border-line bg-surface px-4 py-3 text-sm font-semibold text-ink-muted transition-colors hover:bg-canvas hover:text-ink disabled:opacity-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || !parsedAmountCents || !file}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-cobalt px-5 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-cobalt-hover disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Enviando comprovante...</span>
                </>
              ) : (
                <span>Registrar pagamento</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

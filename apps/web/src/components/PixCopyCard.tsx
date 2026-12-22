import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, QrCode, Smartphone } from 'lucide-react';
import QRCode from 'qrcode';
import { formatCurrencyBrl } from '@ratify/shared';
import { buildPixBrCode } from '../lib/pix';
import { useToast } from './ToastProvider';

interface PixCopyCardProps {
  pixKey: string;
  pixHolder: string;
  dueDay: string;
  currentShareCents: number;
}

const MONTH_OPTIONS = [
  { label: '1 mês', months: 1 },
  { label: '2 meses', months: 2 },
  { label: '3 meses', months: 3 },
  { label: 'Livre', months: 0 },
] as const;

export function PixCopyCard({
  pixKey,
  pixHolder,
  dueDay,
  currentShareCents,
}: PixCopyCardProps) {
  const { showToast } = useToast();
  const [selectedMonths, setSelectedMonths] = useState<number>(1);
  const [showQr, setShowQr] = useState(false);
  const [qrSvg, setQrSvg] = useState<string>('');
  const [copiedType, setCopiedType] = useState<'key' | 'brcode' | null>(null);

  const selectedAmountCents =
    selectedMonths > 0 ? currentShareCents * selectedMonths : null;

  const brCode = useMemo(() => {
    if (!pixKey) return '';
    return buildPixBrCode({
      pixKey,
      merchantName: pixHolder || 'Ratify',
      amountCents: selectedAmountCents,
      txid: selectedMonths > 0 ? `RATIFY${selectedMonths}M` : 'RATIFY',
    });
  }, [pixKey, pixHolder, selectedAmountCents, selectedMonths]);

  useEffect(() => {
    if (!showQr || !brCode) {
      setQrSvg('');
      return;
    }
    let cancelled = false;
    void QRCode.toString(brCode, {
      type: 'svg',
      margin: 1,
      width: 200,
      color: { dark: '#101B2D', light: '#FFFFFF' },
    })
      .then((svg) => {
        if (!cancelled) setQrSvg(svg);
      })
      .catch(() => {
        if (!cancelled) setQrSvg('');
      });

    return () => {
      cancelled = true;
    };
  }, [showQr, brCode]);

  async function copyText(text: string, type: 'key' | 'brcode') {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedType(type);
    showToast(
      type === 'brcode'
        ? 'Pix Copia e Cola copiado! Cole no app do seu banco.'
        : 'Chave PIX copiada.',
      'success',
    );
    window.setTimeout(() => setCopiedType(null), 2400);
  }

  return (
    <section
      aria-label="Dados para pagamento via PIX"
      className="rounded-3xl border border-line bg-surface p-5 shadow-xs"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-cobalt/12 text-cobalt">
            <QrCode className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-ink">
              Pagar via PIX
            </h2>
            <p className="text-xs text-ink-muted">
              Vencimento todo dia{' '}
              <strong className="tabular-nums-mono font-semibold text-ink">
                {dueDay || '14'}
              </strong>{' '}
              · cota{' '}
              <strong className="tabular-nums-mono font-semibold text-ink">
                {formatCurrencyBrl(currentShareCents)}
              </strong>
            </p>
          </div>
        </div>

        {pixKey ? (
          <button
            type="button"
            onClick={() => setShowQr((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-canvas px-2.5 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-cobalt/40 hover:text-cobalt cursor-pointer"
          >
            <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showQr ? 'Ocultar QR' : 'Ver QR Code'}</span>
          </button>
        ) : null}
      </div>

      {pixKey ? (
        <div className="mt-4 space-y-3">
          {/* Quick month selector for BR Code amount */}
          <div className="flex flex-wrap gap-1.5">
            {MONTH_OPTIONS.map((opt) => {
              const active = selectedMonths === opt.months;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => setSelectedMonths(opt.months)}
                  className={`rounded-xl border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'border-cobalt bg-cobalt/12 text-cobalt'
                      : 'border-line bg-canvas text-ink-muted hover:text-ink'
                  }`}
                >
                  {opt.label}
                  {opt.months > 0 ? (
                    <span className="tabular-nums-mono ml-1 opacity-80">
                      ({formatCurrencyBrl(currentShareCents * opt.months)})
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* QR Code in pure-white plate (never inverted in dark mode for reliable bank scanning) */}
          {showQr && qrSvg ? (
            <div className="animate-fade-up flex flex-col items-center rounded-2xl border border-line bg-canvas p-4 text-center">
              <div
                className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-black/5"
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
              <p className="mt-2.5 text-xs font-medium text-ink-muted">
                Escaneie com o app do seu banco
                {selectedAmountCents
                  ? ` · ${formatCurrencyBrl(selectedAmountCents)}`
                  : ' · valor livre'}
              </p>
            </div>
          ) : null}

          {/* PIX Key display */}
          <div className="rounded-2xl border border-line bg-canvas px-3.5 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                  Chave PIX
                </p>
                <p className="tabular-nums-mono mt-0.5 truncate text-sm font-semibold text-ink">
                  {pixKey}
                </p>
                {pixHolder ? (
                  <p className="mt-0.5 truncate text-xs text-ink-muted">
                    {pixHolder}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => void copyText(pixKey, 'key')}
                aria-label="Copiar chave PIX"
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-cobalt/40 hover:text-cobalt cursor-pointer"
              >
                {copiedType === 'key' ? (
                  <Check className="h-3.5 w-3.5 text-credit" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedType === 'key' ? 'Copiada' : 'Chave'}</span>
              </button>
            </div>
          </div>

          {/* Full-width Nubank-inspired Pix Copia e Cola CTA */}
          <button
            type="button"
            onClick={() => void copyText(brCode, 'brcode')}
            className={`inline-flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-bold transition-colors cursor-pointer ${
              copiedType === 'brcode'
                ? 'bg-credit text-white'
                : 'bg-cobalt text-white hover:bg-cobalt-hover'
            }`}
          >
            {copiedType === 'brcode' ? (
              <>
                <Check className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
                <span>Pix Copia e Cola copiado</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" aria-hidden="true" />
                <span>
                  Copiar Pix Copia e Cola
                  {selectedAmountCents
                    ? ` (${formatCurrencyBrl(selectedAmountCents)})`
                    : ''}
                </span>
              </>
            )}
          </button>
        </div>
      ) : (
        <div className="mt-4 rounded-2xl border border-dashed border-line bg-canvas/70 px-4 py-3.5 text-xs text-ink-muted">
          O administrador ainda não cadastrou a chave PIX do grupo.
        </div>
      )}
    </section>
  );
}

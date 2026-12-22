import { useState } from 'react';
import { Check, Copy, QrCode } from 'lucide-react';

interface PixCopyCardProps {
  pixKey: string;
  pixHolder: string;
  dueDay: string;
}

export function PixCopyCard({ pixKey, pixHolder, dueDay }: PixCopyCardProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    if (!pixKey) return;
    try {
      await navigator.clipboard.writeText(pixKey);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // Fallback for older browsers / restricted contexts
      const textarea = document.createElement('textarea');
      textarea.value = pixKey;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    }
  }

  return (
    <aside
      aria-label="Dados para transferência PIX"
      className="flex flex-col justify-between rounded-3xl border border-line bg-surface p-5 shadow-xs sm:p-6"
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-cobalt/10 px-2.5 py-1 text-xs font-bold text-cobalt">
            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
            PIX do grupo
          </span>
          {dueDay ? (
            <span className="tabular-nums-mono text-xs font-medium text-ink-muted">
              Vencimento dia {dueDay}
            </span>
          ) : null}
        </div>

        <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-ink-muted">
          Chave PIX
        </p>
        <p className="tabular-nums-mono mt-1 break-all rounded-xl border border-line bg-canvas px-3 py-2.5 text-sm font-semibold text-ink">
          {pixKey || 'Chave não configurada'}
        </p>

        {pixHolder ? (
          <p className="mt-2.5 text-xs text-ink-muted">
            Titular: <strong className="font-semibold text-ink">{pixHolder}</strong>
          </p>
        ) : null}
      </div>

      <button
        type="button"
        disabled={!pixKey}
        onClick={() => void handleCopy()}
        className={`mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold transition-colors disabled:opacity-50 cursor-pointer ${
          copied
            ? 'bg-credit text-white'
            : 'bg-ink text-white hover:bg-pass-elevated'
        }`}
      >
        {copied ? (
          <>
            <Check className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
            <span>Chave copiada</span>
          </>
        ) : (
          <>
            <Copy className="h-4 w-4" aria-hidden="true" />
            <span>Copiar chave PIX</span>
          </>
        )}
      </button>
    </aside>
  );
}

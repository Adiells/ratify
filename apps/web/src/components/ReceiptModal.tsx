import { useEffect, useState } from 'react';
import { Download, ExternalLink, FileText, Loader2, X } from 'lucide-react';
import {
  fetchInvoiceReceiptBlobUrl,
  fetchReceiptBlobUrl,
} from '../lib/api';

interface ReceiptModalProps {
  paymentId: string | null;
  kind?: 'payment' | 'invoice';
  fileName?: string | null;
  externalDriveUrl?: string | null;
  onClose: () => void;
}

export function ReceiptModal({
  paymentId,
  kind = 'payment',
  fileName,
  externalDriveUrl,
  onClose,
}: ReceiptModalProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!paymentId) return;

    let revoked = false;
    let createdUrl: string | null = null;
    setLoading(true);
    setError(null);
    setBlobUrl(null);
    setMimeType('');

    const fetcher =
      kind === 'invoice' ? fetchInvoiceReceiptBlobUrl : fetchReceiptBlobUrl;

    fetcher(paymentId)
      .then(({ url, mimeType: fetchedMime }) => {
        if (revoked) {
          URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setBlobUrl(url);
        setMimeType(fetchedMime);
      })
      .catch((err: unknown) => {
        if (!revoked) {
          setError(
            err instanceof Error
              ? err.message
              : 'Não foi possível carregar o comprovante.',
          );
        }
      })
      .finally(() => {
        if (!revoked) {
          setLoading(false);
        }
      });

    return () => {
      revoked = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [paymentId, kind]);

  useEffect(() => {
    if (!paymentId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [paymentId, onClose]);

  if (!paymentId) return null;

  const isPdf = mimeType.includes('pdf');
  const isImage = mimeType.startsWith('image/');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2
              id="receipt-modal-title"
              className="truncate text-base font-bold text-ink"
            >
              Comprovante de pagamento
            </h2>
            {fileName ? (
              <p className="tabular-nums-mono truncate text-xs text-ink-muted">
                {fileName}
              </p>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            {blobUrl ? (
              <a
                href={blobUrl}
                download={fileName || 'comprovante'}
                className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-canvas px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-ink/30"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Baixar</span>
              </a>
            ) : null}
            {externalDriveUrl ? (
              <a
                href={externalDriveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-canvas px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-ink/30"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Abrir no Drive</span>
              </a>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar comprovante"
              className="rounded-xl border border-line p-2 text-ink-muted transition-colors hover:bg-canvas hover:text-ink cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-canvas/70 p-4 sm:p-6">
          {loading ? (
            <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 text-ink-muted">
              <Loader2 className="h-7 w-7 animate-spin text-cobalt" />
              <p className="text-sm font-medium">
                Carregando comprovante privado...
              </p>
            </div>
          ) : error ? (
            <div className="flex min-h-[240px] flex-col items-center justify-center gap-2 rounded-2xl border border-overdue/25 bg-overdue/5 p-6 text-center">
              <p className="text-sm font-semibold text-overdue">{error}</p>
              <p className="text-xs text-ink-muted">
                Verifique sua conexão ou tente abrir o comprovante novamente.
              </p>
            </div>
          ) : blobUrl && isImage ? (
            <div className="flex justify-center">
              <img
                src={blobUrl}
                alt={fileName || 'Comprovante PIX'}
                className="max-h-[68dvh] w-auto rounded-2xl border border-line bg-surface object-contain shadow-sm"
              />
            </div>
          ) : blobUrl && isPdf ? (
            <iframe
              src={blobUrl}
              title={fileName || 'Comprovante em PDF'}
              className="h-[68dvh] w-full rounded-2xl border border-line bg-surface"
            />
          ) : blobUrl ? (
            <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-2xl border border-line bg-surface p-6 text-center">
              <FileText className="h-10 w-10 text-ink-muted" />
              <p className="text-sm font-medium text-ink">
                Pré-visualização indisponível para este formato ({mimeType}).
              </p>
              <a
                href={blobUrl}
                download={fileName || 'comprovante'}
                className="inline-flex items-center gap-2 rounded-xl bg-cobalt px-4 py-2 text-sm font-semibold text-white hover:bg-cobalt-hover"
              >
                <Download className="h-4 w-4" />
                Baixar comprovante
              </a>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

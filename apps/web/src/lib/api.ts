import type {
  CreateInvoiceResponse,
  CreatePaymentResponse,
  ImportStatementRequest,
  ImportStatementResponse,
  Payment,
  UpdatePaymentRequest,
} from '@ratify/shared';
import { supabase } from './supabase';

const rawApiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim() || '';

export function getApiBaseUrl(): string {
  return rawApiBaseUrl.replace(/\/+$/, '');
}

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function getAccessToken(): Promise<string> {
  if (!supabase) {
    throw new ApiError('Supabase não configurado neste ambiente.', 500);
  }
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) {
    throw new ApiError(
      'Sessão expirada. Faça login novamente para continuar.',
      401,
    );
  }
  return data.session.access_token;
}

function buildApiUrl(path: string): string {
  const base = getApiBaseUrl();
  if (!base) {
    throw new ApiError(
      'URL da API (VITE_API_BASE_URL) não configurada. Verifique as variáveis de ambiente.',
      500,
    );
  }
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

async function extractErrorMessage(response: Response): Promise<string> {
  try {
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const body = (await response.json()) as {
        error?: string;
        message?: string;
      };
      if (typeof body.error === 'string' && body.error.trim()) {
        return body.error;
      }
      if (typeof body.message === 'string' && body.message.trim()) {
        return body.message;
      }
    } else {
      const text = await response.text();
      if (text.trim()) {
        return text.trim().slice(0, 240);
      }
    }
  } catch {
    // Fall through to status-based fallback message.
  }

  if (response.status === 401) {
    return 'Sessão inválida ou expirada. Entre novamente na sua conta.';
  }
  if (response.status === 403) {
    return 'Você não tem permissão para realizar esta ação.';
  }
  if (response.status === 413) {
    return 'Arquivo acima do limite de 5 MB.';
  }
  return `Falha na comunicação com o servidor (HTTP ${response.status}).`;
}

export async function submitPayment(
  formData: FormData,
): Promise<CreatePaymentResponse> {
  const token = await getAccessToken();
  const response = await fetch(buildApiUrl('/api/payments'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });

  if (!response.ok) {
    throw new ApiError(await extractErrorMessage(response), response.status);
  }

  return (await response.json()) as CreatePaymentResponse;
}

export async function fetchReceiptBlobUrl(
  paymentId: string,
): Promise<{ url: string; mimeType: string }> {
  const token = await getAccessToken();
  const response = await fetch(
    buildApiUrl(`/api/payments/${encodeURIComponent(paymentId)}/receipt`),
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );

  if (!response.ok) {
    throw new ApiError(await extractErrorMessage(response), response.status);
  }

  const blob = await response.blob();
  const mimeType =
    response.headers.get('content-type')?.split(';')[0]?.trim() ||
    blob.type ||
    'application/octet-stream';

  const url = URL.createObjectURL(blob);
  return { url, mimeType };
}

export async function updatePayment(
  paymentId: string,
  payload: UpdatePaymentRequest,
): Promise<{ payment: Payment }> {
  const token = await getAccessToken();
  const response = await fetch(
    buildApiUrl(`/api/payments/${encodeURIComponent(paymentId)}`),
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    throw new ApiError(await extractErrorMessage(response), response.status);
  }

  return (await response.json()) as { payment: Payment };
}

export async function importStatement(
  payload: ImportStatementRequest,
): Promise<ImportStatementResponse> {
  const token = await getAccessToken();
  const response = await fetch(buildApiUrl('/api/admin/import'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new ApiError(await extractErrorMessage(response), response.status);
  }

  return (await response.json()) as ImportStatementResponse;
}

export async function submitInvoice(
  formData: FormData,
): Promise<CreateInvoiceResponse> {
  const token = await getAccessToken();
  const response = await fetch(buildApiUrl('/api/invoices'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });

  if (!response.ok) {
    throw new ApiError(await extractErrorMessage(response), response.status);
  }

  return (await response.json()) as CreateInvoiceResponse;
}

export async function fetchInvoiceReceiptBlobUrl(
  invoiceId: string,
): Promise<{ url: string; mimeType: string }> {
  const token = await getAccessToken();
  const response = await fetch(
    buildApiUrl(`/api/invoices/${encodeURIComponent(invoiceId)}/receipt`),
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );

  if (!response.ok) {
    throw new ApiError(await extractErrorMessage(response), response.status);
  }

  const blob = await response.blob();
  const mimeType =
    response.headers.get('content-type')?.split(';')[0]?.trim() ||
    blob.type ||
    'application/octet-stream';

  const url = URL.createObjectURL(blob);
  return { url, mimeType };
}

import type { BalanceStatus, MemberBalance, Payment } from '@ratify/shared';

const SHORT_MONTHS_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
] as const;

/**
 * Parses a PT-BR BRL currency string (e.g. "20,43", "R$ 1.250,50", "6.81", "10")
 * into integer cents. Returns null if invalid or non-positive.
 */
export function parseBrlToCents(raw: string): number | null {
  const cleaned = raw.replace(/R\$/gi, '').replace(/\s+/g, '').trim();
  if (!cleaned) {
    return null;
  }

  let normalized = cleaned;
  const hasComma = normalized.includes(',');
  const hasDot = normalized.includes('.');

  if (hasComma && hasDot) {
    // Determine which separator is the decimal separator by last position.
    if (normalized.lastIndexOf(',') > normalized.lastIndexOf('.')) {
      normalized = normalized.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = normalized.replace(/,/g, '');
    }
  } else if (hasComma) {
    normalized = normalized.replace(',', '.');
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return null;
  }

  const [wholePart, fracPart = ''] = normalized.split('.');
  const cents = Number(wholePart) * 100 + Number(fracPart.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents <= 0) {
    return null;
  }
  return cents;
}

/**
 * Formats integer cents as plain PT-BR input value, e.g. 681 -> "6,81".
 */
export function centsToInputValue(cents: number): string {
  const abs = Math.abs(Math.round(cents));
  const reais = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  return `${reais},${rem}`;
}

/**
 * Formats an ISO date or month string (e.g. "2027-02-01") as "Fev/2027".
 */
export function formatMonthShort(isoMonth: string | null | undefined): string {
  if (!isoMonth) return '—';
  const match = /^(\d{4})-(\d{2})/.exec(isoMonth);
  if (!match) return isoMonth;
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const label = SHORT_MONTHS_PT[monthIdx];
  if (!label) return isoMonth;
  return `${label}/${year}`;
}

/**
 * Formats an ISO month string as compact "Fev" and 2-digit year "27".
 */
export function splitMonthLabel(isoMonth: string): {
  month: string;
  yearShort: string;
} {
  const match = /^(\d{4})-(\d{2})/.exec(isoMonth);
  if (!match) return { month: isoMonth, yearShort: '' };
  const monthIdx = Number(match[2]) - 1;
  return {
    month: SHORT_MONTHS_PT[monthIdx] ?? match[2],
    yearShort: match[1].slice(2),
  };
}

/**
 * Formats an ISO date ("2026-12-22" or full timestamp) as "22/12/2026".
 */
export function formatDateBr(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/**
 * Formats a date relative to today in natural PT-BR ("Hoje", "Ontem", "Há 4 dias", or "22/12/2026").
 */
export function formatRelativeDateBr(isoDate: string | null | undefined): string {
  if (!isoDate) return 'Sem registros';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return isoDate;

  const target = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  );
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round(
    (today.getTime() - target.getTime()) / (1000 * 60 * 60 * 24),
  );

  if (diffDays === 0) return 'Hoje';
  if (diffDays === 1) return 'Ontem';
  if (diffDays > 1 && diffDays <= 14) return `Há ${diffDays} dias`;
  return formatDateBr(isoDate);
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

export function formatMonthsDecimal(months: number): string {
  const rounded = Math.round(months * 100) / 100;
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rounded);
}

export function deriveBalanceStatus(creditBalanceMonths: number): BalanceStatus {
  if (creditBalanceMonths > 0.0001) return 'ahead';
  if (creditBalanceMonths < -0.0001) return 'overdue';
  return 'up_to_date';
}

export function formatBalanceHeadline(
  fullMonthsBalance: number,
  creditBalanceMonths: number,
): string {
  const status = deriveBalanceStatus(creditBalanceMonths);
  if (status === 'up_to_date') {
    return 'Em dia';
  }
  if (status === 'ahead') {
    if (fullMonthsBalance >= 1) {
      return `+${fullMonthsBalance} ${fullMonthsBalance === 1 ? 'mês' : 'meses'}`;
    }
    return 'Em dia';
  }
  const overdueMonths = Math.abs(fullMonthsBalance);
  if (overdueMonths >= 1) {
    return `-${overdueMonths} ${overdueMonths === 1 ? 'mês' : 'meses'}`;
  }
  return 'Pendente';
}

export function getStatusLabelPt(status: BalanceStatus): string {
  if (status === 'ahead') return 'Adiantado';
  if (status === 'overdue') return 'Pendente';
  return 'Em dia';
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '??';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function normalizeMemberBalance(
  row: Record<string, unknown>,
): MemberBalance {
  return {
    member_id: String(row.member_id ?? ''),
    display_name: String(row.display_name ?? ''),
    email: String(row.email ?? ''),
    role: row.role === 'admin' ? 'admin' : 'member',
    joined_month: String(row.joined_month ?? getCurrentMonthIso()),
    is_active: Boolean(row.is_active),
    total_paid_cents: Number(row.total_paid_cents ?? 0),
    total_months_credited: Number(row.total_months_credited ?? 0),
    months_due: Number(row.months_due ?? 0),
    credit_balance_months: Number(row.credit_balance_months ?? 0),
    full_months_balance: Number(row.full_months_balance ?? 0),
    residual_cents: Number(row.residual_cents ?? 0),
    paid_until_month: row.paid_until_month ? String(row.paid_until_month) : null,
    last_payment_at: row.last_payment_at ? String(row.last_payment_at) : null,
  };
}

export function normalizePayment(row: Record<string, unknown>): Payment {
  return {
    id: String(row.id ?? ''),
    member_id: String(row.member_id ?? ''),
    paid_at: String(row.paid_at ?? ''),
    amount_cents: Number(row.amount_cents ?? 0),
    unit_price_cents: Number(row.unit_price_cents ?? 0),
    months_credited: Number(row.months_credited ?? 0),
    status: row.status === 'reverted' ? 'reverted' : 'confirmed',
    source:
      row.source === 'bank_import' || row.source === 'admin_manual'
        ? row.source
        : 'member_submission',
    external_ref: row.external_ref ? String(row.external_ref) : null,
    receipt_drive_file_id: row.receipt_drive_file_id
      ? String(row.receipt_drive_file_id)
      : null,
    receipt_drive_url: row.receipt_drive_url
      ? String(row.receipt_drive_url)
      : null,
    receipt_file_name: row.receipt_file_name
      ? String(row.receipt_file_name)
      : null,
    receipt_mime_type: row.receipt_mime_type
      ? String(row.receipt_mime_type)
      : null,
    notes: row.notes ? String(row.notes) : null,
    reverted_reason: row.reverted_reason ? String(row.reverted_reason) : null,
    created_by: row.created_by ? String(row.created_by) : null,
    created_at: String(row.created_at ?? ''),
    updated_at: String(row.updated_at ?? ''),
  };
}

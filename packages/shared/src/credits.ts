import type { BalanceStatus, BalanceSummary } from './types.js';

const BALANCE_EPSILON = 0.0001;

/**
 * Computes months credited from integer cent amounts, rounded to 4 decimal places.
 */
export function calculateMonthsCredited(
  amountCents: number,
  unitPriceCents: number,
): number {
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    throw new Error('amountCents must be a positive integer');
  }
  if (!Number.isInteger(unitPriceCents) || unitPriceCents <= 0) {
    throw new Error('unitPriceCents must be a positive integer');
  }
  return Math.round((amountCents / unitPriceCents) * 10000) / 10000;
}

/**
 * Counts whole calendar months inclusively between two ISO dates (YYYY-MM-DD).
 * Returns 0 if startMonthIso is after currentMonthIso.
 */
export function countMonthsInclusive(
  startMonthIso: string,
  currentMonthIso: string,
): number {
  const [sy, sm] = parseYearMonth(startMonthIso);
  const [cy, cm] = parseYearMonth(currentMonthIso);
  const diff = (cy - sy) * 12 + (cm - sm) + 1;
  return Math.max(0, diff);
}

/**
 * Adds a whole number of months to an ISO date and returns YYYY-MM-01.
 */
export function addMonths(monthIso: string, months: number): string {
  const [year, month] = parseYearMonth(monthIso);
  const totalMonths = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12 + 1;
  return `${String(targetYear).padStart(4, '0')}-${String(targetMonth).padStart(2, '0')}-01`;
}

/**
 * Computes a member's balance summary in full months, residual cents, status, and paid-until month.
 */
export function computeBalanceSummary(params: {
  totalMonthsCredited: number;
  monthsDue: number;
  currentUnitPriceCents: number;
  joinedMonth: string;
}): BalanceSummary {
  const { totalMonthsCredited, monthsDue, currentUnitPriceCents, joinedMonth } = params;

  const creditBalanceMonths =
    Math.round((totalMonthsCredited - monthsDue) * 10000) / 10000;

  let status: BalanceStatus;
  if (creditBalanceMonths > BALANCE_EPSILON) {
    status = 'ahead';
  } else if (creditBalanceMonths < -BALANCE_EPSILON) {
    status = 'overdue';
  } else {
    status = 'up_to_date';
  }

  let fullMonthsBalance: number;
  let residualCents: number;

  if (creditBalanceMonths >= -BALANCE_EPSILON) {
    const normalized = Math.max(0, creditBalanceMonths);
    fullMonthsBalance = Math.floor(normalized + BALANCE_EPSILON);
    const fractional = Math.max(0, normalized - fullMonthsBalance);
    residualCents = Math.round(fractional * currentUnitPriceCents);
    if (residualCents >= currentUnitPriceCents) {
      fullMonthsBalance += 1;
      residualCents = 0;
    }
  } else {
    fullMonthsBalance = Math.trunc(creditBalanceMonths);
    const fractional = creditBalanceMonths - fullMonthsBalance;
    residualCents = Math.round(fractional * currentUnitPriceCents);
  }

  const wholeCoveredMonths = Math.floor(totalMonthsCredited + BALANCE_EPSILON);
  const paidUntilMonth =
    wholeCoveredMonths >= 1
      ? addMonths(joinedMonth, wholeCoveredMonths - 1)
      : null;

  return {
    creditBalanceMonths,
    fullMonthsBalance,
    residualCents,
    paidUntilMonth,
    status,
  };
}

/**
 * Formats integer cents as Brazilian Real (pt-BR), e.g. 681 -> "R$ 6,81".
 */
export function formatCurrencyBrl(cents: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(cents / 100);
}

/**
 * Builds the standardized receipt file name for Google Drive storage:
 * YYYY-MM-DD_<Sanitized-Name>_R$<reais>-<cents>.<ext>
 */
export function buildReceiptFileName(
  paidAtIso: string,
  memberName: string,
  amountCents: number,
  extension: string,
): string {
  const sanitizedName = memberName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'Membro';

  const reais = Math.floor(amountCents / 100);
  const cents = String(amountCents % 100).padStart(2, '0');
  const cleanExt = extension.replace(/^\./, '').toLowerCase() || 'bin';

  return `${paidAtIso}_${sanitizedName}_R$${reais}-${cents}.${cleanExt}`;
}

function parseYearMonth(isoDate: string): [number, number] {
  const match = /^(\d{4})-(\d{2})/.exec(isoDate);
  if (!match) {
    throw new Error(`Invalid ISO date: ${isoDate}`);
  }
  return [Number(match[1]), Number(match[2])];
}

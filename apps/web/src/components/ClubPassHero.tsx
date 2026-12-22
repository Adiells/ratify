import { useState } from 'react';
import { CalendarClock, Plus, Disc3 } from 'lucide-react';
import { addMonths, formatCurrencyBrl } from '@ratify/shared';
import type { MemberBalance } from '@ratify/shared';
import {
  deriveBalanceStatus,
  formatBalanceHeadline,
  formatMonthShort,
  getCurrentMonthIso,
  getStatusLabelPt,
  splitMonthLabel,
} from '../lib/format';

interface ClubPassHeroProps {
  memberName: string;
  groupName: string;
  balance: MemberBalance | null;
  currentShareCents: number;
  dueDay?: string;
  onOpenPaymentModal: () => void;
}

interface TrackSlot {
  isoMonth: string;
  month: string;
  yearShort: string;
  isCurrent: boolean;
  state: 'covered' | 'partial' | 'overdue' | 'future';
  partialRatio: number;
}

function buildTrackWindow(
  balance: MemberBalance | null,
  currentShareCents: number,
): TrackSlot[] {
  const currentMonth = getCurrentMonthIso();
  // 12-month cassette track strip: 2 past months + current month + 9 upcoming months
  const windowStart = addMonths(currentMonth, -2);
  const paidUntil = balance?.paid_until_month ?? null;
  const joinedMonth = balance?.joined_month ?? currentMonth;
  const residualCents = Math.max(0, balance?.residual_cents ?? 0);
  const partialMonthIso = paidUntil ? addMonths(paidUntil, 1) : joinedMonth;
  const partialRatio =
    currentShareCents > 0
      ? Math.min(0.95, Math.max(0.08, residualCents / currentShareCents))
      : 0;

  const slots: TrackSlot[] = [];

  for (let i = 0; i < 12; i += 1) {
    const isoMonth = addMonths(windowStart, i);
    const { month, yearShort } = splitMonthLabel(isoMonth);
    const isCurrent = isoMonth === currentMonth;

    let state: TrackSlot['state'] = 'future';
    let ratio = 0;

    if (paidUntil && isoMonth <= paidUntil && isoMonth >= joinedMonth) {
      state = 'covered';
      ratio = 1;
    } else if (
      residualCents > 0 &&
      isoMonth === partialMonthIso &&
      isoMonth >= joinedMonth
    ) {
      state = 'partial';
      ratio = partialRatio;
    } else if (isoMonth <= currentMonth && isoMonth >= joinedMonth) {
      state = 'overdue';
      ratio = 0;
    } else if (isoMonth < joinedMonth) {
      state = 'future';
      ratio = 0;
    }

    slots.push({
      isoMonth,
      month,
      yearShort,
      isCurrent,
      state,
      partialRatio: ratio,
    });
  }

  return slots;
}

export function ClubPassHero({
  memberName,
  groupName,
  balance,
  currentShareCents,
  dueDay = '14',
  onOpenPaymentModal,
}: ClubPassHeroProps) {
  const creditMonths = balance?.credit_balance_months ?? 0;
  const fullMonths = balance?.full_months_balance ?? 0;
  const residualCents = balance?.residual_cents ?? 0;
  const status = deriveBalanceStatus(creditMonths);
  const headline = formatBalanceHeadline(fullMonths, creditMonths);
  const tracks = buildTrackWindow(balance, currentShareCents);
  const [selectedIso, setSelectedIso] = useState<string | null>(null);

  const selectedSlot =
    tracks.find((slot) => slot.isoMonth === selectedIso) ??
    tracks.find((slot) => slot.isCurrent) ??
    tracks[0];

  const selectedDescription =
    selectedSlot.state === 'covered'
      ? selectedSlot.isCurrent
        ? 'Mês atual totalmente coberto.'
        : 'Mês coberto pelos seus créditos.'
      : selectedSlot.state === 'partial'
        ? `Crédito parcial de ${formatCurrencyBrl(Math.max(0, residualCents))} acumulado para este mês.`
        : selectedSlot.state === 'overdue'
          ? 'Mês pendente de pagamento.'
          : 'Ciclo futuro ainda não vencido.';

  const badgeStyles =
    status === 'ahead'
      ? 'bg-credit/20 text-[#7CF0CE] border-credit/40'
      : status === 'overdue'
        ? 'bg-overdue/20 text-[#FF9CA4] border-overdue/45'
        : 'bg-cobalt/25 text-[#A7C5FF] border-cobalt/45';

  return (
    <section
      aria-label="Carteirinha de créditos do clube"
      className="club-pass-surface animate-fade-up relative overflow-hidden rounded-3xl border border-white/10 p-5 text-white shadow-lg shadow-pass/20 sm:p-7"
    >
      {/* Subtle cassette/pass top registration notch */}
      <div
        className="pointer-events-none absolute right-6 top-0 h-2.5 w-16 rounded-b-lg bg-canvas/90"
        aria-hidden="true"
      />

      {/* Top metadata row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-medium text-white/70">
          <Disc3 className="h-4 w-4 text-[#73A3FF]" aria-hidden="true" />
          <span className="uppercase tracking-[0.14em]">{groupName}</span>
          <span className="text-white/30">•</span>
          <span className="truncate font-semibold text-white/90">
            {memberName}
          </span>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${badgeStyles}`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              status === 'ahead'
                ? 'bg-[#34D399]'
                : status === 'overdue'
                  ? 'bg-[#FB7185]'
                  : 'bg-[#60A5FA]'
            }`}
          />
          {getStatusLabelPt(status)}
        </span>
      </div>

      {/* Main Balance & Action Row */}
      <div className="mt-6 flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.12em] text-white/60">
            Seu saldo no plano
          </p>
          <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
              {headline}
            </h1>
            {residualCents !== 0 ? (
              <span className="tabular-nums-mono rounded-lg bg-white/10 px-2.5 py-1 text-xs font-semibold text-[#FCD38D]">
                {residualCents > 0 ? '+' : ''}
                {formatCurrencyBrl(residualCents)} residual
              </span>
            ) : null}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-white/80">
            <span>
              Pago até{' '}
              <strong className="tabular-nums-mono font-semibold text-white">
                {balance?.paid_until_month
                  ? formatMonthShort(balance.paid_until_month)
                  : 'Sem cobertura'}
              </strong>
            </span>
            <span className="text-white/25" aria-hidden="true">
              |
            </span>
            <span>
              Cota mensal:{' '}
              <strong className="tabular-nums-mono font-semibold text-white">
                {formatCurrencyBrl(currentShareCents)}
              </strong>
            </span>
            <span className="text-white/25" aria-hidden="true">
              |
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock className="h-3.5 w-3.5 text-[#73A3FF]" aria-hidden="true" />
              Vence dia{' '}
              <strong className="tabular-nums-mono font-semibold text-white">
                {dueDay}
              </strong>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenPaymentModal}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-cobalt px-5 py-3.5 text-sm font-bold text-white shadow-md shadow-cobalt/30 transition-all hover:bg-cobalt-hover active:scale-[0.99] focus-visible:outline-white sm:w-auto cursor-pointer"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
          <span>Registrar pagamento</span>
        </button>
      </div>

      {/* Signature Element: Interactive 12-Month Cassette Track Strip */}
      <div className="mt-7 rounded-2xl border border-white/10 bg-[#0D1A33]/75 p-3.5 sm:p-4">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-white/60">
          <span className="uppercase tracking-[0.12em]">
            Faixas de cobertura (12 meses)
          </span>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-[#18B88F]" /> Coberto
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-[#D98A16]" /> Parcial
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-[#E5535E]" /> Pendente
            </span>
          </div>
        </div>

        <div
          className="grid grid-cols-6 gap-1.5 sm:grid-cols-12"
          role="list"
          aria-label="Linha do tempo de meses cobertos"
        >
          {tracks.map((slot) => {
            const isSelected = selectedSlot.isoMonth === slot.isoMonth;
            return (
              <button
                key={slot.isoMonth}
                type="button"
                role="listitem"
                aria-pressed={isSelected}
                onClick={() => setSelectedIso(slot.isoMonth)}
                className={`relative flex flex-col justify-between rounded-xl border px-1.5 py-2 text-center transition-all cursor-pointer ${
                  isSelected
                    ? 'border-[#73A3FF] bg-white/14 ring-1 ring-[#73A3FF]/50'
                    : slot.isCurrent
                      ? 'border-[#73A3FF]/60 bg-white/8 hover:bg-white/12'
                      : 'border-white/8 bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.07]'
                }`}
              >
                {slot.isCurrent ? (
                  <span className="mx-auto mb-1 rounded-full bg-cobalt px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-white">
                    Hoje
                  </span>
                ) : (
                  <span className="mb-1 h-[14px]" aria-hidden="true" />
                )}

                {/* Track meter bar */}
                <div className="mx-auto h-2 w-full overflow-hidden rounded-full bg-white/12">
                  {slot.state === 'covered' ? (
                    <div className="h-full w-full rounded-full bg-[#18B88F] transition-all duration-300" />
                  ) : slot.state === 'partial' ? (
                    <div
                      className="h-full rounded-full bg-[#E69D2E] transition-all duration-300"
                      style={{ width: `${Math.round(slot.partialRatio * 100)}%` }}
                    />
                  ) : slot.state === 'overdue' ? (
                    <div className="h-full w-full rounded-full bg-[#E5535E]/90 transition-all duration-300" />
                  ) : null}
                </div>

                <span className="tabular-nums-mono mt-1.5 block text-[11px] font-semibold text-white/90">
                  {slot.month}
                </span>
                <span className="tabular-nums-mono block text-[9px] text-white/45">
                  {slot.yearShort}
                </span>
              </button>
            );
          })}
        </div>

        {/* Interactive detail bar for tapped/selected month */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-2.5 text-xs text-white/75">
          <span className="tabular-nums-mono font-semibold text-white">
            {selectedSlot.month}/20{selectedSlot.yearShort}
          </span>
          <span className="text-right text-white/75">{selectedDescription}</span>
        </div>
      </div>
    </section>
  );
}

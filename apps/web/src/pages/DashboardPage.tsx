import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileImage,
  Loader2,
  Plus,
  Receipt,
  RefreshCw,
  Users,
} from 'lucide-react';
import {
  INITIAL_MONTHLY_SHARE_CENTS,
  formatCurrencyBrl,
} from '@ratify/shared';
import type {
  AppSetting,
  MemberBalance,
  Payment,
  PlanPricing,
} from '@ratify/shared';
import { ClubPassHero } from '../components/ClubPassHero';
import { Layout } from '../components/Layout';
import { PaymentModal } from '../components/PaymentModal';
import { PixCopyCard } from '../components/PixCopyCard';
import { ReceiptModal } from '../components/ReceiptModal';
import { useAuth } from '../context/AuthContext';
import {
  deriveBalanceStatus,
  formatDateBr,
  formatMonthsDecimal,
  formatRelativeDateBr,
  getInitials,
  getStatusLabelPt,
  normalizeMemberBalance,
  normalizePayment,
} from '../lib/format';
import { supabase } from '../lib/supabase';

export function DashboardPage() {
  const { member } = useAuth();
  const [balances, setBalances] = useState<MemberBalance[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [pricing, setPricing] = useState<PlanPricing[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [receiptTarget, setReceiptTarget] = useState<{
    id: string;
    fileName: string | null;
  } | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!supabase || !member) return;
    setError(null);

    try {
      const [balancesRes, paymentsRes, pricingRes, settingsRes] =
        await Promise.all([
          supabase
            .from('member_balances')
            .select('*')
            .eq('is_active', true)
            .order('display_name', { ascending: true }),
          supabase
            .from('payments')
            .select('*')
            .eq('member_id', member.id)
            .order('paid_at', { ascending: false })
            .order('created_at', { ascending: false }),
          supabase
            .from('plan_pricing')
            .select('*')
            .order('effective_from', { ascending: false }),
          supabase.from('app_settings').select('key, value, updated_at'),
        ]);

      if (balancesRes.error) throw balancesRes.error;
      if (paymentsRes.error) throw paymentsRes.error;
      if (pricingRes.error) throw pricingRes.error;
      if (settingsRes.error) throw settingsRes.error;

      setBalances(
        (balancesRes.data ?? []).map((row) =>
          normalizeMemberBalance(row as Record<string, unknown>),
        ),
      );
      setPayments(
        (paymentsRes.data ?? []).map((row) =>
          normalizePayment(row as Record<string, unknown>),
        ),
      );
      setPricing(
        ((pricingRes.data ?? []) as PlanPricing[]).map((row) => ({
          ...row,
          monthly_share_cents: Number(row.monthly_share_cents),
          total_plan_cents: Number(row.total_plan_cents),
          slots_count: Number(row.slots_count),
        })),
      );

      const settingsMap: Record<string, string> = {};
      for (const row of (settingsRes.data ?? []) as AppSetting[]) {
        settingsMap[row.key] = row.value;
      }
      setSettings(settingsMap);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar os dados do painel.',
      );
    } finally {
      setLoading(false);
    }
  }, [member]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const myBalance = useMemo(
    () => balances.find((b) => b.member_id === member?.id) ?? null,
    [balances, member?.id],
  );

  const currentShareCents =
    pricing[0]?.monthly_share_cents ?? INITIAL_MONTHLY_SHARE_CENTS;

  const groupName = settings.group_name || 'Spotify Família';

  function handlePaymentCreated() {
    setSuccessToast('Pagamento registrado e creditado no seu saldo.');
    window.setTimeout(() => setSuccessToast(null), 5000);
    void loadDashboard();
  }

  return (
    <Layout groupName={groupName}>
      {successToast ? (
        <div
          role="status"
          className="mb-5 flex items-center gap-2.5 rounded-2xl border border-credit/30 bg-credit/10 px-4 py-3 text-sm font-semibold text-credit"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successToast}</span>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-overdue/30 bg-overdue/8 px-4 py-3 text-sm text-overdue"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadDashboard();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-overdue/30 bg-surface px-3 py-1 text-xs font-bold text-overdue hover:bg-overdue/5 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Tentar novamente
          </button>
        </div>
      ) : null}

      {loading ? (
        <div className="flex min-h-[360px] flex-col items-center justify-center gap-3 text-ink-muted">
          <Loader2 className="h-7 w-7 animate-spin text-cobalt" />
          <p className="text-sm font-medium">Carregando seu saldo...</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Hero: Signature Club Pass + PIX Copy Card */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <ClubPassHero
                memberName={member?.display_name ?? ''}
                groupName={groupName}
                balance={myBalance}
                currentShareCents={currentShareCents}
                onOpenPaymentModal={() => setPaymentModalOpen(true)}
              />
            </div>

            <PixCopyCard
              pixKey={settings.pix_key || ''}
              pixHolder={settings.pix_holder || ''}
              dueDay={settings.due_day || ''}
            />
          </div>

          {/* Lower Content: Payment History + Group Overview */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Payment History */}
            <section
              aria-labelledby="history-heading"
              className="rounded-3xl border border-line bg-surface p-5 shadow-xs sm:p-6 lg:col-span-2"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2
                    id="history-heading"
                    className="text-lg font-extrabold text-ink"
                  >
                    Seus pagamentos
                  </h2>
                  <p className="text-xs text-ink-muted">
                    {payments.length}{' '}
                    {payments.length === 1
                      ? 'lançamento registrado'
                      : 'lançamentos registrados'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setPaymentModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-canvas px-3 py-2 text-xs font-bold text-ink transition-colors hover:border-cobalt hover:text-cobalt cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Novo PIX</span>
                </button>
              </div>

              {payments.length === 0 ? (
                <div className="mt-5 flex flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-canvas/60 px-6 py-10 text-center">
                  <Receipt className="h-9 w-9 text-ink-muted/70" />
                  <p className="mt-3 text-sm font-bold text-ink">
                    Nenhum pagamento registrado ainda
                  </p>
                  <p className="mt-1 max-w-xs text-xs text-ink-muted">
                    Envie seu primeiro comprovante PIX para creditar seus meses
                    no plano.
                  </p>
                  <button
                    type="button"
                    onClick={() => setPaymentModalOpen(true)}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-cobalt px-4 py-2.5 text-xs font-bold text-white hover:bg-cobalt-hover cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Registrar pagamento
                  </button>
                </div>
              ) : (
                <ul className="mt-4 divide-y divide-line">
                  {payments.map((payment) => {
                    const isReverted = payment.status === 'reverted';
                    return (
                      <li
                        key={payment.id}
                        className="flex flex-col justify-between gap-3 py-4 first:pt-2 last:pb-0 sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`tabular-nums-mono text-base font-bold ${
                                isReverted
                                  ? 'text-ink-muted line-through'
                                  : 'text-ink'
                              }`}
                            >
                              {formatCurrencyBrl(payment.amount_cents)}
                            </span>
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                isReverted
                                  ? 'bg-overdue/10 text-overdue'
                                  : 'bg-credit/12 text-credit'
                              }`}
                            >
                              {isReverted ? 'Estornado' : 'Confirmado'}
                            </span>
                            {!isReverted ? (
                              <span className="tabular-nums-mono rounded-md bg-canvas px-2 py-0.5 text-xs font-semibold text-ink-muted">
                                +{formatMonthsDecimal(payment.months_credited)}{' '}
                                {payment.months_credited === 1 ? 'mês' : 'meses'}
                              </span>
                            ) : null}
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
                            <span className="tabular-nums-mono">
                              {formatDateBr(payment.paid_at)}
                            </span>
                            <span>•</span>
                            <span>{formatRelativeDateBr(payment.paid_at)}</span>
                            {payment.notes ? (
                              <>
                                <span>•</span>
                                <span className="truncate text-ink">
                                  {payment.notes}
                                </span>
                              </>
                            ) : null}
                          </div>

                          {isReverted && payment.reverted_reason ? (
                            <p className="mt-1.5 rounded-lg bg-overdue/6 px-2.5 py-1 text-xs font-medium text-overdue">
                              Motivo do estorno: {payment.reverted_reason}
                            </p>
                          ) : null}
                        </div>

                        {payment.receipt_drive_file_id ? (
                          <button
                            type="button"
                            onClick={() =>
                              setReceiptTarget({
                                id: payment.id,
                                fileName: payment.receipt_file_name,
                              })
                            }
                            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:border-cobalt hover:text-cobalt cursor-pointer"
                          >
                            <FileImage className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Ver comprovante</span>
                          </button>
                        ) : (
                          <span className="text-xs text-ink-muted/70">
                            Sem anexo
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Group Overview */}
            <section
              aria-labelledby="group-heading"
              className="rounded-3xl border border-line bg-surface p-5 shadow-xs sm:p-6"
            >
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-cobalt" aria-hidden="true" />
                <h2
                  id="group-heading"
                  className="text-lg font-extrabold text-ink"
                >
                  Turma no plano
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-ink-muted">
                Situação geral dos participantes ativos
              </p>

              <ul className="mt-4 space-y-2.5">
                {balances.map((item) => {
                  const status = deriveBalanceStatus(item.credit_balance_months);
                  const isMe = item.member_id === member?.id;
                  const badgeClass =
                    status === 'ahead'
                      ? 'bg-credit/12 text-credit'
                      : status === 'overdue'
                        ? 'bg-overdue/10 text-overdue'
                        : 'bg-cobalt/10 text-cobalt';

                  return (
                    <li
                      key={item.member_id}
                      className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 ${
                        isMe
                          ? 'border-cobalt/35 bg-cobalt/[0.04]'
                          : 'border-line/80 bg-canvas/50'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            isMe
                              ? 'bg-cobalt text-white'
                              : 'bg-pass/10 text-pass'
                          }`}
                        >
                          {getInitials(item.display_name)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-ink">
                            {item.display_name}
                            {isMe ? (
                              <span className="ml-1.5 text-[11px] font-bold text-cobalt">
                                (você)
                              </span>
                            ) : null}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${badgeClass}`}
                      >
                        {getStatusLabelPt(status)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        </div>
      )}

      <PaymentModal
        open={paymentModalOpen}
        balance={myBalance}
        pricingHistory={pricing}
        currentShareCents={currentShareCents}
        onClose={() => setPaymentModalOpen(false)}
        onSuccess={handlePaymentCreated}
      />

      <ReceiptModal
        paymentId={receiptTarget?.id ?? null}
        fileName={receiptTarget?.fileName ?? null}
        onClose={() => setReceiptTarget(null)}
      />
    </Layout>
  );
}

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileImage,
  FileSpreadsheet,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Save,
  Send,
  Settings,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  INITIAL_MONTHLY_SHARE_CENTS,
  formatCurrencyBrl,
} from '@ratify/shared';
import type {
  AppSetting,
  Member,
  MemberBalance,
  MemberRole,
  Payment,
  PlanInvoice,
  PlanPricing,
} from '@ratify/shared';
import { AdminInvoicesTab } from '../components/admin/AdminInvoicesTab';
import { AdminStatementImport } from '../components/admin/AdminStatementImport';
import { Layout } from '../components/Layout';
import { ReceiptModal } from '../components/ReceiptModal';
import { updatePayment } from '../lib/api';
import {
  centsToInputValue,
  deriveBalanceStatus,
  formatBalanceHeadline,
  formatDateBr,
  formatMonthShort,
  formatMonthsDecimal,
  getCurrentMonthIso,
  getStatusLabelPt,
  getTodayIso,
  normalizeMemberBalance,
  normalizePayment,
  parseBrlToCents,
} from '../lib/format';
import { supabase } from '../lib/supabase';

type AdminTab = 'overview' | 'payments' | 'invoices' | 'members' | 'pricing' | 'import';

interface MemberFormState {
  id: string | null;
  display_name: string;
  email: string;
  joined_month: string;
  pix_aliases: string;
  is_active: boolean;
  role: MemberRole;
}

const EMPTY_MEMBER_FORM: MemberFormState = {
  id: null,
  display_name: '',
  email: '',
  joined_month: getCurrentMonthIso().slice(0, 7),
  pix_aliases: '',
  is_active: true,
  role: 'member',
};

export function AdminPage() {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [balances, setBalances] = useState<MemberBalance[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [invoices, setInvoices] = useState<PlanInvoice[]>([]);
  const [pricing, setPricing] = useState<PlanPricing[]>([]);
  const [settingsForm, setSettingsForm] = useState({
    group_name: '',
    pix_key: '',
    pix_holder: '',
    due_day: '',
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Payment filters
  const [filterMemberId, setFilterMemberId] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'confirmed' | 'reverted'>('all');

  // Modals
  const [receiptTarget, setReceiptTarget] = useState<{
    id: string;
    kind?: 'payment' | 'invoice';
    fileName: string | null;
    driveUrl: string | null;
  } | null>(null);
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [revertingPayment, setRevertingPayment] = useState<Payment | null>(null);
  const [revertReason, setRevertReason] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  // Member form
  const [memberForm, setMemberForm] = useState<MemberFormState>(EMPTY_MEMBER_FORM);
  const [savingMember, setSavingMember] = useState(false);

  // Pricing form
  const [pricingForm, setPricingForm] = useState({
    effective_from: getTodayIso(),
    monthly_share: centsToInputValue(INITIAL_MONTHLY_SHARE_CENTS),
    total_plan: centsToInputValue(INITIAL_MONTHLY_SHARE_CENTS * 6),
    slots_count: '6',
    notes: '',
  });
  const [savingPricing, setSavingPricing] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 4500);
  }, []);

  const loadAdminData = useCallback(async () => {
    if (!supabase) return;
    setError(null);

    try {
      const [balancesRes, membersRes, paymentsRes, invoicesRes, pricingRes, settingsRes] =
        await Promise.all([
          supabase
            .from('member_balances')
            .select('*')
            .order('display_name', { ascending: true }),
          supabase
            .from('members')
            .select('*')
            .order('display_name', { ascending: true }),
          supabase
            .from('payments')
            .select('*')
            .order('paid_at', { ascending: false })
            .order('created_at', { ascending: false })
            .limit(200),
          supabase
            .from('plan_invoices')
            .select('*')
            .order('billing_month', { ascending: false })
            .limit(24),
          supabase
            .from('plan_pricing')
            .select('*')
            .order('effective_from', { ascending: false }),
          supabase.from('app_settings').select('key, value, updated_at'),
        ]);

      if (balancesRes.error) throw balancesRes.error;
      if (membersRes.error) throw membersRes.error;
      if (paymentsRes.error) throw paymentsRes.error;
      if (invoicesRes.error) throw invoicesRes.error;
      if (pricingRes.error) throw pricingRes.error;
      if (settingsRes.error) throw settingsRes.error;

      setBalances(
        (balancesRes.data ?? []).map((r) =>
          normalizeMemberBalance(r as Record<string, unknown>),
        ),
      );
      setMembers((membersRes.data ?? []) as Member[]);
      setPayments(
        (paymentsRes.data ?? []).map((r) =>
          normalizePayment(r as Record<string, unknown>),
        ),
      );
      setInvoices(
        ((invoicesRes.data ?? []) as PlanInvoice[]).map((inv) => ({
          ...inv,
          amount_cents: Number(inv.amount_cents),
          notified_emails: Array.isArray(inv.notified_emails)
            ? inv.notified_emails
            : [],
        })),
      );

      const normalizedPricing = ((pricingRes.data ?? []) as PlanPricing[]).map(
        (row) => ({
          ...row,
          monthly_share_cents: Number(row.monthly_share_cents),
          total_plan_cents: Number(row.total_plan_cents),
          slots_count: Number(row.slots_count),
        }),
      );
      setPricing(normalizedPricing);

      const latestPricing = normalizedPricing[0];
      if (latestPricing) {
        setPricingForm((prev) => ({
          ...prev,
          monthly_share: centsToInputValue(latestPricing.monthly_share_cents),
          total_plan: centsToInputValue(latestPricing.total_plan_cents),
          slots_count: String(latestPricing.slots_count),
        }));
      }

      const map: Record<string, string> = {};
      for (const s of (settingsRes.data ?? []) as AppSetting[]) {
        map[s.key] = s.value;
      }
      setSettingsForm({
        group_name: map.group_name ?? '',
        pix_key: map.pix_key ?? '',
        pix_holder: map.pix_holder ?? '',
        due_day: map.due_day ?? '',
      });
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar os dados administrativos.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const memberNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of members) map.set(m.id, m.display_name);
    return map;
  }, [members]);

  const filteredPayments = useMemo(() => {
    return payments.filter((p) => {
      if (filterMemberId !== 'all' && p.member_id !== filterMemberId) {
        return false;
      }
      if (filterStatus !== 'all' && p.status !== filterStatus) {
        return false;
      }
      return true;
    });
  }, [payments, filterMemberId, filterStatus]);

  const totalCollectedCents = useMemo(
    () => balances.reduce((acc, b) => acc + b.total_paid_cents, 0),
    [balances],
  );

  const latestPricing = pricing[0];
  const monthlyPlanCostCents =
    latestPricing?.total_plan_cents ?? INITIAL_MONTHLY_SHARE_CENTS * 6;
  const activeCount = balances.filter((b) => b.is_active).length;

  function openEditPayment(payment: Payment) {
    setEditingPayment(payment);
    setEditAmount(centsToInputValue(payment.amount_cents));
    setEditDate(payment.paid_at);
    setEditNotes(payment.notes ?? '');
  }

  async function handleSavePaymentEdit(event: FormEvent) {
    event.preventDefault();
    if (!editingPayment) return;
    const cents = parseBrlToCents(editAmount);
    if (!cents) {
      setError('Informe um valor válido em reais.');
      return;
    }

    setActionBusy(true);
    setError(null);
    try {
      await updatePayment(editingPayment.id, {
        amount_cents: cents,
        paid_at: editDate,
        notes: editNotes.trim() || null,
      });
      setEditingPayment(null);
      showToast('Lançamento atualizado e créditos recalculados.');
      await loadAdminData();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Falha ao atualizar lançamento.',
      );
    } finally {
      setActionBusy(false);
    }
  }

  async function handleConfirmRevert(event: FormEvent) {
    event.preventDefault();
    if (!revertingPayment) return;
    const reason = revertReason.trim();
    if (!reason) {
      setError('Informe o motivo do estorno.');
      return;
    }

    setActionBusy(true);
    setError(null);
    try {
      await updatePayment(revertingPayment.id, {
        status: 'reverted',
        reverted_reason: reason,
      });
      setRevertingPayment(null);
      setRevertReason('');
      showToast('Lançamento estornado com sucesso.');
      await loadAdminData();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Falha ao estornar lançamento.',
      );
    } finally {
      setActionBusy(false);
    }
  }

  function startEditMember(m: Member) {
    setMemberForm({
      id: m.id,
      display_name: m.display_name,
      email: m.email,
      joined_month: m.joined_month.slice(0, 7),
      pix_aliases: (m.pix_aliases ?? []).join(', '),
      is_active: m.is_active,
      role: m.role,
    });
  }

  async function handleSaveMember(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setSavingMember(true);
    setError(null);

    try {
      const aliases = memberForm.pix_aliases
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean);

      const payload = {
        display_name: memberForm.display_name.trim(),
        email: memberForm.email.trim().toLowerCase(),
        joined_month: `${memberForm.joined_month}-01`,
        pix_aliases: aliases,
        is_active: memberForm.is_active,
        role: memberForm.role,
      };

      if (memberForm.id) {
        const { error: updateErr } = await supabase
          .from('members')
          .update(payload)
          .eq('id', memberForm.id);
        if (updateErr) throw updateErr;
        showToast('Participante atualizado.');
      } else {
        const { error: insertErr } = await supabase
          .from('members')
          .insert(payload);
        if (insertErr) throw insertErr;
        showToast('Participante adicionado ao grupo.');
      }

      setMemberForm(EMPTY_MEMBER_FORM);
      await loadAdminData();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Falha ao salvar participante.',
      );
    } finally {
      setSavingMember(false);
    }
  }

  async function handleAddPricing(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;

    const monthlyShareCents = parseBrlToCents(pricingForm.monthly_share);
    const totalPlanCents = parseBrlToCents(pricingForm.total_plan);
    const slotsCount = Number.parseInt(pricingForm.slots_count, 10);

    if (!monthlyShareCents || !totalPlanCents || !Number.isInteger(slotsCount) || slotsCount <= 0) {
      setError('Preencha valores válidos para cota mensal, total do plano e vagas.');
      return;
    }

    setSavingPricing(true);
    setError(null);
    try {
      const { error: insertErr } = await supabase.from('plan_pricing').insert({
        effective_from: pricingForm.effective_from,
        monthly_share_cents: monthlyShareCents,
        total_plan_cents: totalPlanCents,
        slots_count: slotsCount,
        notes: pricingForm.notes.trim() || null,
      });
      if (insertErr) throw insertErr;

      setPricingForm((prev) => ({ ...prev, notes: '' }));
      showToast('Nova vigência de preço registrada.');
      await loadAdminData();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Falha ao registrar nova vigência.',
      );
    } finally {
      setSavingPricing(false);
    }
  }

  async function handleSaveSettings(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setSavingSettings(true);
    setError(null);

    try {
      const entries = [
        { key: 'group_name', value: settingsForm.group_name.trim() },
        { key: 'pix_key', value: settingsForm.pix_key.trim() },
        { key: 'pix_holder', value: settingsForm.pix_holder.trim() },
        { key: 'due_day', value: settingsForm.due_day.trim() },
      ];
      const { error: upsertErr } = await supabase
        .from('app_settings')
        .upsert(entries, { onConflict: 'key' });
      if (upsertErr) throw upsertErr;

      showToast('Configurações do grupo e PIX atualizadas.');
      await loadAdminData();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Falha ao salvar configurações.',
      );
    } finally {
      setSavingSettings(false);
    }
  }

  const tabs: Array<{ id: AdminTab; label: string; icon: typeof Wallet }> = [
    { id: 'overview', label: 'Resumo do grupo', icon: Wallet },
    { id: 'payments', label: 'Pagamentos', icon: Receipt },
    { id: 'invoices', label: 'Faturas Spotify', icon: Send },
    { id: 'members', label: 'Participantes', icon: Users },
    { id: 'pricing', label: 'Preço e PIX', icon: Settings },
    { id: 'import', label: 'Importar extrato', icon: FileSpreadsheet },
  ];

  return (
    <Layout groupName={settingsForm.group_name || 'Administração'}>
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-cobalt">
              Área administrativa
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-ink sm:text-3xl">
              Gestão do clube
            </h1>
          </div>

          <div
            role="tablist"
            aria-label="Seções administrativas"
            className="flex flex-wrap gap-1.5 rounded-2xl border border-line bg-surface p-1.5 shadow-2xs"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-pass text-white shadow-xs'
                      : 'text-ink-muted hover:bg-canvas hover:text-ink'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {toast ? (
          <div
            role="status"
            className="flex items-center gap-2 rounded-2xl border border-credit/30 bg-credit/10 px-4 py-3 text-sm font-semibold text-credit"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{toast}</span>
          </div>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-2xl border border-overdue/30 bg-overdue/8 px-4 py-3 text-sm font-medium text-overdue"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        {loading ? (
          <div className="flex min-h-[280px] flex-col items-center justify-center gap-3 text-ink-muted">
            <Loader2 className="h-7 w-7 animate-spin text-cobalt" />
            <p className="text-sm font-medium">Carregando dados do grupo...</p>
          </div>
        ) : null}

        {/* TAB 1: GROUP OVERVIEW */}
        {!loading && activeTab === 'overview' ? (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-3xl border border-line bg-surface p-5 shadow-xs">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Total arrecadado
                </p>
                <p className="tabular-nums-mono mt-2 text-2xl font-extrabold text-ink">
                  {formatCurrencyBrl(totalCollectedCents)}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  Soma de pagamentos confirmados
                </p>
              </div>

              <div className="rounded-3xl border border-line bg-surface p-5 shadow-xs">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Custo mensal do plano
                </p>
                <p className="tabular-nums-mono mt-2 text-2xl font-extrabold text-ink">
                  {formatCurrencyBrl(monthlyPlanCostCents)}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  Cota atual:{' '}
                  {formatCurrencyBrl(
                    latestPricing?.monthly_share_cents ??
                      INITIAL_MONTHLY_SHARE_CENTS,
                  )}{' '}
                  ({latestPricing?.slots_count ?? 6} vagas)
                </p>
              </div>

              <div className="rounded-3xl border border-line bg-surface p-5 shadow-xs">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Participantes ativos
                </p>
                <p className="tabular-nums-mono mt-2 text-2xl font-extrabold text-ink">
                  {activeCount} / {balances.length}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  {
                    balances.filter(
                      (b) =>
                        b.is_active &&
                        deriveBalanceStatus(b.credit_balance_months) ===
                          'overdue',
                    ).length
                  }{' '}
                  com pendência no momento
                </p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-3xl border border-line bg-surface shadow-xs">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line bg-canvas/70 text-[11px] uppercase tracking-wider text-ink-muted">
                    <th className="px-5 py-3.5 font-bold">Participante</th>
                    <th className="px-4 py-3.5 font-bold">Situação</th>
                    <th className="px-4 py-3.5 font-bold">Saldo</th>
                    <th className="px-4 py-3.5 font-bold">Pago até</th>
                    <th className="px-4 py-3.5 font-bold">Total pago</th>
                    <th className="px-5 py-3.5 font-bold">Último PIX</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {balances.map((b) => {
                    const status = deriveBalanceStatus(b.credit_balance_months);
                    const badgeClass =
                      status === 'ahead'
                        ? 'bg-credit/12 text-credit'
                        : status === 'overdue'
                          ? 'bg-overdue/10 text-overdue'
                          : 'bg-cobalt/10 text-cobalt';

                    return (
                      <tr key={b.member_id} className={!b.is_active ? 'opacity-55' : ''}>
                        <td className="px-5 py-3.5">
                          <p className="font-bold text-ink">{b.display_name}</p>
                          <p className="text-xs text-ink-muted">{b.email}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${badgeClass}`}
                          >
                            {getStatusLabelPt(status)}
                          </span>
                        </td>
                        <td className="tabular-nums-mono px-4 py-3.5 font-semibold text-ink">
                          {formatBalanceHeadline(
                            b.full_months_balance,
                            b.credit_balance_months,
                          )}
                          {b.residual_cents !== 0 ? (
                            <span className="ml-1.5 text-xs text-analog">
                              ({b.residual_cents > 0 ? '+' : ''}
                              {formatCurrencyBrl(b.residual_cents)})
                            </span>
                          ) : null}
                        </td>
                        <td className="tabular-nums-mono px-4 py-3.5 text-ink">
                          {formatMonthShort(b.paid_until_month)}
                        </td>
                        <td className="tabular-nums-mono px-4 py-3.5 font-semibold text-ink">
                          {formatCurrencyBrl(b.total_paid_cents)}
                        </td>
                        <td className="tabular-nums-mono px-5 py-3.5 text-xs text-ink-muted">
                          {formatDateBr(b.last_payment_at)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {/* TAB 2: PAYMENTS */}
        {!loading && activeTab === 'payments' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-2xs">
              <select
                value={filterMemberId}
                onChange={(e) => setFilterMemberId(e.target.value)}
                aria-label="Filtrar por participante"
                className="rounded-xl border border-line bg-canvas px-3 py-2 text-xs font-semibold text-ink focus:border-cobalt focus:outline-none"
              >
                <option value="all">Todos os participantes</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name}
                  </option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={(e) =>
                  setFilterStatus(
                    e.target.value as 'all' | 'confirmed' | 'reverted',
                  )
                }
                aria-label="Filtrar por status"
                className="rounded-xl border border-line bg-canvas px-3 py-2 text-xs font-semibold text-ink focus:border-cobalt focus:outline-none"
              >
                <option value="all">Todos os status</option>
                <option value="confirmed">Confirmados</option>
                <option value="reverted">Estornados</option>
              </select>

              <span className="ml-auto text-xs font-medium text-ink-muted">
                {filteredPayments.length} registro(s)
              </span>
            </div>

            <div className="overflow-x-auto rounded-3xl border border-line bg-surface shadow-xs">
              <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line bg-canvas/70 text-[11px] uppercase tracking-wider text-ink-muted">
                    <th className="px-5 py-3.5 font-bold">Data</th>
                    <th className="px-4 py-3.5 font-bold">Participante</th>
                    <th className="px-4 py-3.5 font-bold">Valor / Créditos</th>
                    <th className="px-4 py-3.5 font-bold">Status</th>
                    <th className="px-5 py-3.5 text-right font-bold">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filteredPayments.map((p) => {
                    const isReverted = p.status === 'reverted';
                    return (
                      <tr key={p.id}>
                        <td className="tabular-nums-mono px-5 py-3.5 text-xs font-semibold text-ink">
                          {formatDateBr(p.paid_at)}
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-bold text-ink">
                            {memberNameById.get(p.member_id) ?? '—'}
                          </p>
                          {p.notes ? (
                            <p className="text-xs text-ink-muted">{p.notes}</p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`tabular-nums-mono font-bold ${
                              isReverted ? 'text-ink-muted line-through' : 'text-ink'
                            }`}
                          >
                            {formatCurrencyBrl(p.amount_cents)}
                          </span>
                          <span className="tabular-nums-mono ml-2 text-xs text-ink-muted">
                            ({formatMonthsDecimal(p.months_credited)} m)
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                              isReverted
                                ? 'bg-overdue/10 text-overdue'
                                : 'bg-credit/12 text-credit'
                            }`}
                          >
                            {isReverted ? 'Estornado' : 'Confirmado'}
                          </span>
                          {isReverted && p.reverted_reason ? (
                            <p className="mt-1 max-w-[200px] truncate text-[11px] text-overdue">
                              {p.reverted_reason}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center justify-end gap-1.5">
                            {p.receipt_drive_file_id ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setReceiptTarget({
                                    id: p.id,
                                    fileName: p.receipt_file_name,
                                    driveUrl: p.receipt_drive_url,
                                  })
                                }
                                title="Ver comprovante"
                                className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-cobalt hover:text-cobalt cursor-pointer"
                              >
                                <FileImage className="h-3.5 w-3.5" />
                                <span>Recibo</span>
                              </button>
                            ) : null}
                            {p.receipt_drive_url ? (
                              <a
                                href={p.receipt_drive_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Abrir no Google Drive"
                                className="inline-flex items-center rounded-lg border border-line bg-surface p-1.5 text-ink-muted hover:border-cobalt hover:text-cobalt"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => openEditPayment(p)}
                              className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-cobalt hover:text-cobalt cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Editar</span>
                            </button>
                            {!isReverted ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setRevertingPayment(p);
                                  setRevertReason('');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-overdue/30 bg-overdue/5 px-2.5 py-1.5 text-xs font-semibold text-overdue hover:bg-overdue/12 cursor-pointer"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                <span>Estornar</span>
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {/* TAB 3: MEMBERS */}
        {!loading && activeTab === 'members' ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <form
              onSubmit={(e) => void handleSaveMember(e)}
              className="space-y-4 rounded-3xl border border-line bg-surface p-5 shadow-xs sm:p-6"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold text-ink">
                  {memberForm.id ? 'Editar participante' : 'Novo participante'}
                </h2>
                {memberForm.id ? (
                  <button
                    type="button"
                    onClick={() => setMemberForm(EMPTY_MEMBER_FORM)}
                    className="text-xs font-semibold text-cobalt hover:underline cursor-pointer"
                  >
                    Limpar
                  </button>
                ) : null}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-ink-muted">
                  Nome exibido
                </label>
                <input
                  type="text"
                  required
                  value={memberForm.display_name}
                  onChange={(e) =>
                    setMemberForm((f) => ({ ...f, display_name: e.target.value }))
                  }
                  placeholder="Ex: Ana Costa"
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-cobalt focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-ink-muted">
                  E-mail (para login)
                </label>
                <input
                  type="email"
                  required
                  value={memberForm.email}
                  onChange={(e) =>
                    setMemberForm((f) => ({ ...f, email: e.target.value }))
                  }
                  placeholder="ana@exemplo.com"
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-cobalt focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink-muted">
                    Mês de entrada
                  </label>
                  <input
                    type="month"
                    required
                    value={memberForm.joined_month}
                    onChange={(e) =>
                      setMemberForm((f) => ({
                        ...f,
                        joined_month: e.target.value,
                      }))
                    }
                    className="tabular-nums-mono w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-cobalt focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink-muted">
                    Papel
                  </label>
                  <select
                    value={memberForm.role}
                    onChange={(e) =>
                      setMemberForm((f) => ({
                        ...f,
                        role: e.target.value as MemberRole,
                      }))
                    }
                    className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-cobalt focus:outline-none"
                  >
                    <option value="member">Participante</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-ink-muted">
                  Nomes no PIX (separados por vírgula)
                </label>
                <input
                  type="text"
                  value={memberForm.pix_aliases}
                  onChange={(e) =>
                    setMemberForm((f) => ({ ...f, pix_aliases: e.target.value }))
                  }
                  placeholder="ANA C SILVA, ANA COSTA"
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-cobalt focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-sm font-medium text-ink">
                <input
                  type="checkbox"
                  checked={memberForm.is_active}
                  onChange={(e) =>
                    setMemberForm((f) => ({ ...f, is_active: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-line accent-cobalt"
                />
                <span>Participante ativo no plano</span>
              </label>

              <button
                type="submit"
                disabled={savingMember}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-cobalt px-4 py-2.5 text-sm font-bold text-white hover:bg-cobalt-hover disabled:opacity-50 cursor-pointer"
              >
                {savingMember ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : memberForm.id ? (
                  <Save className="h-4 w-4" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                <span>
                  {memberForm.id ? 'Salvar alterações' : 'Adicionar participante'}
                </span>
              </button>
            </form>

            <div className="space-y-3 lg:col-span-2">
              {members.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3.5 shadow-2xs"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-ink">{m.display_name}</span>
                      {m.role === 'admin' ? (
                        <span className="rounded-full bg-pass px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                          Admin
                        </span>
                      ) : null}
                      {!m.is_active ? (
                        <span className="rounded-full bg-canvas px-2 py-0.5 text-[10px] font-bold text-ink-muted">
                          Inativo
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-ink-muted">
                      {m.email} • Entrada: {formatMonthShort(m.joined_month)}
                    </p>
                    {m.pix_aliases?.length ? (
                      <p className="tabular-nums-mono mt-1 text-[11px] text-ink-muted">
                        Aliases PIX: {m.pix_aliases.join(', ')}
                      </p>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    onClick={() => startEditMember(m)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-canvas px-3 py-1.5 text-xs font-bold text-ink hover:border-cobalt hover:text-cobalt cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Editar</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* TAB 4: PRICING & PIX SETTINGS */}
        {!loading && activeTab === 'pricing' ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <form
              onSubmit={(e) => void handleAddPricing(e)}
              className="space-y-4 rounded-3xl border border-line bg-surface p-5 shadow-xs sm:p-6"
            >
              <div>
                <h2 className="text-base font-extrabold text-ink">
                  Nova vigência de preço
                </h2>
                <p className="text-xs text-ink-muted">
                  Reajustes criam uma nova faixa de vigência sem alterar cálculos
                  históricos.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink-muted">
                    Vigência a partir de
                  </label>
                  <input
                    type="date"
                    required
                    value={pricingForm.effective_from}
                    onChange={(e) =>
                      setPricingForm((p) => ({
                        ...p,
                        effective_from: e.target.value,
                      }))
                    }
                    className="tabular-nums-mono w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-cobalt focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink-muted">
                    Cota mensal (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={pricingForm.monthly_share}
                    onChange={(e) =>
                      setPricingForm((p) => ({
                        ...p,
                        monthly_share: e.target.value,
                      }))
                    }
                    className="tabular-nums-mono w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm font-bold text-ink focus:border-cobalt focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink-muted">
                    Total do plano (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={pricingForm.total_plan}
                    onChange={(e) =>
                      setPricingForm((p) => ({ ...p, total_plan: e.target.value }))
                    }
                    className="tabular-nums-mono w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-cobalt focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink-muted">
                    Número de vagas
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    required
                    value={pricingForm.slots_count}
                    onChange={(e) =>
                      setPricingForm((p) => ({ ...p, slots_count: e.target.value }))
                    }
                    className="tabular-nums-mono w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-cobalt focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-ink-muted">
                  Observação (opcional)
                </label>
                <input
                  type="text"
                  value={pricingForm.notes}
                  onChange={(e) =>
                    setPricingForm((p) => ({ ...p, notes: e.target.value }))
                  }
                  placeholder="Ex: Reajuste anual Spotify"
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-cobalt focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={savingPricing}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-cobalt px-4 py-2.5 text-sm font-bold text-white hover:bg-cobalt-hover disabled:opacity-50 cursor-pointer"
              >
                {savingPricing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                <span>Adicionar vigência</span>
              </button>

              {pricing.length > 0 ? (
                <div className="border-t border-line pt-4">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-ink-muted">
                    Histórico de preços
                  </p>
                  <ul className="space-y-1.5 text-xs">
                    {pricing.map((row) => (
                      <li
                        key={row.id}
                        className="flex items-center justify-between rounded-xl bg-canvas px-3 py-2"
                      >
                        <span className="tabular-nums-mono font-semibold text-ink">
                          {formatDateBr(row.effective_from)}
                        </span>
                        <span className="tabular-nums-mono font-bold text-cobalt">
                          {formatCurrencyBrl(row.monthly_share_cents)}/mês
                        </span>
                        <span className="text-ink-muted">
                          {row.slots_count} vagas
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </form>

            <form
              onSubmit={(e) => void handleSaveSettings(e)}
              className="space-y-4 rounded-3xl border border-line bg-surface p-5 shadow-xs sm:p-6"
            >
              <div>
                <h2 className="text-base font-extrabold text-ink">
                  Dados do grupo e chave PIX
                </h2>
                <p className="text-xs text-ink-muted">
                  Exibidos no cartão de pagamento de todos os participantes.
                </p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-ink-muted">
                  Nome do grupo
                </label>
                <input
                  type="text"
                  required
                  value={settingsForm.group_name}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, group_name: e.target.value }))
                  }
                  placeholder="Spotify Família"
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-cobalt focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-ink-muted">
                  Chave PIX
                </label>
                <input
                  type="text"
                  required
                  value={settingsForm.pix_key}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, pix_key: e.target.value }))
                  }
                  placeholder="chave@email.com ou CPF/telefone"
                  className="tabular-nums-mono w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-cobalt focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink-muted">
                    Titular da conta
                  </label>
                  <input
                    type="text"
                    value={settingsForm.pix_holder}
                    onChange={(e) =>
                      setSettingsForm((s) => ({
                        ...s,
                        pix_holder: e.target.value,
                      }))
                    }
                    placeholder="Nome do titular"
                    className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-cobalt focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink-muted">
                    Dia de vencimento
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={settingsForm.due_day}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, due_day: e.target.value }))
                    }
                    placeholder="10"
                    className="tabular-nums-mono w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-cobalt focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-sm font-bold text-white hover:bg-pass-elevated disabled:opacity-50 cursor-pointer"
              >
                {savingSettings ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                <span>Salvar configurações</span>
              </button>
            </form>
          </div>
        ) : null}

        {/* TAB 2B: SPOTIFY MONTHLY INVOICES */}
        {!loading && activeTab === 'invoices' ? (
          <AdminInvoicesTab
            invoices={invoices}
            defaultTotalCents={pricing[0]?.total_plan_cents ?? 4090}
            onRefresh={loadAdminData}
            onOpenReceipt={(inv) =>
              setReceiptTarget({
                id: inv.id,
                kind: 'invoice',
                fileName: inv.receipt_file_name,
                driveUrl: inv.receipt_drive_url,
              })
            }
          />
        ) : null}

        {/* TAB 5: STATEMENT IMPORT */}
        {!loading && activeTab === 'import' ? (
          <div className="rounded-3xl border border-line bg-surface p-5 shadow-xs sm:p-6">
            <AdminStatementImport
              members={members}
              onImported={() => void loadAdminData()}
            />
          </div>
        ) : null}
      </div>

      {/* Edit Payment Modal */}
      {editingPayment ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-payment-title"
        >
          <form
            onSubmit={(e) => void handleSavePaymentEdit(e)}
            className="w-full max-w-md space-y-4 rounded-3xl border border-line bg-surface p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2
                id="edit-payment-title"
                className="text-lg font-extrabold text-ink"
              >
                Editar lançamento
              </h2>
              <button
                type="button"
                onClick={() => setEditingPayment(null)}
                aria-label="Fechar"
                className="rounded-xl border border-line p-1.5 text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-muted">
                Data do pagamento
              </label>
              <input
                type="date"
                required
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="tabular-nums-mono w-full rounded-xl border border-line px-3 py-2 text-sm text-ink focus:border-cobalt focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-muted">
                Valor (R$)
              </label>
              <input
                type="text"
                inputMode="decimal"
                required
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                className="tabular-nums-mono w-full rounded-xl border border-line px-3 py-2 text-sm font-bold text-ink focus:border-cobalt focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-muted">
                Observação
              </label>
              <input
                type="text"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="w-full rounded-xl border border-line px-3 py-2 text-sm text-ink focus:border-cobalt focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setEditingPayment(null)}
                className="rounded-xl border border-line px-4 py-2 text-xs font-bold text-ink-muted hover:text-ink cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={actionBusy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cobalt px-4 py-2 text-xs font-bold text-white hover:bg-cobalt-hover disabled:opacity-50 cursor-pointer"
              >
                {actionBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                <span>Salvar alterações</span>
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Revert Payment Modal */}
      {revertingPayment ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="revert-payment-title"
        >
          <form
            onSubmit={(e) => void handleConfirmRevert(e)}
            className="w-full max-w-md space-y-4 rounded-3xl border border-line bg-surface p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2
                id="revert-payment-title"
                className="text-lg font-extrabold text-overdue"
              >
                Estornar lançamento
              </h2>
              <button
                type="button"
                onClick={() => setRevertingPayment(null)}
                aria-label="Fechar"
                className="rounded-xl border border-line p-1.5 text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-ink-muted">
              O pagamento de{' '}
              <strong className="tabular-nums-mono text-ink">
                {formatCurrencyBrl(revertingPayment.amount_cents)}
              </strong>{' '}
              permanecerá no histórico como estornado e os meses creditados
              serão removidos do saldo.
            </p>

            <div>
              <label
                htmlFor="revert-reason-input"
                className="mb-1 block text-xs font-semibold text-ink-muted"
              >
                Motivo do estorno (obrigatório)
              </label>
              <input
                id="revert-reason-input"
                type="text"
                required
                placeholder="Ex: Comprovante duplicado"
                value={revertReason}
                onChange={(e) => setRevertReason(e.target.value)}
                className="w-full rounded-xl border border-line px-3 py-2 text-sm text-ink focus:border-overdue focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setRevertingPayment(null)}
                className="rounded-xl border border-line px-4 py-2 text-xs font-bold text-ink-muted hover:text-ink cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={actionBusy || !revertReason.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-overdue px-4 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {actionBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                <span>Estornar lançamento</span>
              </button>
            </div>
          </form>
        </div>
      ) : null}

      <ReceiptModal
        paymentId={receiptTarget?.id ?? null}
        kind={receiptTarget?.kind ?? 'payment'}
        fileName={receiptTarget?.fileName ?? null}
        externalDriveUrl={receiptTarget?.driveUrl ?? null}
        onClose={() => setReceiptTarget(null)}
      />
    </Layout>
  );
}

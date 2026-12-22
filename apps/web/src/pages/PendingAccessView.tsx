import { useState } from 'react';
import { Clock, LogOut, RefreshCw } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { useAuth } from '../context/AuthContext';

export function PendingAccessView() {
  const { user, memberError, refreshMember, signOut } = useAuth();
  const [checking, setChecking] = useState(false);

  async function handleRecheck() {
    setChecking(true);
    try {
      await refreshMember();
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-line bg-surface p-6 shadow-xl shadow-pass/10 sm:p-8">
        <BrandMark subtitle="Acesso pendente" />

        <div className="mt-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-analog/15 text-analog">
          <Clock className="h-6 w-6" aria-hidden="true" />
        </div>

        <h1 className="mt-4 font-display text-2xl font-extrabold text-ink">
          Aguardando vínculo ao grupo
        </h1>

        <p className="mt-2.5 text-sm leading-relaxed text-ink-muted">
          Sua conta ainda não foi vinculada ao grupo. Peça ao administrador para
          cadastrar seu e-mail.
        </p>

        {user?.email ? (
          <div className="mt-4 rounded-xl border border-line bg-canvas px-3.5 py-2.5">
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              E-mail autenticado
            </span>
            <span className="tabular-nums-mono text-sm font-semibold text-ink">
              {user.email}
            </span>
          </div>
        ) : null}

        {memberError ? (
          <p className="mt-3 text-xs font-medium text-overdue">{memberError}</p>
        ) : null}

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleRecheck()}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-cobalt px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-cobalt-hover disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw
              className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Verificar novamente</span>
          </button>

          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink-muted transition-colors hover:bg-canvas hover:text-ink cursor-pointer"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Sair</span>
          </button>
        </div>
      </div>
    </div>
  );
}

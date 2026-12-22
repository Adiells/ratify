import { Wrench } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { missingSupabaseVars } from '../lib/supabase';

export function ConfigScreen() {
  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-lg rounded-3xl border border-line bg-surface p-6 shadow-xl shadow-pass/10 sm:p-8">
        <BrandMark subtitle="Configuração inicial" />

        <div className="mt-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-cobalt/10 text-cobalt">
          <Wrench className="h-6 w-6" aria-hidden="true" />
        </div>

        <h1 className="mt-4 font-display text-2xl font-extrabold text-ink">
          Configure as variáveis do Supabase
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          O Ratify precisa das variáveis de ambiente do frontend para conectar ao
          Supabase Auth e à API. Copie <code className="tabular-nums-mono rounded bg-canvas px-1.5 py-0.5 text-xs text-ink">.env.example</code> para{' '}
          <code className="tabular-nums-mono rounded bg-canvas px-1.5 py-0.5 text-xs text-ink">apps/web/.env</code> e reinicie o servidor Vite.
        </p>

        <div className="mt-4 rounded-2xl border border-line bg-canvas p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
            Variáveis ausentes
          </p>
          <ul className="mt-2 space-y-1.5">
            {missingSupabaseVars.map((name) => (
              <li
                key={name}
                className="tabular-nums-mono text-xs font-semibold text-overdue"
              >
                • {name}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-ink-muted">
            Também defina <code className="tabular-nums-mono font-semibold text-ink">VITE_API_BASE_URL</code> para envio de comprovantes e ações administrativas.
          </p>
        </div>
      </div>
    </div>
  );
}

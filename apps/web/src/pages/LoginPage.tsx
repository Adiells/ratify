import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Loader2, Lock, Mail, ShieldCheck } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { ThemeToggle } from '../components/ThemeToggle';
import { getOAuthRedirectUrl, supabase } from '../lib/supabase';

type AuthMode = 'signin' | 'signup';

export function LoginPage() {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  async function handleGoogleLogin() {
    if (!supabase) return;
    setError(null);
    setInfoMessage(null);
    setOauthLoading(true);
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: getOAuthRedirectUrl(),
        },
      });
      if (oauthError) {
        setError(oauthError.message);
        setOauthLoading(false);
      }
    } catch {
      setError('Não foi possível iniciar o login com Google.');
      setOauthLoading(false);
    }
  }

  async function handleEmailSubmit(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setError(null);
    setInfoMessage(null);
    setLoading(true);

    try {
      const cleanEmail = email.trim().toLowerCase();
      if (mode === 'signin') {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (signInError) {
          setError(
            signInError.message === 'Invalid login credentials'
              ? 'E-mail ou senha incorretos. Confira os dados e tente novamente.'
              : signInError.message,
          );
        }
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            emailRedirectTo: getOAuthRedirectUrl(),
          },
        });
        if (signUpError) {
          setError(signUpError.message);
        } else if (!data.session) {
          setInfoMessage(
            'Conta criada. Verifique sua caixa de entrada para confirmar o e-mail antes de entrar.',
          );
          setMode('signin');
        }
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center px-4 py-8 sm:py-12">
      <div className="fixed right-4 top-4 z-20 sm:right-6 sm:top-6">
        <ThemeToggle compact />
      </div>

      <div className="animate-fade-up grid w-full max-w-4xl overflow-hidden rounded-3xl border border-line bg-surface shadow-2xl shadow-pass/15 lg:grid-cols-12">
        {/* Left Editorial Club Pass Panel */}
        <div className="club-pass-surface relative flex flex-col justify-between p-6 text-white sm:p-8 lg:col-span-6">
          <div>
            <BrandMark inverted subtitle="Plano Família • Controle de créditos" />
            <h1 className="mt-6 font-display text-2xl font-extrabold leading-tight text-white sm:text-3xl">
              Seus créditos em meses, sem planilhas nem cobranças perdidas.
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-white/75">
              Entre com o mesmo e-mail cadastrado pelo administrador do grupo para
              acompanhar sua cobertura, pagar via PIX e enviar seu comprovante em
              segundos.
            </p>
          </div>

          {/* Stylized Track Strip preview */}
          <div className="mt-7 hidden rounded-2xl border border-white/10 bg-[#0D1A33]/75 p-4 lg:block">
            <div className="mb-2.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.14em] text-white/60">
              <span>Exemplo de cobertura</span>
              <span className="text-[#7CF0CE]">+2 meses adiantado</span>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {['Out', 'Nov', 'Dez', 'Jan', 'Fev', 'Mar'].map((m, idx) => (
                <div
                  key={m}
                  className={`rounded-xl border px-1.5 py-2 text-center ${
                    idx === 2
                      ? 'border-[#73A3FF] bg-white/12'
                      : 'border-white/8 bg-white/[0.03]'
                  }`}
                >
                  <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                    {idx <= 4 ? (
                      <div className="h-full w-full rounded-full bg-[#18B88F]" />
                    ) : null}
                  </div>
                  <span className="tabular-nums-mono mt-1.5 block text-[10px] font-semibold text-white/85">
                    {m}
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-[11px] text-white/65">
              <ShieldCheck className="h-3.5 w-3.5 text-[#7CF0CE]" />
              Comprovantes armazenados em pasta privada com acesso restrito.
            </p>
          </div>
        </div>

        {/* Right Auth Card */}
        <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-6">
          <div>
            <button
              type="button"
              disabled={oauthLoading || loading}
              onClick={() => void handleGoogleLogin()}
              className="flex w-full items-center justify-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-sm font-bold text-ink shadow-2xs transition-colors hover:bg-canvas disabled:opacity-60 cursor-pointer"
            >
            {oauthLoading ? (
              <Loader2 className="h-4 w-4 animate-spin text-cobalt" />
            ) : (
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
            )}
            <span>Continuar com Google</span>
          </button>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-line" />
            <span className="text-xs font-medium text-ink-muted">
              ou com e-mail e senha
            </span>
            <div className="h-px flex-1 bg-line" />
          </div>

          {/* Mode tabs */}
          <div
            role="tablist"
            aria-label="Modo de acesso"
            className="mb-5 grid grid-cols-2 rounded-xl border border-line bg-canvas p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              onClick={() => {
                setMode('signin');
                setError(null);
              }}
              className={`rounded-lg py-2 text-xs font-bold transition-colors cursor-pointer ${
                mode === 'signin'
                  ? 'bg-surface text-ink shadow-2xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Entrar
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`rounded-lg py-2 text-xs font-bold transition-colors cursor-pointer ${
                mode === 'signup'
                  ? 'bg-surface text-ink shadow-2xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Criar conta
            </button>
          </div>

          {error ? (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-xl border border-overdue/30 bg-overdue/8 px-3.5 py-2.5 text-xs font-medium text-overdue"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          {infoMessage ? (
            <div
              role="status"
              className="mb-4 flex items-start gap-2 rounded-xl border border-credit/30 bg-credit/8 px-3.5 py-2.5 text-xs font-medium text-credit"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{infoMessage}</span>
            </div>
          ) : null}

          <form onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-4">
            <div>
              <label
                htmlFor="auth-email"
                className="mb-1.5 block text-xs font-semibold text-ink-muted"
              >
                E-mail
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="voce@exemplo.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-line bg-surface py-2.5 pl-10 pr-3.5 text-sm text-ink focus:border-cobalt focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="mb-1.5 block text-xs font-semibold text-ink-muted"
              >
                Senha
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  id="auth-password"
                  type="password"
                  autoComplete={
                    mode === 'signin' ? 'current-password' : 'new-password'
                  }
                  required
                  minLength={6}
                  placeholder="Mínimo 6 caracteres"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-line bg-surface py-2.5 pl-10 pr-3.5 text-sm text-ink focus:border-cobalt focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || oauthLoading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-cobalt px-4 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-cobalt-hover disabled:opacity-60 cursor-pointer"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : null}
              <span>{mode === 'signin' ? 'Entrar na conta' : 'Criar conta'}</span>
            </button>
          </form>
          </div>

          <div className="mt-6 flex items-center justify-center gap-4 border-t border-line pt-4 text-xs text-ink-muted">
            <Link to="/privacidade" className="transition-colors hover:text-ink">
              Política de Privacidade
            </Link>
            <span aria-hidden="true">·</span>
            <Link to="/termos" className="transition-colors hover:text-ink">
              Termos de Uso
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

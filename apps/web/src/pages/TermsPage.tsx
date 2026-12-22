import { Link } from 'react-router-dom';
import { ArrowLeft, FileCheck2 } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { ThemeToggle } from '../components/ThemeToggle';

export function TermsPage() {
  return (
    <div className="min-h-dvh flex flex-col">
      <header className="border-b border-line bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link to="/">
            <BrandMark subtitle="Termos de Uso" />
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle compact />
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-cobalt/40 hover:text-cobalt"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Voltar ao app</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <article className="animate-fade-up rounded-3xl border border-line bg-surface p-6 shadow-xs sm:p-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-cobalt/30 bg-cobalt/10 px-3 py-1 text-xs font-semibold text-cobalt">
            <FileCheck2 className="h-3.5 w-3.5" />
            <span>Regras do Clube</span>
          </div>

          <h1 className="mt-4 font-display text-2xl font-extrabold text-ink sm:text-3xl">
            Termos de Uso — Ratify
          </h1>
          <p className="mt-2 text-sm text-ink-muted">
            Última atualização: Dezembro de 2026
          </p>

          <div className="mt-6 space-y-5 text-sm leading-relaxed text-ink-muted">
            <section>
              <h2 className="font-display text-base font-bold text-ink">
                1. Uso pessoal e não comercial
              </h2>
              <p className="mt-1.5">
                O <strong className="text-ink">Ratify</strong> é um aplicativo pessoal e
                gratuito destinado exclusivamente aos participantes convidados do grupo
                de rateio. O acesso depende de autorização prévia do administrador.
              </p>
            </section>

            <section>
              <h2 className="font-display text-base font-bold text-ink">
                2. Registro de pagamentos e créditos
              </h2>
              <p className="mt-1.5">
                Os pagamentos registrados com comprovante entram imediatamente no saldo
                de créditos em meses, calculados com base na cota mensal vigente na data
                do pagamento. Pagamentos adiantados acumulam créditos para ciclos
                futuros; valores parciais permanecem como saldo residual.
              </p>
            </section>

            <section>
              <h2 className="font-display text-base font-bold text-ink">
                3. Revisão e estorno pelo administrador
              </h2>
              <p className="mt-1.5">
                O administrador pode revisar comprovantes, corrigir eventuais erros de
                digitação de valor/data ou estornar lançamentos inválidos mediante
                registro de justificativa, preservando o histórico completo para
                transparência do grupo.
              </p>
            </section>

            <section>
              <h2 className="font-display text-base font-bold text-ink">
                4. Responsabilidade dos participantes
              </h2>
              <p className="mt-1.5">
                Cada participante compromete-se a enviar apenas comprovantes legítimos
                referentes ao rateio e manter sua conta de acesso segura. O Ratify não
                tem afiliação oficial com o Spotify AB.
              </p>
            </section>
          </div>

          <div className="mt-8 flex items-center justify-between border-t border-line pt-5 text-xs text-ink-muted">
            <span>Ratify · Uso restrito a convidados</span>
            <Link
              to="/privacidade"
              className="font-semibold text-cobalt hover:underline"
            >
              Ler Política de Privacidade →
            </Link>
          </div>
        </article>
      </main>
    </div>
  );
}

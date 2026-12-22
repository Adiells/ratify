import { Link } from 'react-router-dom';
import { ArrowLeft, Lock, ShieldCheck } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { ThemeToggle } from '../components/ThemeToggle';

export function PrivacyPage() {
  return (
    <div className="min-h-dvh flex flex-col">
      <header className="border-b border-line bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link to="/">
            <BrandMark subtitle="Privacidade" />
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
          <div className="inline-flex items-center gap-2 rounded-full border border-credit/30 bg-credit/10 px-3 py-1 text-xs font-semibold text-credit">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Privacidade e Proteção de Dados</span>
          </div>

          <h1 className="mt-4 font-display text-2xl font-extrabold text-ink sm:text-3xl">
            Política de Privacidade e Termos de Uso — Ratify
          </h1>
          <p className="mt-2 text-sm text-ink-muted">
            Última atualização: Dezembro de 2026
          </p>

          <div className="mt-6 space-y-5 text-sm leading-relaxed text-ink-muted">
            <section>
              <h2 className="font-display text-base font-bold text-ink">
                1. Finalidade do aplicativo
              </h2>
              <p className="mt-1.5">
                O <strong className="text-ink">Ratify</strong> é uma ferramenta privada de
                uso restrito e não comercial entre amigos convidados para organizar o
                rateio mensal de uma assinatura Spotify Família, registrar pagamentos,
                calcular créditos em meses e arquivar comprovantes. O Ratify não possui
                afiliação oficial com o Spotify AB.
              </p>
            </section>

            <section>
              <h2 className="font-display text-base font-bold text-ink">
                2. Dados coletados
              </h2>
              <ul className="mt-1.5 list-disc space-y-1 pl-5">
                <li>
                  <strong className="text-ink">Identificação de conta</strong>: nome e
                  endereço de e-mail fornecidos via login com Google ou E-mail/Senha,
                  usados exclusivamente para vincular o participante ao grupo autorizado.
                </li>
                <li>
                  <strong className="text-ink">Registros de pagamento</strong>: data,
                  valor pago, beneficiário, observações opcionais e o arquivo de
                  comprovante enviado pelo participante.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="font-display text-base font-bold text-ink">
                3. Armazenamento privado no Google Drive
              </h2>
              <p className="mt-1.5">
                Os comprovantes enviados são armazenados em uma pasta privada no Google
                Drive do administrador utilizando o escopo mínimo{' '}
                <code className="tabular-nums-mono rounded bg-canvas px-1.5 py-0.5 text-xs text-ink">
                  drive.file
                </code>
                . O aplicativo não lê, modifica nem acessa nenhum outro arquivo do Drive
                do administrador ou dos participantes.
              </p>
            </section>

            <section>
              <h2 className="font-display text-base font-bold text-ink">
                4. Controle de acesso e compartilhamento
              </h2>
              <p className="mt-1.5">
                Não vendemos, compartilhamos nem exibimos dados a terceiros ou redes de
                anúncios. O acesso aos comprovantes é protegido por autenticação JWT e
                Row-Level Security (RLS): apenas o administrador do grupo, o beneficiário
                e quem realizou o envio podem visualizar o comprovante.
              </p>
            </section>

            <hr className="border-line" />

            <section id="termos">
              <h2 className="font-display text-base font-bold text-ink">
                5. Termos de Uso, créditos e estornos
              </h2>
              <ul className="mt-1.5 list-disc space-y-1.5 pl-5">
                <li>
                  <strong className="text-ink">Crédito imediato</strong>: pagamentos
                  enviados com comprovante entram imediatamente no saldo de créditos em
                  meses, calculados pela cota vigente na data do pagamento. Pagamentos
                  adiantados cobrem ciclos futuros e valores parciais permanecem como
                  saldo residual.
                </li>
                <li>
                  <strong className="text-ink">Pagamentos para terceiros</strong>: um
                  participante pode registrar um pagamento em nome de outro membro ativo
                  do grupo, anexando o comprovante correspondente.
                </li>
                <li>
                  <strong className="text-ink">Auditoria do administrador</strong>: o
                  administrador pode corrigir eventuais erros de valor/data ou estornar
                  lançamentos inválidos mediante justificativa registrada, mantendo o
                  histórico transparente.
                </li>
                <li>
                  <strong className="text-ink">Responsabilidade</strong>: cada membro
                  compromete-se a enviar apenas comprovantes legítimos do rateio.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="font-display text-base font-bold text-ink">
                6. Contato e remoção de dados
              </h2>
              <p className="mt-1.5">
                Para solicitar correção ou exclusão dos seus dados de participante,
                entre em contato diretamente com o administrador do grupo pelo e-mail{' '}
                <a
                  href="mailto:adielenilson@gmail.com"
                  className="font-semibold text-cobalt hover:underline"
                >
                  adielenilson@gmail.com
                </a>
                .
              </p>
            </section>
          </div>

          <div className="mt-8 flex items-center justify-between border-t border-line pt-5 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 text-credit" />
              Dados protegidos com RLS e HTTPS
            </span>
            <Link to="/termos" className="font-semibold text-cobalt hover:underline">
              Ler Termos de Uso →
            </Link>
          </div>
        </article>
      </main>
    </div>
  );
}

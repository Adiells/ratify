# Ratify — Rateio de Assinatura Spotify Família

<p align="center">
  <em>Ledger web para organizar o rateio mensal do Spotify Família entre amigos, com cálculo automático de créditos em meses, envio de comprovantes para Google Drive privado e importação de extratos bancários.</em>
</p>

<p align="center">
  <a href="#funcionalidades-principais">Funcionalidades</a> ·
  <a href="#stack-tecnológica">Stack</a> ·
  <a href="#estrutura-do-projeto">Estrutura</a> ·
  <a href="#como-executar-localmente">Executar Localmente</a> ·
  <a href="#deploy">Deploy</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Frontend-React%2019%20%C2%B7%20Vite%20%C2%B7%20Tailwind%20v4-1D5BFF?style=flat-square&logo=react&logoColor=white&labelColor=142442" alt="React 19 · Vite · Tailwind v4">
  <img src="https://img.shields.io/badge/Backend-Hono%20%C2%B7%20TypeScript-E36002?style=flat-square&logo=hono&logoColor=white&labelColor=142442" alt="Hono · TypeScript">
  <img src="https://img.shields.io/badge/Database-Supabase%20Postgres%20%2B%20RLS-0F8B6D?style=flat-square&logo=supabase&logoColor=white&labelColor=142442" alt="Supabase Postgres + RLS">
  <img src="https://img.shields.io/badge/Storage-Google%20Drive%20OAuth2-4285F4?style=flat-square&logo=googledrive&logoColor=white&labelColor=142442" alt="Google Drive OAuth2">
  <img src="https://img.shields.io/badge/Tests-18%20passing-0F8B6D?style=flat-square&labelColor=142442" alt="18 tests passing">
</p>

---

## Funcionalidades Principais

- **Controle de Créditos em Meses & Saldo Residual**:
  - Todos os valores são armazenados em **centavos inteiros (`INTEGER`)**, evitando imprecisões de ponto flutuante.
  - Pagamentos adiantados (ex.: 2 ou 3 meses de uma vez) ou valores quebrados são convertidos automaticamente em meses de crédito (`ROUND(amount_cents / unit_price_cents, 4)`), saldo residual em reais e mês coberto (**"Pago até"**).
  - **Histórico de Preços (`plan_pricing`)**: inicia na cota de **R$ 6,81** (`681` centavos) e permite ao administrador registrar reajustes com data de vigência (`effective_from`), preservando o cálculo de pagamentos anteriores.
- **Autoatendimento dos Participantes (Mobile-First)**:
  - Autenticação via **Google OAuth** ou **E-mail e Senha** (Supabase Auth com PKCE), com vínculo automático do cadastro pré-existente pelo e-mail no primeiro login.
  - **Simulador Instantâneo de Créditos**: ao digitar o valor do PIX, o participante vê em tempo real quantos meses de crédito serão adicionados e seu novo saldo projetado.
  - **Card de Chave PIX** com cópia em 1 clique e histórico completo de lançamentos com status (**Adiantado**, **Em dia** ou **Pendente**).
- **Comprovantes Privados no Google Drive (`drive.file`)**:
  - Upload validado no servidor (JPG, PNG, WebP ou PDF até 5 MB), organizado automaticamente em subpastas `YYYY/MM` dentro de uma pasta privada no Google Drive do administrador, com nomeação padronizada (`YYYY-MM-DD_Nome_R$XX-XX.<ext>`).
  - Utiliza **OAuth2 com escopo mínimo `drive.file`** (o app só enxerga a pasta criada por ele, sem acesso ao restante do Drive) e rollback automático caso a gravação no banco falhe.
  - Os arquivos permanecem **privados** no Drive e são visualizados dentro do app via proxy autenticado (`GET /api/payments/:id/receipt`), restrito ao administrador ou ao próprio autor do pagamento.
- **Crédito Imediato com Auditoria & Painel Admin**:
  - Envios dos amigos já entram creditados na hora (`confirmed`), permitindo ao administrador visualizar o comprovante, editar valor/data (recalculando os créditos) ou fazer **estorno lógico** (`reverted` + motivo obrigatório), sem nunca apagar histórico.
  - Gestão de participantes (`pix_aliases`), reajustes de preço, configuração de chave PIX/dia de vencimento e importação em lote de extratos bancários (**CSV, JSON e OFX**) com `--dry-run` e deduplicação idempotente via `external_ref`.

---

## Stack Tecnológica

| Camada | Tecnologias | Hospedagem |
| :--- | :--- | :--- |
| **Frontend SPA** | React 19, Vite 6, TypeScript (`strict`), Tailwind CSS v4, React Router (`HashRouter`), Lucide Icons | **GitHub Pages** (`ratify.adiels.me`) |
| **Backend API** | Node.js 22, Hono, TypeScript, Zod, `googleapis` (Drive API v3) | **Vercel Serverless** (`gru1`) ou **Google Cloud Run** (`Dockerfile`) |
| **Banco & Auth** | Supabase PostgreSQL 17, Row-Level Security (RLS), `security_invoker` Views, Supabase Auth | **Supabase** (`sa-east-1`) |
| **Pacote Compartilhado** | `@ratify/shared` (contratos TypeScript e matemática pura de créditos) | npm workspaces |
| **Automação & CLI** | GitHub Actions (deploy Pages + keep-alive Supabase a cada 5 dias), scripts TypeScript (`tsx`) | GitHub Actions / CLI local |

---

## Estrutura do Projeto

```text
ratify/
├── .agents/skills/             # Regras de domínio, segurança/Drive e importação para agentes
├── .github/workflows/
│   ├── deploy-pages.yml        # Build e deploy automático do frontend no GitHub Pages
│   └── supabase-keepalive.yml  # Ping leve a cada 5 dias para manter o tier gratuito ativo
├── apps/
│   ├── api/                    # Backend Hono (Vercel Serverless + Dockerfile Cloud Run)
│   │   ├── src/
│   │   │   ├── app.ts          # Entrypoint nativo Hono na Vercel (`export default app`)
│   │   │   ├── middleware/     # Validação JWT Supabase e guarda de Admin
│   │   │   ├── routes/         # Pagamentos, streaming privado de recibos e importação
│   │   │   ├── services/       # Cliente Supabase Admin e serviço Google Drive OAuth2
│   │   │   └── app.test.ts     # Testes unitários e de segurança das rotas
│   │   ├── Dockerfile          # Fallback pronto para Google Cloud Run
│   │   └── vercel.json
│   └── web/                    # Frontend React + Vite + Tailwind (identidade Cobalt Hi-Fi)
│       ├── public/CNAME        # Domínio personalizado (ratify.adiels.me)
│       └── src/
│           ├── components/     # Track Strip, modal de pagamento e visualizador de recibos
│           ├── context/        # AuthContext (Supabase PKCE + vínculo de membro)
│           ├── lib/            # Cliente Supabase, cliente da API e formatadores PT-BR
│           └── pages/          # Login, Acesso Pendente, Dashboard e Painel Admin
├── packages/
│   └── shared/                 # Tipos compartilhados, cálculo de créditos e testes unitários
├── scripts/
│   ├── setup-drive-oauth.ts    # Setup único OAuth2 (drive.file) + criação da pasta privada
│   ├── import-statement.ts     # Importador CLI de extratos (CSV/JSON/OFX) com --dry-run
│   └── README.md
└── supabase/
    └── migrations/
        └── 0001_initial_schema.sql  # Tabelas, triggers, RLS e view member_balances
```

---

## Como Executar Localmente

### Pré-requisitos
- **Node.js** `>= 20` e **npm**
- Projeto no **Supabase** com a migration `supabase/migrations/0001_initial_schema.sql` aplicada
- Credenciais OAuth2 do **Google Cloud** com a Google Drive API habilitada

### 1. Instalar dependências
```bash
npm install
```

### 2. Configurar variáveis de ambiente
Use `.env.example` como referência:
- **Frontend (`apps/web/.env`)**: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_API_BASE_URL` e `VITE_BASE_PATH`.
- **Backend (`apps/api/.env`)**: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_DRIVE_REFRESH_TOKEN`, `GOOGLE_DRIVE_FOLDER_ID`, `CORS_ORIGIN` e `PORT`.

Para gerar o `GOOGLE_DRIVE_REFRESH_TOKEN` e criar a pasta privada no Google Drive em 1 comando, consulte [scripts/README.md](./scripts/README.md):
```bash
GOOGLE_CLIENT_ID="..." GOOGLE_CLIENT_SECRET="..." npx tsx scripts/setup-drive-oauth.ts
```

### 3. Iniciar os servidores de desenvolvimento
Em um terminal, inicie o backend Hono (porta `8080`):
```bash
npm run dev:api
```

Em outro terminal, inicie o frontend Vite:
```bash
npm run dev:web
```

---

## Scripts Disponíveis

- `npm run dev:api`: Inicia a API Hono em modo watch (`http://localhost:8080`).
- `npm run dev:web`: Inicia o frontend React + Vite em modo desenvolvimento.
- `npm run build`: Compila `@ratify/shared`, `@ratify/api` e `@ratify/web`.
- `npm test`: Executa todos os testes unitários e de rotas (`packages/shared` + `apps/api`).
- `npm run typecheck`: Executa a verificação estrita de tipos TypeScript em todos os workspaces.
- `npx tsx scripts/import-statement.ts --file <extrato.csv>`: Pré-visualiza (`--dry-run`) a importação de um extrato bancário antes de gravar com `--commit`.

---

## Deploy

1. **Frontend no GitHub Pages (`https://ratify.adiels.me`)**:
   - Automatizado via `.github/workflows/deploy-pages.yml` a cada push na `main` (com `apps/web/public/CNAME` e `VITE_BASE_PATH=/`).
   - Configure as variáveis/secrets `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` e `VITE_API_BASE_URL` no repositório.
2. **Backend na Vercel (padrão) ou Google Cloud Run**:
   - Na **Vercel**: aponte o *Root Directory* para `apps/api` (região `gru1`) e adicione as variáveis de servidor listadas em `.env.example`.
   - No **Cloud Run**: utilize o `apps/api/Dockerfile` incluído no repositório.
3. **Keep-Alive do Supabase**:
   - `.github/workflows/supabase-keepalive.yml` executa uma leitura leve a cada 5 dias usando os secrets `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY`, evitando pausa por inatividade no plano gratuito.

---

> Para convenções técnicas, invariantes de arquitetura e regras de desenvolvimento assistido por agentes, consulte [AGENTS.md](./AGENTS.md).

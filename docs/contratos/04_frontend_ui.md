# Contrato Técnico 04 — Frontend SPA & Interface UI/UX (MVP — Fase 1)

> **Documento de Handoff (Frontend MVP)** para o especialista de **Passo 5 (Polimento Visual, QA Ponta a Ponta & Deploy Cloud)**.
> Implementado integralmente em `apps/web/` consumindo exclusivamente os endpoints oficiais descritos em `docs/contratos/03_backend_api.md`.

---

## 1. Arquitetura do Frontend (`apps/web/src/`)

### 1.1 Árvore de Pastas e Módulos

```text
apps/web/
├── index.html                                    # Fonte Inter + script anti-FOUC (tema inicial escuro)
├── vite.config.ts                                # Vite 7 + React + @tailwindcss/vite + manualChunks
├── package.json                                  # Dependências React 19, Tailwind v4, TanStack Query v5, Recharts
└── src/
    ├── index.css                                 # Design Tokens semânticos (Claro/Escuro) + @theme Tailwind v4
    ├── main.tsx                                  # Entrypoint React 19 + QueryClientProvider
    ├── App.tsx                                   # Roteamento SPA (públicas/protegidas) + Theme/Auth/Toaster
    ├── types/
    │   └── api.ts                                # Contratos TypeScript estritos (DTOs, Enums, Requests, Errors)
    ├── lib/
    │   ├── utils.ts                              # Helper cn() (clsx + tailwind-merge)
    │   ├── format.ts                             # Centavos BRL sem float, split parcelamento, datas YYYY-MM-DD UTC-safe
    │   ├── api.ts                                # Cliente HTTP centralizado, Access Token em memória, mutex refresh
    │   ├── query-keys.ts                         # Chaves TanStack Query + funções de invalidação coordenada
    │   └── icons.tsx                             # Renderizador dinâmico Lucide (14 ícones seed + paleta visual)
    ├── contexts/
    │   ├── theme-context.tsx                     # Alternância Dark/Light (padrão 'dark', chave 'financas:theme')
    │   └── auth-context.tsx                      # Bootstrap de sessão único, login/register/logout, listener 401
    ├── hooks/
    │   └── use-finance-queries.ts                # Hooks useQuery/useMutation para todos os recursos da API
    ├── components/
    │   ├── ui/                                   # Primitivos acessíveis sobre Design Tokens CSS
    │   │   ├── badge.tsx
    │   │   ├── button.tsx
    │   │   ├── card.tsx
    │   │   ├── currency-input.tsx                # Input monetário BRL emitindo centavos inteiros positivos
    │   │   ├── dialog.tsx                        # Modal portal com backdrop, ESC e bloqueio de scroll
    │   │   ├── empty-state.tsx                   # EmptyState + ConfirmDialog
    │   │   ├── input.tsx                         # Label, Input, Textarea, FormField
    │   │   ├── select.tsx
    │   │   ├── skeleton.tsx
    │   │   ├── switch.tsx
    │   │   ├── table.tsx
    │   │   └── tabs.tsx
    │   ├── layout/
    │   │   ├── app-layout.tsx                    # Sidebar fixa desktop, drawer mobile, CTA global, tema e logout
    │   │   └── protected-route.tsx               # ProtectedRoute, PublicOnlyRoute e loader de bootstrap
    │   ├── shared/
    │   │   ├── month-selector.tsx                # Seletor de mês (< Maio 2026 >) UTC-safe
    │   │   └── date-mode-toggle.tsx              # Toggle Regime de Caixa (settlement) | Competência (occurred)
    │   └── transactions/
    │       ├── transaction-modal.tsx             # Criar/Editar lançamento simples + Idempotency-Key
    │       ├── installment-modal.tsx             # Compra parcelada com prévia exata em centavos + Idempotency-Key
    │       └── confirm-transaction-modal.tsx     # Confirmação rápida de pendências (exige valor se null)
    └── pages/
        ├── login-page.tsx                        # /login
        ├── register-page.tsx                     # /register (trata 403 REGISTRATION_DISABLED)
        ├── dashboard-page.tsx                    # / (KPIs, alerta indefinidos, Recharts, faturas, pendências)
        ├── transactions-page.tsx                 # /transactions (filtros, paginação, tabela/cards, ações)
        ├── cards-page.tsx                        # /cards (CRUD cartões + faturas por ano + detalhe + pagar)
        ├── accounts-page.tsx                     # /accounts (CRUD contas bancárias + cor + arquivar)
        ├── recurrences-page.tsx                  # /recurrences (CRUD regras + switch ativo + materializar mês)
        └── categories-page.tsx                   # /categories (agrupadas por tipo, Padrão read-only + CRUD custom)
```

### 1.2 Bibliotecas Adicionadas em `apps/web`

Além da base pré-instalada (`react@19`, `vite@7`, `tailwindcss@4`, `@tanstack/react-query@5`, `lucide-react`, `recharts`, `zod`), foram instaladas apenas 4 dependências leves e compatíveis com React 19:

| Pacote | Finalidade |
|---|---|
| `react-router-dom` | Roteamento SPA declarativo, guards de rota (`ProtectedRoute`/`PublicOnlyRoute`) e query params. |
| `clsx` | Composição condicional de classes utilitárias. |
| `tailwind-merge` | Resolução de conflitos de classes Tailwind no helper `cn()`. |
| `sonner` | Notificações toast acessíveis sincronizadas automaticamente com o tema escuro/claro. |

### 1.3 Design Tokens & Temas (`apps/web/src/index.css`)

Toda a estética **Fintech Minimalista** (superfícies limpas, bordas de 1px, alto contraste e `tabular-nums` em valores/datas) é guiada por variáveis CSS semânticas declaradas em `:root` (tema claro) e `.dark` (tema escuro — padrão inicial):

- **Superfícies:** `--bg`, `--surface`, `--surface-elevated`, `--surface-hover`, `--border`, `--border-strong`
- **Tipografia:** `--text`, `--text-secondary`, `--text-muted`
- **Acento:** `--primary`, `--primary-hover`, `--primary-foreground`, `--primary-soft`
- **Semântica Financeira:** `--income`, `--income-soft`, `--expense`, `--expense-soft`, `--pending`, `--pending-soft`, `--info`, `--info-soft`
- **Gráficos Recharts:** `--chart-grid`, `--chart-axis`, `--chart-tooltip-bg`, `--chart-tooltip-border`, `--chart-balance`

A preferência visual do usuário é persistida apenas em `localStorage` sob a chave `financas:theme` (`"dark"` | `"light"`), com script inline em `apps/web/index.html` evitando *flash* de tema claro no carregamento.

---

## 2. Mapa de Rotas e Telas do MVP

| Rota | Acesso | Componente | Principais Fluxos e Endpoints Consumidos |
|---|---|---|---|
| `/login` | Pública (`PublicOnlyRoute`) | `LoginPage` | Validação Zod (e-mail, senha mín. 8 chars), `POST /auth/login`, alternância de tema e redirecionamento pós-login. |
| `/register` | Pública (`PublicOnlyRoute`) | `RegisterPage` | Validação Zod, `POST /auth/register`, tela amigável para `403 REGISTRATION_DISABLED`. |
| `/` | Protegida (`AppLayout`) | `DashboardPage` | Seletor de mês + toggle Caixa/Competência, alerta `undefinedPendingCount`, 4 KPIs, gráficos Recharts (`GET /dashboard/cashflow` e `expensesByCategory`), faturas com atalho para `/cards` e próximas pendências com confirmação rápida (`POST /transactions/:id/confirm`). |
| `/transactions` | Protegida (`AppLayout`) | `TransactionsPage` | `GET /transactions` com filtros completos (mês, regime, busca com debounce, tipo, status, categoria, conta, cartão, pagamento) e paginação; criação simples (`POST /transactions`), compra parcelada com prévia exata em centavos (`POST /transactions/installments`), editar (`PATCH`), confirmar (`POST /:id/confirm`), cancelar (`POST /:id/cancel`) e excluir parcela individual (`DELETE /transactions/:id`) ou todo o parcelamento (`DELETE /installment-groups/:id`). |
| `/cards` | Protegida (`AppLayout`) | `CardsPage` | CRUD de cartões (`GET/POST/PATCH/DELETE /credit-cards`), filtro de arquivados, faturas por cartão/ano (`GET /credit-cards/:id/statements?year=YYYY`), modal de detalhes (`GET /statements/:statementId`) e pagamento de fatura (`POST /statements/:statementId/pay`). Suporta deep-link `?cardId=...&statementId=...`. |
| `/accounts` | Protegida (`AppLayout`) | `AccountsPage` | CRUD de contas (`GET/POST/PATCH/DELETE /accounts`), seletor de cor hex + paleta, arquivar/desarquivar e filtro de arquivadas. |
| `/recurrences` | Protegida (`AppLayout`) | `RecurrencesPage` | CRUD de regras (`GET/POST/PATCH/DELETE /recurrences`), suporte a valor indefinido/variável, cartão obrigatório em `CREDIT`, frequências (`DAILY`, `WEEKLY`, `MONTHLY`, `YEARLY`, `CUSTOM`), switch ativar/pausar inline e botão **"Gerar Pendências do Mês"** (`POST /recurrences/materialize`). |
| `/categories` | Protegida (`AppLayout`) | `CategoriesPage` | Listagem agrupada por `EXPENSE`, `INCOME` e `BOTH`; categorias `isSystem: true` exibem badge `"Padrão"` somente leitura; CRUD completo de categorias customizadas com seletor visual de ícones Lucide e cor hex. |

> **Ação Global:** o shell `AppLayout` disponibiliza o botão **"+ Nova Movimentação"** na sidebar desktop e no cabeçalho mobile, abrindo `TransactionModal` de qualquer rota protegida.

---

## 3. Integração com a API, Autenticação & Segurança

### 3.1 Cliente HTTP e Access Token em Memória (`src/lib/api.ts`)
- **Base URL:** lida exclusivamente de `import.meta.env.VITE_API_URL` (fallback local `http://localhost:3333/api/v1`).
- **Armazenamento do JWT:** variável de módulo `accessTokenInMemory` em `src/lib/api.ts` — **nunca** persistido em `localStorage` ou `sessionStorage`.
- **Cookies `HttpOnly`:** todas as requisições sob `/auth/*` (e chamadas com `includeCredentials: true`) enviam `credentials: 'include'` para envio/recebimento do cookie `refresh_token`.
- **Tratamento de Erros:** todas as respostas não-2xx são convertidas em `ApiError(status, code, message, details)` lendo o envelope `{ error: { code, message, details } }`, com mensagens amigáveis para `REGISTRATION_DISABLED`, `RATE_LIMITED`, `CONFLICT`, `VALIDATION_ERROR`, `FORBIDDEN` e erros de rede.

### 3.2 Bootstrap Seguro & Mutex Único de Refresh (`POST /auth/refresh`)
- **Bootstrap (`bootstrapSessionOnce`):** no carregamento da SPA, `AuthProvider` dispara uma única chamada `POST /auth/refresh` (deduplicada em memória inclusive sob `React.StrictMode`, evitando duplo disparo em dev). Enquanto resolve, exibe tela limpa de carregamento; só redireciona para `/login` em caso de `401`.
- **Mutex de Renovação em `401` (`refreshSessionOnce`):** se múltiplas chamadas autenticadas em paralelo receberem `401`, todas aguardam a **mesma Promise em andamento** (`inFlightRefreshPromise`). Isso garante que nunca sejam disparados dois `POST /auth/refresh` simultâneos com o mesmo cookie, respeitando a rotação de tokens e a detecção de reuso por `familyId` do backend. Em sucesso, todas as requisições aguardando repetem automaticamente com o novo `accessToken`; em falha, a sessão em memória e o cache do TanStack Query são limpos e o usuário é redirecionado para `/login`.

### 3.3 Idempotência Financeira (`Idempotency-Key`)
- `TransactionModal` (`POST /transactions`) e `InstallmentModal` (`POST /transactions/installments`) geram um UUID via `crypto.randomUUID()` na abertura do formulário e enviam o header `Idempotency-Key`.
- A chave é **preservada em retries** do mesmo payload (evitando duplicidade em falhas de rede/timeout) e regenerada automaticamente caso o usuário altere campos após um erro de validação (evitando falso `409 CONFLICT`).

### 3.4 Precisão Monetária e Datas Financeiras UTC-Safe (`src/lib/format.ts`)
- **Centavos Inteiros:** 100% dos valores trafegam como `number | null` em centavos. Exibição usa `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })` sempre com classe CSS `tabular-nums`.
- **Entrada Monetária (`CurrencyInput`):** converte entradas pt-BR (`"1.250,50"`, `"150,75"`, `"150"`) para centavos inteiros usando aritmética inteira sobre strings (`reais * 100 + centavos`), sem multiplicação de ponto flutuante.
- **Valor Indefinido:** quando `amountCents === null`, a UI exibe badge âmbar `"A definir"` e exige preenchimento de valor positivo no modal de confirmação.
- **Parcelamento:** `calculateInstallmentSplit(totalAmountCents, totalInstallments)` replica exatamente a regra do domínio (`base = Math.floor(total / N)`, `remainder = total % N`, 1ª parcela recebe `base + remainder`).
- **Datas `"YYYY-MM-DD"`:** formatadas exclusivamente por `split('-')` (`dd/mm/aaaa`) e navegação de meses feita via aritmética de inteiros (`shiftYearMonth`) / `Date.UTC` — **nunca** `new Date("YYYY-MM-DD")` em fuso local.

### 3.5 Invalidação Coordenada do TanStack Query (`src/lib/query-keys.ts`)
- Mutações em **transações, parcelamentos, recorrências ou pagamento de fatura** invalidam em conjunto `['transactions']`, `['dashboard']` e `['statements']` (mais `['recurrences']` quando aplicável).
- Mutações em **contas, cartões ou categorias** invalidam suas respectivas chaves e `['dashboard']`.

---

## 4. Resultado das Validações Executadas (Passo 4)

Executadas na raiz do monorepo (`financas_pessoais/`):

| Validação | Comando | Resultado |
|---|---|---|
| Typecheck Monorepo | `npm run typecheck` | **Aprovado** (`@financas/api` e `@financas/web`, 0 erros) |
| Build Produção | `npm run build` | **Aprovado** (`prisma generate && tsc` + `tsc --noEmit && vite build`, 0 erros e 0 avisos de chunk) |
| Testes Backend | `npm test` | **Aprovado** (`8` arquivos de teste, **`31/31` testes verdes**) |

### Tamanho do Bundle de Produção (`apps/web/dist/`)

| Arquivo / Chunk | Tamanho Bruto | Gzip |
|---|---:|---:|
| `dist/index.html` | `1.72 kB` | `0.72 kB` |
| `dist/assets/index-*.css` | `35.15 kB` | `6.87 kB` |
| `dist/assets/vendor-react-*.js` | `43.49 kB` | `15.55 kB` |
| `dist/assets/vendor-ui-*.js` | `84.57 kB` | `26.19 kB` |
| `dist/assets/vendor-query-*.js` | `97.84 kB` | `25.59 kB` |
| `dist/assets/index-*.js` (App) | `344.72 kB` | `96.75 kB` |
| `dist/assets/vendor-charts-*.js` (`recharts`) | `477.68 kB` | `135.82 kB` |

---

## 5. Instruções de Handoff para o Passo 5 (Polimento Visual, QA Ponta a Ponta & Deploy Cloud)

### 5.1 Onde Personalizar Identidade Visual e Cores
- **Paleta e Tokens:** editar apenas `apps/web/src/index.css` (`:root` para tema claro e `.dark` para tema escuro). Todos os componentes, bordas, badges e tooltips herdam automaticamente essas variáveis.
- **Cores dos Gráficos Recharts:** centralizadas no objeto `chartColors` em `apps/web/src/pages/dashboard-page.tsx` (alinhadas aos tokens `--income`, `--expense`, `--chart-balance`, `--chart-grid`, `--chart-axis`).
- **Fonte:** configurada em `apps/web/index.html` (`Inter`) e `--font-sans` em `apps/web/src/index.css`.

### 5.2 Configuração de Ambiente & Deploy Cloud (Vercel / Cloudflare Pages)
1. **Variável de Ambiente de Build:**
   - Definir `VITE_API_URL` apontando para a URL HTTPS pública da API com sufixo `/api/v1` (ex.: `https://api.seudominio.com/api/v1`).
   - Na API (`apps/api`), configurar `CORS_ORIGIN` com a URL exata do frontend (ex.: `https://app.seudominio.com`).
   - **Atenção a Cookies Cross-Site em Produção:** como o Refresh Token utiliza cookie `HttpOnly`, se Frontend e API ficarem em domínios *different-site* (ex.: `vercel.app` + `onrender.com`), validar política `SameSite` / domínio compartilhado (subdomínios do mesmo domínio raiz `app.dominio.com` e `api.dominio.com` funcionam nativamente com `SameSite=Lax; Secure`).
2. **SPA Fallback (`index.html`):**
   - Configurar rewrite de todas as rotas inexistentes para `/index.html` (`200`), permitindo recarregar diretamente `/transactions`, `/cards`, `/accounts`, `/recurrences` e `/categories`:
     - **Vercel:** `vercel.json` com `{ "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }`
     - **Cloudflare Pages:** suporta SPA fallback automaticamente ou via `_redirects` (`/* /index.html 200`).

### 5.3 Checklist de QA Ponta a Ponta (Testes ao Vivo com API + PostgreSQL)
- [ ] **Autenticação & Refresh:** criar usuário em `/register` -> recarregar página (`F5`) validando bootstrap único `POST /auth/refresh` -> testar `ALLOW_PUBLIC_REGISTRATION=false` em `/register` (aviso amigável) -> clicar em **Sair** e confirmar redirecionamento para `/login`.
- [ ] **Temas & Responsividade:** alternar Claro/Escuro na tela de login e dentro do `AppLayout`, validar persistência após `F5`, checar contraste dos gráficos Recharts e testar menu drawer em viewport mobile (`375px`).
- [ ] **Cadastros Base:** criar conta bancária (arquivar/desarquivar), cartão de crédito (fechamento/vencimento) e categoria customizada; confirmar que categorias `"Padrão"` não exibem botões de edição/exclusão.
- [ ] **Lançamento Indefinido & Confirmação:** criar despesa `PENDING` com "Valor indefinido" -> conferir banner âmbar no Dashboard e badge `"A definir"` -> clicar em **Confirmar**, preencher valor e validar atualização imediata dos KPIs.
- [ ] **Compra Parcelada & Fatura:** lançar compra de `R$ 100,00` em `3x` no cartão -> conferir prévia `"1ª parcela de R$ 33,34 + 2x de R$ 33,33"` -> abrir `/cards`, visualizar fatura do mês, clicar em **Marcar Fatura como Paga** -> testar exclusão de parcela única vs. exclusão de todo o parcelamento.
- [ ] **Recorrências & Regimes:** criar recorrência mensal fixa + variável -> verificar sincronização automática e botão **Sincronizar mês atual** (idempotente) -> alternar **Regime de Caixa** vs. **Regime de Competência** no Dashboard e em Movimentações.

---

## 6. Atualizações — Onda 1 (Polimento UX & Fluidez)

Melhorias aplicadas exclusivamente em `apps/web/` mantendo 100% de aderência ao contrato REST (`03_backend_api.md`):

### 6.1 Correção Definitiva do Bloqueio de Scroll (Modais, Layout e Gráficos)
- **Causa raiz identificada (`apps/web/src/components/ui/dialog.tsx`):** o `useEffect` de scroll-lock dependia de `[open, onClose]` e restaurava um `prevOverflow` local por instância. Ao digitar/re-renderizar com callbacks `onClose` recriados ou abrir modais sobrepostos/sequenciais (ex.: detalhe de fatura + confirmação de pagamento), o efeito podia capturar `document.body.style.overflow === 'hidden'` como valor anterior e manter a rolagem vertical travada após o fechamento.
- **Correção aplicada:**
  - Introduzido contador global de modais abertos (`openDialogCount` + `savedBodyOverflow`) com `lockBodyScroll()` / `unlockBodyScroll()`, garantindo restauração determinística de `document.body.style.overflow` quando o último modal fecha.
  - `onClose` armazenado em `useRef` (`onCloseRef`), restringindo as dependências do `useEffect` apenas a `[open]`.
  - Em `apps/web/src/index.css`: garantidos `height: auto`, `overflow-y: auto` em `html`, `overflow-x: clip` e `.recharts-wrapper, .recharts-surface { touch-action: pan-y; }` para rolagem fluida sobre gráficos com mouse/touchpad/touch.
  - Em `apps/web/src/components/layout/app-layout.tsx`: adicionado espaçamento inferior confortável (`pb-12`) no `<main>` para plena visibilidade dos últimos cards do Dashboard.

### 6.2 Fluidez de Navegação, Cache TanStack Query e Micro-animações
- **`apps/web/src/main.tsx`:** defaults do `QueryClient` ajustados para `staleTime: 30_000`, `gcTime: 5 * 60_000`, `refetchOnWindowFocus: false` e `retry: 1`, tornando a navegação entre abas já visitadas instantânea.
- **`apps/web/src/hooks/use-finance-queries.ts`:** adicionado `placeholderData: keepPreviousData` em `useDashboardSummary`, `useDashboardCashflow`, `useTransactions` e `useCardStatements`.
- **`DashboardPage`, `TransactionsPage` e `CardsPage`:** skeletons pesados agora aparecem apenas no carregamento inicial sem dados (`isPending && !data`). Em trocas de mês, filtro, página ou cartão (`isPlaceholderData || isFetching`), o conteúdo permanece visível com transição suave (`opacity-75 transition-opacity duration-200`), barra superior animada discreta e spinner no título — eliminando colapso de altura e saltos de scroll.
- **`apps/web/src/index.css` + `AppLayout` + `Dialog` + `Button`:** keyframes leves (`page-enter`, `dialog-backdrop-enter`, `dialog-enter`, `progress-indeterminate`) respeitando `@media (prefers-reduced-motion: reduce)`, aplicados no wrapper `<div key={location.pathname} className="page-enter">` de `AppLayout`, na abertura de modais e nas micro-interações (`transition-all duration-150`).

### 6.3 Modal Unificado `"+ Nova Movimentação"`
- **`apps/web/src/components/transactions/transaction-modal.tsx`:** no modo de criação, o modal exibe no topo as abas **"Lançamento Simples"** e **"Compra Parcelada"** (via `Tabs`), mantendo 100% da lógica de validação, `Idempotency-Key` independente por fluxo, valor indefinido em `PENDING`, vínculo de cartão em `CREDIT` e prévia exata de divisão em centavos (`base + remainder`). Em modo de edição, exibe diretamente o formulário de edição sem abas.
- **`apps/web/src/components/transactions/installment-modal.tsx`:** convertido em wrapper fino que abre `TransactionModal` em `initialTab="installment"`.
- **`AppLayout` e `TransactionsPage`:** ambos consomem o mesmo modal unificado.

### 6.4 Confirmação de Logout
- **`apps/web/src/components/layout/app-layout.tsx`:** o botão de saída (`LogOut`) abre um `ConfirmDialog` (*"Deseja realmente sair da sua conta?"*, botões `"Cancelar"` e `"Sair"`) antes de executar `logout()`.

### 6.5 UX e Clareza em Recorrências
- **`apps/web/src/pages/recurrences-page.tsx`:** adicionado bloco informativo didático explicando a criação automática de lançamentos pendentes ao acessar o mês no Dashboard ou em Movimentações; botão renomeado para **"Sincronizar mês atual"** (estilo `outline` discreto com tooltip explicativo).
- **`apps/web/src/hooks/use-finance-queries.ts` (`useCreateRecurrence`):** ao criar uma recorrência ativa (`isActive: true`), executa automaticamente `POST /recurrences/materialize` até o fim do mês atual em `onSuccess` antes de invalidar os caches financeiros.

### 6.6 Dashboard — Fluxo de Caixa `M-3` a `M+3` + Data Labels
- **`apps/web/src/pages/dashboard-page.tsx`:**
  - Janela atualizada para `months = 7` e `endMonth = shiftYearMonth(month, 3)`, exibindo **3 meses anteriores + mês selecionado no centro + 3 meses futuros**.
  - Destaque visual do mês selecionado via `<ReferenceLine x={selectedMonthLabel} ... />` tracejada e label do eixo X em negrito/cor primária.
  - Adicionados `<LabelList>` nas barras de Receitas e Despesas formatados com `formatCurrencyCompact` (retornando `''` quando `0`), com `margin={{ top: 28, right: 12, left: 4, bottom: 0 }}` e `fontSize={11}` sincronizados com os temas claro e escuro.

### 6.7 Validações da Onda 1
- `npm run typecheck`: **Aprovado** (`0` erros em `@financas/api` e `@financas/web`).
- Build Web (`@financas/web` — `tsc --noEmit && vite build`): **Aprovado** (`0` erros, `0` avisos de chunk; `index`: `349.41 kB`, `vendor-charts`: `482.25 kB`, CSS: `36.53 kB`). *(Observação: durante `npm run build` na raiz, `prisma generate` de `@financas/api` encontrou lock `EPERM` do Windows em `query_engine-windows.dll.node` por existir um servidor `dev:api` ativo na máquina; `@financas/api` não foi modificado e passou integralmente em `tsc --noEmit`.)*
- `npm test`: **Aprovado** (`8/8` arquivos, **`31/31` testes verdes**).

---

## 7. Atualizações — Onda 2 (Multi-filtros, Totalizador, Filtros Dashboard & Configurações)

Evoluções implementadas exclusivamente em `apps/web/` consumindo os novos contratos aditivos da Seção 7 de `docs/contratos/03_backend_api.md`, preservando integralmente a fluidez da Onda 1 (`keepPreviousData`, indicadores sutis de atualização, temas Claro/Escuro via Design Tokens e `tabular-nums`).

### 7.1 Contratos TypeScript, Serialização CSV & AuthContext
- **`apps/web/src/types/api.ts`:** adicionados `TransactionsSummaryDto`, `TransactionsListResponse` (estendendo `PaginatedResponse` com `summary`), parâmetros multi-valor em `ListTransactionsParams`, `DashboardTransactionStatus`, `DashboardFilters`, `DashboardAppliedFilters` (em `DashboardSummaryResponse` e `DashboardCashflowResponse`), além de `UpdateProfileRequest`, `UpdateProfileResponse` e `ChangePasswordRequest`.
- **`apps/web/src/lib/query-keys.ts` e `apps/web/src/hooks/use-finance-queries.ts`:**
  - Helpers `serializeCsvParam`, `serializeDashboardFilters` e `serializeTransactionsParams` serializam arrays em CSV ordenado e sem duplicatas somente quando `length > 0`, garantindo cache determinístico no TanStack Query e URLs limpas.
  - `useDashboardSummary` e `useDashboardCashflow` passaram a aceitar `filters?: DashboardFilters` mantendo `placeholderData: keepPreviousData`.
  - `useTransactions` retorna `TransactionsListResponse` (incluindo `summary`) e aceita `{ enabled?: boolean }` para evitar requisições enquanto um intervalo de datas estiver inválido (`from > to`).
- **`apps/web/src/contexts/auth-context.tsx`:**
  - `updateProfile(payload)`: chama `PATCH /api/v1/auth/me` e atualiza `user` no contexto.
  - `changePassword(payload)`: chama `POST /api/v1/auth/change-password` com `includeCredentials: true` e atualiza imediatamente `setAccessToken(res.accessToken)` em memória e `setUser(res.user)`.

### 7.2 Novos Componentes Reutilizáveis de Filtro
- **`apps/web/src/components/ui/multi-select.tsx` (`MultiSelect`):** popover acessível com trigger compacto exibindo contador de itens selecionados, busca interna opcional, opções com checkbox e cor/ícone Lucide, ações rápidas **"Todos"** / **"Limpar"**, e fechamento via clique fora ou `ESC`.
- **`apps/web/src/components/shared/period-filter.tsx` (`PeriodFilter`):** controle de período em 3 modos alternáveis por abas:
  - **Mês único** (padrão, reutilizando `MonthSelector`)
  - **Múltiplos meses** (seletor de ano `< YYYY >` + grade 12 meses `Jan..Dez` clicáveis, suportando seleção não consecutiva até 24 meses e chips removíveis)
  - **Intervalo** (inputs `De` / `Até` em `"YYYY-MM-DD"` com validação visual `from <= to`)

### 7.3 Movimentações Avançadas & Totalizador Consolidado (`apps/web/src/pages/transactions-page.tsx`)
- Barra de filtros evoluída com `PeriodFilter`, toggle Caixa/Competência, busca com debounce e 6 `MultiSelect`s (**Tipos**, **Status**, **Categorias**, **Contas**, **Cartões** e **Pagamento**), além de faixa de chips removíveis, botão **"Limpar filtros"** e reset automático de `page` para `1`.
- **Totalizador Consolidado (`summary`):** 4 cards acima da listagem (**Receitas**, **Despesas**, **Saldo do Filtro** e **Lançamentos** com badges para `undefinedAmountCount` e `cancelledCount`) + rodapé consolidado (`<tfoot>`) na tabela desktop, refletindo o conjunto filtrado completo independentemente da paginação.

### 7.4 Filtros Opcionais no Dashboard (`apps/web/src/pages/dashboard-page.tsx`)
- Primeira visualização preservada limpa (visão geral completa do mês atual com painel de filtros recolhido).
- Botão **"Filtros"** (`SlidersHorizontal`) no cabeçalho com badge de contagem ativa; painel expansível com `MultiSelect` para **Categorias**, **Contas**, **Cartões**, **Tipos**, **Status (`CONFIRMED`/`PENDING`)** e **Pagamento**, alimentando simultaneamente `/dashboard/summary` e `/dashboard/cashflow` (`M-3`..`M+3` com Data Labels).
- Quando há filtros aplicados, exibe faixa discreta com chips removíveis e botão **"Limpar filtros (voltar à visão geral)"**.

### 7.5 Nova Rota & Tela de Configurações (`/settings`)
- **`apps/web/src/pages/settings-page.tsx` (`SettingsPage`):** registrada em `/settings` dentro de `ProtectedRoute` (`apps/web/src/App.tsx`) e acessível pelo item **"Configurações"** na sidebar/drawer e pelo clique no bloco de perfil do usuário em `apps/web/src/components/layout/app-layout.tsx`.
  - **Card Dados da Conta (`PATCH /auth/me`):** pré-preenchido com `user`, validação Zod, envio apenas dos campos alterados e revelação suave do campo obrigatório **"Senha atual"** quando o e-mail diferir do atual.
  - **Card Alterar Senha (`POST /auth/change-password`):** validação Zod (mín. 8 caracteres, confirmação igual, diferente da atual), aviso de revogação das sessões em outros dispositivos e renovação transparente da sessão atual.

### 7.6 Validações da Onda 2

| Validação | Comando | Resultado |
|---|---|---|
| Typecheck Monorepo | `npm run typecheck` | **Aprovado** (`@financas/api` e `@financas/web`, 0 erros) |
| Build Produção Web | `npm --workspace=apps/web run build` | **Aprovado** (`tsc --noEmit && vite build`, 0 erros e 0 avisos; `index`: `380.73 kB`, `vendor-charts`: `482.25 kB`, CSS: `40.63 kB`) |
| Testes Backend | `npm test` | **Aprovado** (`10/10` arquivos, **`39/39` testes verdes**) |

---

## 8. Atualizações Fase 2 / Onda 3 (Patrimônio, Metas, Lista de Desejos com Semáforo & Calendário Unificado)

Evoluções implementadas exclusivamente em `apps/web/` consumindo todos os endpoints da Seção 8 de `docs/contratos/03_backend_api.md`, preservando a estética Fintech Minimalista (Claro/Escuro), fluidez (`keepPreviousData`), `tabular-nums` e formatação UTC-safe de `"YYYY-MM-DD"`.

### 8.1 Contratos TypeScript, AuthContext & Invalidação Coordenada
- **`apps/web/src/types/api.ts` e `apps/web/src/lib/format.ts`:**
  - `UserDto` atualizado com `initialBalanceCents` e `initialBalanceOn`; `DashboardSummaryResponse` atualizado com `netWorth: DashboardNetWorthDto | null`.
  - Adicionados todos os enums (`GoalType`, `GoalStatus`, `WishlistPriority`, `WishlistStatus`, `WishlistTrafficLight`, `CalendarEventKind`), DTOs, payloads de requisição e dicionários de labels em português.
- **`apps/web/src/contexts/auth-context.tsx`:**
  - Exposto `updateInitialBalance(payload)` chamando `PUT /api/v1/auth/me/initial-balance`, atualizando `user` em estado e invalidando `['dashboard']`.
- **`apps/web/src/lib/query-keys.ts` e `apps/web/src/hooks/use-finance-queries.ts`:**
  - Adicionadas queries com `placeholderData: keepPreviousData`: `useGoals`, `useGoalsOverview(month)`, `useWishlist(month, filters)` e `useCalendar(month)`.
  - Adicionadas mutations: `useCreateGoal`, `useUpdateGoal`, `useContributeGoal`, `useDeleteGoal`, `useCreateWishlistItem`, `useUpdateWishlistItem`, `usePurchaseWishlistItem` e `useDeleteWishlistItem`.
  - **Invalidação coordenada:** `invalidateFinancialQueries` agora invalida conjuntamente `['transactions']`, `['dashboard']`, `['statements']`, `['goals']`, `['wishlist']` e `['calendar']`. Mutações em `goals` invalidam `['goals']` + `['wishlist']`; mutações em `wishlist` invalidam `['wishlist']`.

### 8.2 Patrimônio / Saldo Inicial (`SettingsPage` & `DashboardPage`)
- **`apps/web/src/pages/settings-page.tsx`:** novo card **Patrimônio & Saldo Inicial** (`PUT /auth/me/initial-balance`) com seletor de natureza (Positivo / 0 ou Negativo `-`), `CurrencyInput` em centavos inteiros, data de referência (`"YYYY-MM-DD"`), prévia formatada e remoção via `ConfirmDialog`.
- **`apps/web/src/pages/dashboard-page.tsx`:** quando `summary.netWorth !== null`, exibe faixa de **Patrimônio Acumulado (Hoje)** (`currentBalanceCents`), **Confirmado no fim do mês**, **Projetado no fim do mês** (`periodEndProjectedBalanceCents`), base configurada e atalho **"Ajustar"** para `/settings`. Quando `null`, exibe banner discreto convidando a configurar o saldo inicial.

### 8.3 Novas Rotas e Telas da Fase 2

| Rota | Componente | Funcionalidades Implementadas |
|---|---|---|
| `/goals` | `GoalsPage` (`apps/web/src/pages/goals-page.tsx`) | Seletor de mês (`useGoalsOverview`), 3 cards mensais (**Meta de Economia**, **Teto de Gastos** com semáforo de barra `<80% / 80-100% / >100%`, e **Saldo Livre Projetado** com atalho para `/wishlist`), suporte a meta padrão vs. override mensal (`replaceExisting`), seção de **Metas Futuras de Longo Prazo** com aporte mensal sugerido e modal de **Aporte / Retirada** (`POST /goals/:id/contribute`). |
| `/wishlist` | `WishlistPage` (`apps/web/src/pages/wishlist-page.tsx`) | Simulação por mês (`MonthSelector`), filtros de status (`WANTING` padrão, `PURCHASED`, `DISCARDED`, `Todos`) e prioridade, painel de contexto com saldo livre + metas ativas + alerta de `undefinedPendingCount`, cards com **Semáforo Visual** (`GREEN` *"Cabe com folga"*, `YELLOW` *"Margem apertada"*, `RED` *"Estoura a meta"*), impacto mensal para compras parceladas (`1..120`), link externo seguro (`noopener noreferrer`), marcar como comprado (`POST /wishlist/:id/purchase`), descartar/restaurar e CRUD completo. |
| `/calendar` | `CalendarPage` (`apps/web/src/pages/calendar-page.tsx`) | Resumo mensal (`summary`), legenda visual, grade mensal interativa de 7 colunas (`Dom..Sáb`) construída em aritmética UTC-safe (`Date.UTC`), pills resumidos no desktop + dots coloridos no mobile, indicador de valor a definir, painel lateral/inferior do dia selecionado exibindo `TRANSACTION` (com confirmação rápida via `ConfirmTransactionModal`), `STATEMENT_DUE` e `STATEMENT_CLOSING` (com deep-link para `/cards`), e botão **"+ Novo Evento neste Dia"** abrindo `TransactionModal` pré-preenchido com a data clicada e `status = 'PENDING'`. |

### 8.4 Navegação & Modal Unificado
- **`apps/web/src/App.tsx` e `apps/web/src/components/layout/app-layout.tsx`:** registradas as rotas protegidas `/calendar`, `/goals` e `/wishlist` e reorganizada a sidebar/drawer na ordem: Dashboard, Movimentações, Calendário, Cartões & Faturas, Metas, Lista de Desejos, Contas, Recorrências, Categorias e Configurações.
- **`apps/web/src/components/transactions/transaction-modal.tsx`:** adicionadas props opcionais `defaultOccurredOn`, `defaultSettlementOn` e `defaultStatus` para criação contextual a partir do Calendário.

### 8.5 Validações da Fase 2 / Onda 3

| Validação | Comando | Resultado |
|---|---|---|
| Typecheck Monorepo | `npm run typecheck` | **Aprovado** (`@financas/api` e `@financas/web`, 0 erros) |
| Build Monorepo | `npm run build` | **Aprovado** (`prisma generate && tsc` + `tsc --noEmit && vite build`, 0 erros e 0 avisos; `index`: `446.13 kB`, `vendor-charts`: `482.25 kB`, CSS: `49.02 kB`) |
| Testes Backend | `npm test` | **Aprovado** (`12/12` arquivos, **`53/53` testes verdes**) |

---

## 9. Atualizações Onda 4 (Recuperação de Senha & SPA Fallback Cloud)

Evoluções implementadas exclusivamente em `apps/web/src/` consumindo os endpoints da Seção 9 de `docs/contratos/03_backend_api.md`, mantendo o padrão visual minimalista Claro/Escuro e a segurança de sessão em memória.

### 9.1 Tipos, AuthContext & Link no Login
- **`apps/web/src/types/api.ts`:** adicionados `ForgotPasswordRequest`, `ResetPasswordRequest` e `MessageResponse`.
- **`apps/web/src/contexts/auth-context.tsx`:** exposto `clearLocalSession()` para limpar o estado `user`, o `accessToken` em memória e o cache do TanStack Query após redefinição de senha sem disparar chamadas extras à API.
- **`apps/web/src/pages/login-page.tsx`:** adicionado link discreto **"Esqueci minha senha"** apontando para `/forgot-password` alinhado ao rótulo do campo de senha.

### 9.2 Novas Rotas e Telas de Recuperação de Senha

| Rota | Acesso (`App.tsx`) | Componente | Fluxo Implementado |
|---|---|---|---|
| `/forgot-password` | `PublicOnlyRoute` | `ForgotPasswordPage` (`apps/web/src/pages/forgot-password-page.tsx`) | Formulário de e-mail validado por Zod submetendo `POST /api/v1/auth/forgot-password` (`skipAuth: true`). Em `200 OK`, exibe estado de confirmação com a mensagem neutra da API (anti-enumeração), aviso de pasta de spam / validade de 30 minutos e botões **"Voltar para o login"** e **"Enviar para outro e-mail"**. Trata `429 RATE_LIMITED` e erros de rede via `getFriendlyErrorMessage`. |
| `/reset-password` | Rota pública livre (fora de `PublicOnlyRoute`) | `ResetPasswordPage` (`apps/web/src/pages/reset-password-page.tsx`) | Lê `?token=` via `useSearchParams()`. Se ausente ou `< 32` caracteres, exibe estado **"Link inválido ou incompleto"** com CTA **"Solicitar novo link"** (`/forgot-password`). Com token válido no formato, exibe **Nova senha** (8..128 chars) + **Confirmar nova senha** (Zod `.refine`), submete `POST /api/v1/auth/reset-password` (`skipAuth: true, includeCredentials: true`), limpa sessão local (`clearSessionMemory()` + `clearLocalSession()`), exibe `toast.success` e redireciona para `/login` (`replace: true`). Em erro (`400 VALIDATION_ERROR` — expirado/usado/substituído), exibe alerta com atalho **"Solicitar novo link"**. |

> **SPA Fallback Cloud:** por ser uma rota pública acessada diretamente por link de e-mail (`/reset-password?token=...`), o deploy em nuvem (Vercel / Cloudflare Pages) depende do rewrite SPA para `/index.html` (`200`), conforme detalhado em `docs/deploy_cloud.md` e na Seção 5.2 deste contrato.

### 9.3 Validações da Onda 4

| Validação | Comando | Resultado |
|---|---|---|
| Typecheck Monorepo | `npm run typecheck` | **Aprovado** (`@financas/api` e `@financas/web`, 0 erros) |
| Build Monorepo | `npm run build` | **Aprovado** (`prisma generate && tsc` + `tsc --noEmit && vite build`, 0 erros e 0 avisos; `index`: `455.61 kB`, `vendor-charts`: `482.25 kB`, CSS: `49.05 kB`) |
| Testes Backend | `npm test` | **Aprovado** (`13/13` arquivos, **`55/55` testes verdes**) |

---

## 10. Atualizações Onda 5 (Experiência Mobile App-Like & PWA)

Evoluções implementadas exclusivamente em `apps/web/` transformando a experiência mobile (`360px–430px`) em uma interface **App-Like** ergonômica (navegação na zona do polegar, Bottom Sheets, alta densidade informacional e instalável como PWA), **preservando 100% dos layouts Desktop (`md:` / `lg:`) e fluxos existentes**.

### 10.1 PWA Instalável, Safe Area & Animações Mobile
- **`apps/web/public/icon.svg` e `apps/web/public/manifest.webmanifest`:** adicionados ícone vetorial minimalista (`purpose: "any maskable"`) e Web App Manifest (`display: "standalone"`, `start_url: "/"`, `theme_color`/`background_color` `#09090b`) para instalação nativa via *"Adicionar à Tela Inicial"* (iOS / Android).
- **`apps/web/index.html` e `apps/web/src/contexts/theme-context.tsx`:** adicionados `viewport-fit=cover`, metadados Apple Web App (`apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style`), `<link rel="manifest">` e sincronização dinâmica de `<meta name="theme-color">` entre `#09090b` (Escuro) e `#f8fafc` (Claro) tanto no script anti-FOUC quanto ao alternar tema.
- **`apps/web/src/index.css`:** adicionados `@keyframes sheet-enter`, classe responsiva `.dialog-panel-enter` (`sheet-enter` em `< 640px`, `dialog-enter` em `>= 640px`, respeitando `prefers-reduced-motion`) e utilitário `.no-scrollbar` para carrosséis e chips horizontais limpos.

### 10.2 `Dialog` como Bottom Sheet no Mobile
- **`apps/web/src/components/ui/dialog.tsx`:** em viewports `< 640px`, todos os modais do app abrem automaticamente como **Bottom Sheets** ancorados na base (`items-end sm:items-center`, `rounded-t-2xl sm:rounded-2xl`, `max-h-[92dvh] sm:max-h-[90vh]`), com handle visual de arraste (`sm:hidden`), padding inferior seguro (`env(safe-area-inset-bottom)`) e preservação integral do scroll-lock global (`openDialogCount`) e `onCloseRef`.

### 10.3 Navegação na Zona do Polegar & Bottom Sheet "Mais"
- **`apps/web/src/components/layout/app-layout.tsx`:**
  - **Desktop (`lg:`):** sidebar fixa esquerda preservada 100%.
  - **Header Mobile Compacto (`lg:hidden`):** exibe marca + título da rota ativa à esquerda e alternador de tema + avatar do usuário (atalho para `/settings`) à direita, removendo o antigo botão hambúrguer e o botão "Nova" concorrente.
  - **Bottom Navigation Bar Fixa (`lg:hidden`):** 5 posições com suporte a `env(safe-area-inset-bottom)` — **Início** (`/`), **Extrato** (`/transactions`), botão central elevado **`+`** (abre o `TransactionModal` unificado), **Calendário** (`/calendar`) e **Mais** (abre o **Bottom Sheet "Mais"** com grade 2 colunas de ícones coloridos para Cartões & Faturas, Metas, Lista de Desejos, Contas, Recorrências, Categorias e Configurações, além do resumo da conta e botão **Sair** com `ConfirmDialog`).
  - Espaçamento inferior do `<main>` ajustado (`pb-24 lg:pb-12`) para que nenhum conteúdo fique coberto pela Bottom Bar.

### 10.4 Otimizações Mobile por Tela (Desktop Preservado)

| Tela | Arquivo | Otimizações Mobile (`< lg` / `< md`) |
|---|---|---|
| **Dashboard** | `apps/web/src/pages/dashboard-page.tsx` | Oculta título redundante, compacta seletor de mês/filtros e alternador Caixa/Competência full-width; **Hero Card compacto** de Patrimônio; **grade KPI 2×2** (`grid-cols-2`, valores com `formatCurrencyCompact` nos sub-indicadores sem quebras em 360px); alerta de `undefinedPendingCount` em linha enxuta; **abas internas mobile** (**Pendências & Faturas** \| **Gráficos & Análise**) via visibilidade responsiva pura (`hidden lg:grid`), priorizando Próximas Pendências primeiro no mobile e preservando exibição simultânea no Desktop. |
| **Movimentações (Extrato)** | `apps/web/src/pages/transactions-page.tsx` | Barra superior compacta com `MonthSelector` (ou pill de período ativo) + botão **Filtros** com contador abrindo **Bottom Sheet dedicado de Filtros** (`PeriodFilter`, `DateModeToggle` e 6 `MultiSelect`s); busca compacta + faixa horizontal de chips ativos (`.no-scrollbar`); **faixa horizontal de resumo em 3 colunas** (`Receitas \| Despesas \| Saldo`); **lista contínua estilo extrato bancário** (`divide-y`) com avatares circulares de categoria e **Bottom Sheet de Detalhes & Ações** ao tocar em qualquer lançamento (Confirmar, Editar, Cancelar, Excluir). Tabela Desktop (`md:`) preservada 100%. |
| **Cartões & Faturas** | `apps/web/src/pages/cards-page.tsx` | Cartões exibidos como **carrossel horizontal estilo Wallet** (`snap-x snap-mandatory no-scrollbar`) no mobile, exibindo imediatamente abaixo as faturas do cartão selecionado e acesso rápido a **Detalhes / Pagar**. Coluna lateral + painel Desktop (`lg:grid-cols-12`) preservados. |
| **Calendário** | `apps/web/src/pages/calendar-page.tsx` | Resumo mensal compactado em **1 faixa horizontal de 3 métricas** (`Receitas \| Despesas \| Pendências` + indicadores inline de valores a definir e faturas vencendo) no mobile (`sm:hidden`); grade mensal super enxuta (`h-11` por célula com pontos coloridos) mantendo o **Painel do Dia Selecionado** e **"+ Novo Evento neste Dia"** imediatamente acessíveis abaixo. |
| **Metas** | `apps/web/src/pages/goals-page.tsx` | **Abas internas mobile** (`lg:hidden`) alternando entre **Metas do Mês** e **Longo Prazo**, evitando rolagem longa dupla no celular enquanto o Desktop exibe ambas as seções simultaneamente. |
| **Lista de Desejos** | `apps/web/src/pages/wishlist-page.tsx` | Banner de **Saldo Livre** compacto com atalho rápido para Metas, pills de meta/teto em grade 2 colunas no mobile, abas de status com rolagem horizontal segura (`.no-scrollbar`) e cards mais densos preservando o semáforo (`GREEN`/`YELLOW`/`RED`), impacto mensal parcelado e ações. |

### 10.5 Validações da Onda 5

| Validação | Comando | Resultado |
|---|---|---|
| Typecheck Monorepo | `npm run typecheck` | **Aprovado** (`@financas/api` e `@financas/web`, 0 erros) |
| Build Monorepo | `npm run build` | **Aprovado** (`prisma generate && tsc` + `tsc --noEmit && vite build`, 0 erros e 0 avisos; `index`: `479.75 kB`, `vendor-charts`: `482.25 kB`, CSS: `58.65 kB`) |
| Testes Backend | `npm test` | **Aprovado** (`13/13` arquivos, **`55/55` testes verdes**) |

---

## 11. Edição de Parcelamentos, Fix de Categoria na Edição & UX Cartão × Conta

Evoluções implementadas exclusivamente em `apps/web/` consumindo a Seção 10 de `docs/contratos/03_backend_api.md`, preservando a estética Fintech Minimalista (Claro/Escuro via Design Tokens) e a responsividade Desktop + Mobile Bottom Sheet.

### 11.1 Fix de Categoria Resetando para "Alimentação" na Edição
- **`apps/web/src/components/transactions/transaction-modal.tsx`:**
  - Corrigida a condição de corrida entre a hidratação inicial (`setCategoryId(transaction.categoryId)`) e o efeito de fallback de categoria ao abrir o modal em modo edição.
  - Em modo edição, `categoryId` preserva sempre `transaction.categoryId` sem ser sobrescrito enquanto `categoriesQuery` recarrega ou alterna entre `EXPENSE` e `INCOME`.
  - O fallback para `categories[0].id` ocorre apenas em criação (`!isEditing`) com categorias já carregadas para o `type` atual, ou após alteração manual de `type` pelo usuário (`typeChangedByUserRef`) quando a categoria anterior não pertence mais ao novo tipo.
  - Adicionada opção `<option>` de fallback (usando `transaction.category.name` ou categoria da parcela ativa no grupo) caso a categoria original esteja arquivada ou fora da lista ativa, evitando perda silenciosa.

### 11.2 UX Cartão de Crédito × Conta Bancária (Herança Automática)
- **`apps/web/src/components/transactions/transaction-modal.tsx`:**
  - **Fluxo Simples (criação e edição individual):**
    - Quando `paymentMethod === 'CREDIT'`: exibe **Cartão de Crédito** (obrigatório), auto-seleciona o primeiro cartão ativo disponível quando `creditCardId` está vazio, **oculta** o dropdown redundante de `Conta Bancária (opcional)` e exibe hint discreto com a conta padrão vinculada ao cartão selecionado (`Conta vinculada ao cartão: <Nome> (herdada automaticamente)`). No submit de criação, omite `accountId` para herança automática na API; na edição, envia `accountId: selectedCard?.accountId ?? null` mantendo consistência ao trocar forma de pagamento ou cartão.
    - Quando `paymentMethod !== 'CREDIT'`: exibe exclusivamente **Conta Bancária (opcional)** e oculta o seletor de Cartão de Crédito, mantendo no hint de Forma de Pagamento que `Cartão de Crédito` vincula a movimentação a um cartão e sua fatura.
  - **Fluxo Compra Parcelada (criação e edição de grupo):** exibe o mesmo hint informativo da conta padrão vinculada ao cartão selecionado.

### 11.3 Edição Completa de Grupos de Parcelamento (`GET/PATCH /api/v1/installment-groups/:id`)
- **Tipos (`apps/web/src/types/api.ts`):** adicionados `InstallmentGroupDetailDto` e `UpdateInstallmentGroupRequest`.
- **Cache & Hooks (`apps/web/src/lib/query-keys.ts` e `apps/web/src/hooks/use-finance-queries.ts`):**
  - Registrado `queryKeys.installmentGroups` (`all` e `detail(id)`) incluído em `invalidateFinancialQueries`.
  - Criados `useInstallmentGroup(installmentGroupId, enabled)` (`GET /installment-groups/:id`) e `useUpdateInstallmentGroup()` (`PATCH /installment-groups/:id` com invalidação coordenada).
- **UX no `TransactionModal` (`apps/web/src/components/transactions/transaction-modal.tsx`):**
  - Ao editar uma transação com `installmentGroupId !== null`, exibe seletor responsivo de escopo no topo do modal:
    1. **Todo o parcelamento** (padrão — recalcula todas as parcelas e faturas via `PATCH /installment-groups/:id`).
    2. **Apenas esta parcela** (edita somente `Parcela N/X` via `PATCH /transactions/:id`).
  - No modo **Todo o parcelamento**, carrega os dados via `useInstallmentGroup` (com skeleton de carregamento e fallback de erro com retry), exibe prévia em tempo real (`calculateInstallmentSplit`) mantendo o número de parcelas como informativo (`readOnly`/`disabled`), envia apenas os campos efetivamente alterados e trata erros (`409 CONFLICT` etc.) via `getFriendlyErrorMessage`.
  - **Trava contábil (`hasPaidStatement === true`):** exibe banner de alerta âmbar explicativo, desabilita `purchaseOn`, `creditCardId` e `totalAmountCents` e garante que esses campos nunca sejam enviados no payload `PATCH`, mantendo editáveis `description`, `categoryId`, `status` e `notes`.

### 11.4 Validações da Etapa 2

| Validação | Comando | Resultado |
|---|---|---|
| Typecheck Monorepo | `npm run typecheck` | **Aprovado** (`@financas/api` e `@financas/web`, 0 erros) |
| Build Monorepo | `npm run build` | **Aprovado** (`prisma generate && tsc` + `tsc --noEmit && vite build`, 0 erros e 0 avisos; `index`: `493.48 kB`, `vendor-charts`: `482.25 kB`, CSS: `58.87 kB`) |
| Testes Backend | `npm test` | **Aprovado** (`13/13` arquivos, **`59/59` testes verdes**) |

---

## 12. Sincronização de Recorrências, Fix de Categoria na Edição & UX Cartão × Conta

Evoluções implementadas exclusivamente em `apps/web/` consumindo a Seção 11 de `docs/contratos/03_backend_api.md`, seguindo integralmente os padrões visuais (Claro/Escuro via Design Tokens), acessibilidade e responsividade Desktop + Mobile Bottom Sheet.

### 12.1 Tipos & Hooks de Sincronização de Recorrências
- **`apps/web/src/types/api.ts`:** adicionados `DeleteRecurrenceTransactionsMode` (`'PENDING_ONLY' | 'ALL' | 'NONE'`), `DeleteRecurrenceResultDto`, `UpdateRecurrenceSyncDto`, `UpdateRecurrenceResponse` e o campo opcional `syncPending?: boolean` em `UpdateRecurrenceRequest`.
- **`apps/web/src/hooks/use-finance-queries.ts`:**
  - `useUpdateRecurrence()` atualizado para retornar `UpdateRecurrenceResponse` (`{ data, sync }`) do `PATCH /recurrences/:id` mantendo `invalidateRecurrenceQueries(queryClient)`.
  - `useDeleteRecurrence()` atualizado para aceitar `{ id, deleteTransactions = 'PENDING_ONLY' }`, enviar `DELETE /recurrences/:id?deleteTransactions=...` e retornar `DeleteRecurrenceResultDto` mantendo `invalidateRecurrenceQueries(queryClient)`.

### 12.2 Modal de Exclusão por Escopo & Sincronização na Edição/Pausa (`RecurrencesPage`)
- **`apps/web/src/pages/recurrences-page.tsx`:**
  - **Exclusão com Escolha de Escopo:** substituído o `ConfirmDialog` simples por um `Dialog` responsivo (Bottom Sheet em `< 640px` / modal centralizado no desktop) com 3 opções em cards de rádio acessíveis (`role="radiogroup"`), sempre resetando para `'PENDING_ONLY'` ao abrir:
    1. **Excluir regra e lançamentos pendentes** (`PENDING_ONLY`, padrão/recomendado)
    2. **Excluir regra e todos os lançamentos** (`ALL`, informando proteção a faturas pagas)
    3. **Excluir apenas a regra** (`NONE`)
  - **Toasts transparentes:** no retorno de `DELETE`, informa exatamente `deletedTransactionsCount` e eventual `preservedPaidTransactionsCount`; no retorno de `PATCH` (edição e pausa/reativação), informa `updatedPendingCount`, `recreatedPendingCount` e `deletedPendingCount` a partir de `result.sync`.
  - **Checkbox de sincronização na edição:** no modal de edição (`editing !== null`), exibe o checkbox marcado por padrão `"Atualizar lançamentos pendentes já gerados"` com hint explicativo (`"Lançamentos já confirmados e faturas pagas nunca são alterados."`), enviando `syncPending` no `PATCH`.

### 12.3 Fix de Categoria na Edição & UX Cartão × Conta em `RecurrencesPage`
- **Fix de categoria (`apps/web/src/pages/recurrences-page.tsx`):** aplicada a mesma proteção anti-race-condition do `TransactionModal` (`categoriesQuery.isFetching`, verificação `categoriesMatchType` e `typeChangedByUserRef`), preservando sempre `editing.categoryId` ao abrir a edição e incluindo `<option>` de fallback (`editing.category.name`) para categorias arquivadas ou fora da lista ativa.
- **UX Cartão × Conta Bancária (`apps/web/src/pages/recurrences-page.tsx`):**
  - Quando `paymentMethod === 'CREDIT'`: exibe exclusivamente **Cartão de Crédito** (obrigatório, com auto-seleção do primeiro cartão ativo se vazio e `<option>` fallback para cartão arquivado na edição), oculta o seletor redundante de Conta Bancária e exibe o hint da conta vinculada (`Conta vinculada ao cartão: <Nome> (herdada automaticamente)`). Na criação, omite `accountId` para herança automática na API; na edição, envia `selectedCard?.accountId ?? null`.
  - Nas demais formas de pagamento: exibe exclusivamente **Conta Bancária (opcional)**.

### 12.4 Validações da Etapa 2 (Recorrências)

| Validação | Comando | Resultado |
|---|---|---|
| Typecheck Monorepo | `npm run typecheck` | **Aprovado** (`@financas/api` e `@financas/web`, 0 erros) |
| Build Monorepo | `npm run build` | **Aprovado** (`prisma generate && tsc` + `tsc --noEmit && vite build`, 0 erros e 0 avisos; `index`: `499.20 kB`, `vendor-charts`: `482.25 kB`, CSS: `59.15 kB`) |
| Testes Backend | `npm test` | **Aprovado** (`13/13` arquivos, **`63/63` testes verdes**) |

---

## 13. Onda 6 — Fluidez Instantânea, Optimistic UI, Code-Splitting, Cache Inteligente e Prefetch

Evoluções implementadas exclusivamente em `apps/web/` com foco em latência percebida zero, fechamento imediato de modais, cliques rápidos otimistas com rollback seguro e carregamento sob demanda por rota, preservando 100% dos layouts Desktop + Mobile Bottom Sheet e Design Tokens Claro/Escuro.

### 13.1 Invalidação Não-Bloqueante & Cache Inteligente por Tipo de Dado
- **`apps/web/src/main.tsx`:** defaults do `QueryClient` ajustados para `staleTime: 60_000` (1 min), `gcTime: 10 * 60_000` (10 min), `refetchOnWindowFocus: false` e `retry: 1`.
- **`apps/web/src/hooks/use-finance-queries.ts`:**
  - Extraídas `queryOptions` reutilizáveis (`dashboardSummaryQueryOptions`, `dashboardCashflowQueryOptions`, `transactionsListQueryOptions`, `accountsQueryOptions`, `creditCardsQueryOptions`, `categoriesQueryOptions`, `recurrencesQueryOptions`, `goalsOverviewQueryOptions`, `wishlistQueryOptions`, `calendarQueryOptions`) compartilhadas entre `useQuery` e `prefetchQuery`.
  - **Cache por volatilidade:** `useCategories`, `useAccounts` e `useCreditCards` com `staleTime: 10 * 60_000` (`CATALOG_STALE_TIME`); `useRecurrences` com `staleTime: 2 * 60_000` (`RECURRENCES_STALE_TIME`), eliminando refetches repetidos ao abrir modais ou alternar abas.
  - **Invalidação não-bloqueante:** todas as mutations passaram a disparar `void invalidate...Queries(queryClient)` em background (sem `await` em `onSuccess`), permitindo que modais fechem imediatamente após a resposta da API.
  - **`useUpdateInstallmentGroup`:** aplica `queryClient.setQueryData(queryKeys.installmentGroups.detail(...), updatedDetail)` imediatamente antes da invalidação em background.
  - **`useCreateRecurrence`:** insere a regra recém-criada imediatamente nas listas em cache (`setQueriesData`) e executa `POST /recurrences/materialize` + invalidação em background para regras ativas sem travar o modal.

### 13.2 Atualização Otimista (*Optimistic UI*) com Rollback Seguro
Implementada em `apps/web/src/hooks/use-finance-queries.ts` com `onMutate` (cancelando queries ativas e salvando snapshots tipados), `onError` (restaurando snapshots via `restoreSnapshots`) e `onSettled` (disparando `void invalidate...` em background):
1. `useConfirmTransaction`: marca imediatamente o item como `CONFIRMED` (atualizando `amountCents` e `settlementOn` quando informados) nas listas em cache `queryKeys.transactions.all`.
2. `useCancelTransaction`: marca imediatamente o item como `CANCELLED` em `queryKeys.transactions.all`.
3. `useDeleteTransaction`: remove imediatamente o lançamento de `queryKeys.transactions.all`, decrementando `meta.total` e `summary.totalCount` com mínimo `0`.
4. `useUpdateRecurrence`: aplica imediatamente as alterações diretas (ex.: toggle `isActive` de pausa/ativação) nas listas em cache `queryKeys.recurrences.all`.
5. `useDeleteRecurrence`: remove imediatamente a regra de `queryKeys.recurrences.all`.
6. `useDeleteWishlistItem`: remove imediatamente o item de `queryKeys.wishlist.all`.

### 13.3 Code-Splitting por Rota (`React.lazy` + `Suspense`) & Prefetch
- **`apps/web/src/lib/route-prefetch.ts`:** centraliza `routeLoaders` dinâmicos e exporta `prefetchRoute(path, queryClient)`, executando preload memorizado (`Set`) do chunk JS da rota e `queryClient.prefetchQuery(...)` dos dados principais da tela alvo (respeitando `staleTime`).
- **`apps/web/src/App.tsx`:** todas as 14 páginas migradas para `React.lazy` (preservando named exports) com `Suspense` aninhado nas rotas protegidas (`ProtectedRouteFallback` com `Skeleton` sobre tokens de tema — zero flash branco no Dark Mode e mantendo o shell do `AppLayout` montado).
- **`apps/web/src/components/layout/app-layout.tsx`:** adicionados `onMouseEnter`, `onFocus` e `onTouchStart` disparando `prefetchRoute(to, queryClient)` na Sidebar Desktop, Header Mobile, Bottom Navigation Bar e Bottom Sheet "Mais".
- **`apps/web/src/components/shared/month-selector.tsx` + `dashboard-page.tsx`, `calendar-page.tsx` e `goals-page.tsx`:** adicionada prop opcional `onPrefetchMonth` nos botões `<` e `>` (`onMouseEnter`/`onFocus`) pré-aquecendo mês anterior e próximo mês via `queryClient.prefetchQuery`.

### 13.4 Chunks Gerados (`vite build`) & Validações da Onda 6

O bundle inicial principal (`index`) reduziu de **`499.20 kB` (`129.23 kB` gzip)** para **`292.26 kB` (`86.52 kB` gzip)** (`-41,5%`), com carregamento sob demanda por página (incluindo `vendor-charts` isolado ao Dashboard):

| Chunk | Tamanho | Gzip |
|---|---|---|
| `dist/index.html` | `2.28 kB` | `0.90 kB` |
| `dist/assets/index-*.css` | `59.19 kB` | `10.06 kB` |
| `dist/assets/index-*.js` (entry) | `292.26 kB` | `86.52 kB` |
| `dist/assets/vendor-react-*.js` | `43.49 kB` | `15.55 kB` |
| `dist/assets/vendor-ui-*.js` | `89.82 kB` | `27.37 kB` |
| `dist/assets/vendor-query-*.js` | `97.91 kB` | `25.61 kB` |
| `dist/assets/vendor-charts-*.js` (lazy via Dashboard) | `482.25 kB` | `137.03 kB` |
| `transactions-page-*.js` | `39.00 kB` | `8.91 kB` |
| `dashboard-page-*.js` | `27.96 kB` | `7.12 kB` |
| `goals-page-*.js` | `25.70 kB` | `6.37 kB` |
| `recurrences-page-*.js` | `20.32 kB` | `6.33 kB` |
| `calendar-page-*.js` | `17.84 kB` | `4.55 kB` |
| `wishlist-page-*.js` | `17.38 kB` | `5.38 kB` |
| `cards-page-*.js` | `16.92 kB` | `5.33 kB` |
| `settings-page-*.js` | `13.37 kB` | `3.85 kB` |
| `categories-page-*.js` / `accounts-page-*.js` | `8.19 kB` / `7.22 kB` | `2.88 kB` / `2.68 kB` |
| Páginas públicas (`login`, `register`, `forgot`, `reset`) | `3.89 kB` – `5.27 kB` | `1.68 kB` – `2.03 kB` |

| Validação | Comando | Resultado |
|---|---|---|
| Typecheck Monorepo | `npm run typecheck` | **Aprovado** (`@financas/api` e `@financas/web`, 0 erros) |
| Build Monorepo | `npm run build` | **Aprovado** (`prisma generate && tsc` + `tsc --noEmit && vite build`, 0 erros e 0 avisos) |
| Testes Backend | `npm test` | **Aprovado** (`14/14` arquivos, **`67/67` testes verdes**) |

---

## 14. Calendário Financeiro — Altura Pareada, Abas por Tipo de Evento & Paginação Interna

Ajuste de UX e layout implementado exclusivamente em `apps/web/src/pages/calendar-page.tsx`, preservando 100% das ações (confirmar lançamento, abrir/pagar fatura, criar novo evento na data selecionada), responsividade e Design Tokens Claro/Escuro.

### 14.1 Altura Pareada ao Card Mensal (`xl+`) & Limite Vertical em Mobile/Tablet
- Grid principal alterado de `items-start` para `items-stretch`, mantendo o `<Card>` do calendário mensal em `xl:col-span-8 overflow-hidden` como definidor natural da altura da linha (sejam 4, 5 ou 6 semanas).
- **Painel de Detalhes do Dia Selecionado** envolvido em `<div className="xl:col-span-4 xl:relative">` com `<Card className="flex flex-col overflow-hidden xl:absolute xl:inset-0">`, igualando pixel a pixel a altura do calendário no Desktop `xl+` sem crescimento vertical infinito da página.
- Em telas `< xl` (mobile/tablet), a área rolável interna de eventos limita o crescimento vertical em `max-h-[460px] overflow-y-auto xl:max-h-none`.

### 14.2 Paginação Determinística por Semanas, Cabeçalho Enxuto, Cards Uniformes & Rodapé Confortável
- **Paginação determinística (`weeksCount >= 6 ? 5 : 4`):** calcula `weeksCount = Math.ceil(gridCells.length / 7)` (sem `ResizeObserver`), exibindo sempre **`4` eventos por página** em meses de 4–5 semanas e **`5` eventos por página** em meses de 6 semanas — preenchendo com exatidão a altura pareada ao calendário (~`614px` em 5 semanas / ~`716px` em 6 semanas) sem scrollbar e sem espaço vazio sobrando.
- **Cabeçalho enxuto (`shrink-0 border-b p-4 space-y-2.5`):**
  1. Linha 1 (`flex items-center justify-between gap-2`): data selecionada + badge `Hoje` e linha única compacta com contagem + totais inline (`↑ R$ ...` / `↓ R$ ...` quando > 0) à esquerda, e botão **`+ Novo`** (`h-8 px-3 text-xs`) à direita.
  2. Linha 2 (`showEventTabs`): barra de abas por tipo de evento (`w-full`, `role="tablist"`, `Todos`, `Faturas`, `Despesas`, `Receitas`) com botões `flex-1 min-w-fit items-center justify-center` preenchendo simetricamente 100% da largura da barra e badges alinhados verticalmente (`inline-flex items-center justify-center`).
- **Centralização global de `Tabs` (`apps/web/src/components/ui/tabs.tsx`):** `<button role="tab">` padronizado com `justify-center text-center min-w-0`, `px-2 sm:px-3`, `text-[11px] sm:text-xs` e `truncate` no rótulo, garantindo alinhamento simétrico no mobile (`grid grid-cols-2` em `DateModeToggle`, `MOBILE_DASHBOARD_TABS` e `TransactionModal`) e no desktop.
- **Lista central uniforme (`p-4`, `space-y-2.5`):** cards de evento (`STATEMENT_DUE`, `STATEMENT_CLOSING` e `TRANSACTION`) padronizados em `min-h-[90px] xl:h-[92px] flex flex-col justify-between`, empilhados com `space-y-2.5` fixo (sem `justify-between` esticado); `EmptyState` centralizado quando vazio.
- **Rodapé de paginação confortável (`totalPages > 1`, `px-4 py-3`):** exibe intervalo (`X–Y de Z` em `text-xs tabular-nums`) à esquerda e padrão único `< Pág. X / Y >` à direita com botões táteis `h-9 w-9` (`<` / `>`) e indicador central `Pág. X / Y` (`px-2.5 text-xs tabular-nums`).

### 14.3 Validações do Ajuste de Calendário

| Validação | Comando | Resultado |
|---|---|---|
| Typecheck Monorepo | `npm run typecheck` | **Aprovado** (`@financas/api` e `@financas/web`, 0 erros) |
| Build Monorepo | `npm run build` | **Aprovado** (`prisma generate && tsc` + `tsc --noEmit && vite build`, 0 erros e 0 avisos; `calendar-page`: `23.00 kB`, `index`: `292.26 kB`, CSS: `59.68 kB`) |
| Testes Backend | `npm test` | **Aprovado** (`14/14` arquivos, **`67/67` testes verdes** — etapa anterior sem alterações em `apps/api/`) |

---

## 15. Onda 7 — Micro-interações & Transições Mobile App-Like

Polimento de movimento 60fps implementado exclusivamente com CSS GPU-composited (`transform` e `opacity`, sem dependências externas), respeitando integralmente o scroll lock global (`openDialogCount`), acessibilidade (`prefers-reduced-motion`) e Design Tokens (Claro/Escuro).

### 15.1 Fundação GPU & Toque Limpo (`apps/web/src/index.css`)
- **`-webkit-tap-highlight-color: transparent`:** aplicado em `html`, `body`, `button` e `a` para eliminar o flash abrupto nativo de toque em iOS/Android.
- **Keyframes e classes GPU (`will-change: transform, opacity`):**
  - **Bottom Sheet (`< 640px`):** `sheet-enter` (`320ms cubic-bezier(0.22, 1, 0.36, 1)`) e `sheet-exit` (`220ms cubic-bezier(0.32, 0, 0.67, 0)`).
  - **Modal Desktop (`sm+`):** `dialog-enter` (`220ms cubic-bezier(0.22, 1, 0.36, 1)`) e `dialog-exit` (`160ms ease-in`).
  - **Backdrop:** `dialog-backdrop-enter` (`220ms ease-out`) e `dialog-backdrop-exit` (`200ms ease-in`).
  - **Conteúdo & Cascata:** `.page-enter` (`240ms cubic-bezier(0.22, 1, 0.36, 1)`), `.tab-content-enter` (`200ms cubic-bezier(0.22, 1, 0.36, 1)`) e `.stagger-item` (`240ms`, atraso `calc(var(--stagger-index, 0) * 25ms)`).
- **`@media (prefers-reduced-motion: reduce)`:** desabilita todas as animações de entrada/saída, `.tabs-sliding-pill` e zera `will-change`.

### 15.2 Bottom Sheet & Dialog com Saída Animada e *Swipe-to-Dismiss* (`apps/web/src/components/ui/dialog.tsx`)
- **Ciclo `isRendered` + `phase: 'entering' | 'open' | 'exiting'`:** mantém o componente montado durante `220ms` ao fechar (ou desmontagem imediata quando `prefers-reduced-motion: reduce`), executando `.dialog-panel-exit` e `.dialog-backdrop-exit` suavemente.
- **Integridade do Scroll Lock:** `lockBodyScroll()` e `unlockBodyScroll()` permanecem estritamente pareados no `useEffect([open])`, garantindo zero vazamento de `overflow: hidden`.
- **Gesto *Swipe-to-Dismiss* no Mobile (`< 640px`):** aplicado apenas na área do puxador + cabeçalho (`touch-none sm:touch-auto`), deixando o scroll interno de formulários e listas 100% livre. Move o painel em tempo real acompanhando `dragY`, atenua proporcionalmente a opacidade do backdrop e fecha suavemente se `dragY >= 90px` ou velocidade `> 0.45 px/ms` (com `dragY >= 35px`), ou retorna suavemente para `translateY(0)` caso contrário.

### 15.3 Navegação Mobile Tátil & Pílula Deslizante em `Tabs`
- **`apps/web/src/components/layout/app-layout.tsx`:**
  - **Botão Central `+`:** curva spring (`duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]`), `active:scale-90`, elevação/glow e rotação `rotate-45` do ícone `<Plus>` enquanto `quickModalOpen === true`, além de prefetch proativo de categorias, contas e cartões (`handlePrefetchQuickModal`).
  - **Bottom Navigation Bar (`Início`, `Extrato`, `Calendário`, `Mais`):** feedback `active:scale-[0.92]`, pílula indicadora superior animada e escala sutil `scale-105` no ícone ativo.
  - **Bottom Sheet "Mais":** cards de atalho com `.stagger-item` em cascata discreta de `25ms`.
- **`apps/web/src/components/ui/tabs.tsx`:** adicionada pílula deslizante absoluta (`.tabs-sliding-pill`) medida via `useLayoutEffect` + `ResizeObserver` (`transform: translateX(...)` + `width`), mantendo centralização simétrica (`justify-center text-center min-w-0`) e fallback sem animação no primeiro frame.
- **`apps/web/src/components/transactions/transaction-modal.tsx` & `apps/web/src/pages/dashboard-page.tsx`:** aplicada classe `.tab-content-enter` nas alternâncias de abas (`Lançamento Simples ↔ Compra Parcelada`, escopo de parcelamento e abas mobile do Dashboard `lg:animate-none` sem remontar gráficos no desktop).

### 15.4 Validações da Onda 7

| Validação | Comando | Resultado |
|---|---|---|
| Typecheck Monorepo | `npm run typecheck` | **Aprovado** (`@financas/api` e `@financas/web`, 0 erros) |
| Build Frontend | `npm --workspace=apps/web run build` | **Aprovado** (`tsc --noEmit && vite build`, 0 erros e 0 avisos; `dashboard-page`: `28.91 kB`, `index`: `298.01 kB`, `vendor-charts`: `482.25 kB`, CSS: `64.25 kB`) |

### 15.5 Ajuste Mobile — Dashboard & Fluxo de Caixa (`apps/web/src/pages/dashboard-page.tsx`)
- **Aba padrão mobile (`MOBILE_DASHBOARD_TABS`):** reordenada para exibir `Gráficos & Análise` primeiro (esquerda) e `Pendências & Faturas` em segundo (direita), com estado inicial `mobileTab = 'charts'`.
- **Gráfico `Fluxo de Caixa` responsivo (`isMobileChart` via `window.matchMedia('(max-width: 639px)')`):**
  - **Cabeçalho e Legenda:** `CardHeader` empilha no mobile (`flex-col gap-2 sm:flex-row sm:items-center sm:justify-between`) para exibir a legenda (`Receitas`, `Despesas`, `Saldo`) logo abaixo da descrição em `< 640px`, mantendo alinhamento à direita em `sm+`.
  - **Eixo X simétrico:** `interval={0}` e `padding={{ left: 6, right: 6 }}` com `dataKey="monthLabel"` preservado (`ReferenceLine` e `Tooltip` intactos); no mobile renderiza abreviação capitalizada de 3 letras (`formatMobileMonthTick`, ex.: `Set`, `Out`, `Nov`, `Dez`, `Jan`) em `fontSize={10}` com destaque para o mês selecionado.
  - **Eixo Y & Barras no mobile:** `YAxis` compacto (`width={42}` e `formatMobileYAxisTick` sem prefixo `"R$ "`, ex.: `5k`, `1,2k`, `500`, `0`), `ComposedChart` com `margin={{ top: 12, right: 6, left: 0, bottom: 0 }}`, `barGap={2}` e `maxBarSize={14}`; `<LabelList>` acima das barras é renderizado apenas no desktop (`!isMobileChart`), mantendo o layout Desktop (`sm+`/`lg+`) 100% preservado.

---

## 16. Ciclo de Vida de Faturas — Fechamento Manual & Destaque Visual

Implementação da **Etapa 2** consumindo `POST /api/v1/statements/:statementId/close` (Seção 13 de `03_backend_api.md`), mantendo responsividade Desktop + Mobile Bottom Sheet e Design Tokens Claro/Escuro.

### 16.1 Hook `useCloseStatement` (`apps/web/src/hooks/use-finance-queries.ts`)
- Chama `POST /statements/${statementId}/close` retornando `StatementDto`.
- No `onSuccess(updatedStatement)`:
  - Atualiza imediatamente `queryKeys.statements.detail(updatedStatement.id)` via `queryClient.setQueryData<StatementDetailDto>`, preservando `creditCard` e `transactions` e atualizando `status` e `updatedAt` instantaneamente no modal aberto;
  - Dispara `void invalidateFinancialQueries(queryClient)` em segundo plano (padrão não-bloqueante da Onda 6), sincronizando Cartões, Dashboard e Calendário.

### 16.2 Destaque Visual e Fechamento Manual em `CardsPage` (`apps/web/src/pages/cards-page.tsx`)
- **Lista de faturas:**
  - Faturas com `status === 'CLOSED'` recebem destaque sutil com tokens semânticos (`border-[var(--pending)]/35 bg-[var(--pending-soft)]/20 hover:border-[var(--pending)]/60`).
  - Rótulo contextual no botão de ação: `CLOSED` → `"Detalhes / Pagar"`, `OPEN` → `"Ver Detalhes"`, `PAID` → `"Detalhes"`.
- **Modal de Detalhes da Fatura (`Dialog`):**
  - **Summary Banner:** exibe nota contextual `"Fatura fechada — pronta para pagamento."` em `text-[var(--pending)]` quando `CLOSED`, e `"Fatura aberta — compras futuras entram até o fechamento."` em `text-[var(--text-muted)]` quando `OPEN` (preservando `"Paga em ..."` quando `paidAt` estiver presente).
  - **Rodapé responsivo (`flex w-full flex-wrap items-center justify-end gap-2`):**
    - Botão de fechar janela renomeado de `"Fechar"` para **`"Voltar"`** para evitar ambiguidade.
    - Quando `status === 'OPEN'`: exibe botão secundário/outline **`Fechar Fatura`** (ícone `Lock`, `isLoading={closeStatement.isPending}`) acionando `useCloseStatement`, com toast `"Fatura marcada como fechada."` e tratamento via `getFriendlyErrorMessage`.
    - Mantém o botão primário **`Marcar Fatura como Paga`** disponível para `OPEN` e `CLOSED` (desabilitado durante o fechamento em voo).

### 16.3 Validações do Fechamento Manual de Fatura

| Validação | Comando | Resultado |
|---|---|---|
| Typecheck Monorepo | `npm run typecheck` | **Aprovado** (`@financas/api` e `@financas/web`, 0 erros) |
| Build Frontend | `npm --workspace=apps/web run build` | **Aprovado** (`tsc --noEmit && vite build`, 0 erros e 0 avisos; `cards-page`: `17.72 kB`, `index`: `298.25 kB`, `vendor-charts`: `482.25 kB`, CSS: `64.71 kB`) |

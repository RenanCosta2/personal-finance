# Contrato Técnico 03 — Backend API REST (MVP — Fase 1)

> **Documento de Handoff (Contrato Oficial da API)** para o especialista de **Frontend (Passo 4)**.
> Reflete integralmente os endpoints, payloads, respostas, códigos de erro e invariantes implementados em `apps/api/src/` e validados por testes automatizados.

---

## 1. Visão Geral da API, Segurança e Autenticação no Frontend

### 1.1 URLs Base e Documentação Interativa
- **URL Base da API (Local):** `http://localhost:3333/api/v1` (configurada no Frontend em `VITE_API_URL`)
- **Healthcheck (Raiz):** `GET http://localhost:3333/health` (retorna `200 { status: "ok", database: "up", timestamp }`)
- **Documentação OpenAPI 3.1 (Dev/Test):**
  - Interface Swagger UI: `http://localhost:3333/docs`
  - Especificação JSON: `http://localhost:3333/docs/json`

### 1.2 Estratégia de Autenticação no Frontend (Obrigatória)
1. **Access Token (JWT, vida curta — padrão `15m`):**
   - Retornado no JSON de `POST /auth/register`, `POST /auth/login` e `POST /auth/refresh`.
   - **Armazenar exclusivamente em memória** (ex.: estado React/store JS) — **nunca** salvar em `localStorage` ou `sessionStorage`.
   - Enviar no header `Authorization: Bearer <accessToken>` em todas as rotas autenticadas.
2. **Refresh Token (opaco, vida longa — padrão `30` dias):**
   - Enviado automaticamente pela API no cookie **`refresh_token`** com atributos `HttpOnly; SameSite=Lax; Path=/api/v1/auth` (`Secure` ativo em produção).
   - O JavaScript do browser não acessa esse cookie.
   - **Regra obrigatória no cliente HTTP (`fetch` / Axios):** todas as chamadas para `/api/v1/auth/*` (especialmente `login`, `register`, `refresh`, `logout`) devem enviar **`credentials: 'include'`** (ou `withCredentials: true`).
3. **Bootstrap de Sessão e Renovação Automática em `401`:**
   - Ao abrir/recarregar a SPA, chamar `POST /api/v1/auth/refresh` com `credentials: 'include'`. Se `200`, restaurar `{ user, accessToken }` em memória; se `401`, redirecionar para `/login`.
   - Em qualquer requisição autenticada que retornar `401 UNAUTHORIZED`, executar **uma única** chamada enfileirada/deduplicada (mutex/promise compartilhada) para `POST /api/v1/auth/refresh`:
     - **Atenção:** como há **rotação de refresh token + detecção de reuso por `familyId`**, **nunca dispare dois `POST /auth/refresh` paralelos** com o mesmo cookie, pois o segundo seria interpretado como reuso de token roubado e revogaria toda a família da sessão!
     - Se o refresh renovar com sucesso, repetir a requisição original com o novo `accessToken`. Se falhar (`401`), limpar sessão em memória e redirecionar para `/login`.

### 1.3 Idempotência (`Idempotency-Key`)
- Os endpoints financeiros `POST /api/v1/transactions` e `POST /api/v1/transactions/installments` aceitam o header opcional `Idempotency-Key` (até 128 caracteres; recomendado `crypto.randomUUID()` gerado ao abrir/submeter o formulário).
- **Comportamento:**
  - Mesma chave + mesmo payload dentro de 24h → retorna exatamente o mesmo status HTTP e JSON da primeira execução, sem duplicar lançamentos.
  - Mesma chave + payload diferente → retorna `409 CONFLICT`.

---

## 2. Envelopes Padronizados de Erro e Paginação

### 2.1 Envelope Único de Erro
Todos os erros (validação Zod, regras de domínio, autenticação, autorização, conflito, rate limit, rota inexistente ou erro interno) retornam sempre a mesma estrutura:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Erro de validação nos dados enviados.",
    "details": [
      {
        "path": "amountCents",
        "message": "Valor em centavos deve ser maior que zero.",
        "code": "too_small"
      }
    ]
  }
}
```

**Códigos padronizados (`error.code`) e Status HTTP:**

| Status HTTP | `error.code` | Significado |
|---|---|---|
| `400` | `VALIDATION_ERROR` | Payload, query params ou invariantes de domínio inválidos. |
| `401` | `UNAUTHORIZED` | Token ausente/expirado/inválido, credenciais inválidas ou reuso de refresh token. |
| `403` | `FORBIDDEN` | Ação proibida (ex.: editar/excluir categoria padrão do sistema). |
| `403` | `REGISTRATION_DISABLED` | Cadastro público desabilitado (`ALLOW_PUBLIC_REGISTRATION=false`). |
| `404` | `NOT_FOUND` | Recurso inexistente, removido ou pertencente a outro usuário (anti-IDOR). |
| `409` | `CONFLICT` | Conflito de unicidade (e-mail, categoria duplicada), estado inválido ou `Idempotency-Key` com payload divergente. |
| `429` | `RATE_LIMITED` | Limite de requisições por minuto excedido. |
| `500` | `INTERNAL_ERROR` | Erro inesperado no servidor. |

### 2.2 Envelope de Paginação
Utilizado em listagens paginadas (`GET /api/v1/transactions`):

```json
{
  "data": [],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "total": 42,
    "totalPages": 3
  }
}
```

---

## 3. Catálogo Completo de Endpoints (`/api/v1`)

### 3.1 Autenticação (`/api/v1/auth`)

#### `POST /api/v1/auth/register` (Público · Rate limit: 10 req/min)
Cria conta com Argon2id, grava cookie `HttpOnly` `refresh_token` e retorna `201 Created`.

- **Request JSON:**
```json
{
  "name": "Maria Silva",
  "email": "maria@exemplo.com",
  "password": "MinhaSenhaForte#2026"
}
```
- **Response `201 Created`:**
```json
{
  "user": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "name": "Maria Silva",
    "email": "maria@exemplo.com",
    "role": "USER",
    "createdAt": "2026-05-01T12:00:00.000Z"
  },
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

#### `POST /api/v1/auth/login` (Público · Rate limit: 10 req/min)
Autentica usuário, grava cookie `HttpOnly` `refresh_token` e retorna `200 OK`. Em falha, retorna `401 UNAUTHORIZED` com mensagem genérica (`Credenciais inválidas.`).

- **Request JSON:**
```json
{
  "email": "maria@exemplo.com",
  "password": "MinhaSenhaForte#2026"
}
```
- **Response `200 OK`:** mesmo formato de `/auth/register`.

#### `POST /api/v1/auth/refresh` (Público · Lê cookie `refresh_token`)
Rotaciona o refresh token na mesma família e emite novo `accessToken`. Em reuso de token revogado, revoga toda a família, limpa cookie e retorna `401 UNAUTHORIZED`.

- **Request:** sem body (enviar `credentials: 'include'`).
- **Response `200 OK`:** mesmo formato de `/auth/register`.

#### `POST /api/v1/auth/logout` (Público · Lê cookie `refresh_token`)
Revoga o refresh token atual e limpa o cookie.

- **Request:** sem body (enviar `credentials: 'include'`).
- **Response:** `204 No Content`.

#### `GET /api/v1/auth/me` (Autenticado)
Retorna dados do usuário autenticado (sem `passwordHash`).

- **Response `200 OK`:**
```json
{
  "user": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "name": "Maria Silva",
    "email": "maria@exemplo.com",
    "role": "USER",
    "createdAt": "2026-05-01T12:00:00.000Z"
  }
}
```

---

### 3.2 Contas Bancárias (`/api/v1/accounts`) — Autenticado

#### `GET /api/v1/accounts`
- **Query Params:** `includeArchived` (`boolean`, default `false`).
- **Response `200 OK`:**
```json
{
  "data": [
    {
      "id": "b1a7a8f2-4a8e-4e92-8e4f-7b25f1f0c111",
      "name": "Conta Principal",
      "institution": "Nubank",
      "type": "CHECKING",
      "color": "#820AD1",
      "isArchived": false,
      "createdAt": "2026-05-01T12:00:00.000Z",
      "updatedAt": "2026-05-01T12:00:00.000Z"
    }
  ]
}
```

#### `POST /api/v1/accounts`
- **Request JSON:**
```json
{
  "name": "Conta Principal",
  "institution": "Nubank",
  "type": "CHECKING",
  "color": "#820AD1"
}
```
- **Response `201 Created`:** `{ "data": { ...AccountDto } }`.

#### `PATCH /api/v1/accounts/:id`
- **Request JSON (todos os campos opcionais):**
```json
{
  "name": "Nubank PF",
  "institution": "Nu Pagamentos",
  "type": "CHECKING",
  "color": "#820AD1",
  "isArchived": false
}
```
- **Response `200 OK`:** `{ "data": { ...AccountDto } }`.

#### `DELETE /api/v1/accounts/:id`
Soft delete da conta.
- **Response:** `204 No Content`.

---

### 3.3 Cartões de Crédito & Faturas (`/api/v1/credit-cards` e `/api/v1/statements`) — Autenticado

#### `GET /api/v1/credit-cards`
- **Query Params:** `includeArchived` (`boolean`, default `false`).
- **Response `200 OK`:**
```json
{
  "data": [
    {
      "id": "a2c8d3e4-1111-4444-8888-222233334444",
      "accountId": "b1a7a8f2-4a8e-4e92-8e4f-7b25f1f0c111",
      "name": "Mastercard Black",
      "lastFourDigits": "9876",
      "creditLimitCents": 1000000,
      "closingDay": 10,
      "dueDay": 17,
      "isArchived": false,
      "createdAt": "2026-05-01T12:00:00.000Z",
      "updatedAt": "2026-05-01T12:00:00.000Z"
    }
  ]
}
```

#### `POST /api/v1/credit-cards`
- **Request JSON:**
```json
{
  "name": "Mastercard Black",
  "accountId": "b1a7a8f2-4a8e-4e92-8e4f-7b25f1f0c111",
  "lastFourDigits": "9876",
  "creditLimitCents": 1000000,
  "closingDay": 10,
  "dueDay": 17
}
```
- **Response `201 Created`:** `{ "data": { ...CreditCardDto } }`.

#### `PATCH /api/v1/credit-cards/:id`
- **Request JSON (campos opcionais):** `name`, `accountId`, `lastFourDigits`, `creditLimitCents`, `closingDay`, `dueDay`, `isArchived`.
- **Response `200 OK`:** `{ "data": { ...CreditCardDto } }`.

#### `DELETE /api/v1/credit-cards/:id`
Soft delete do cartão.
- **Response:** `204 No Content`.

#### `GET /api/v1/credit-cards/:id/statements`
Lista faturas do cartão já totalizando `totalAmountCents` e `itemsCount` de transações ativas não canceladas.
- **Query Params:** `year` (`integer`, 2000..2100, opcional).
- **Response `200 OK`:**
```json
{
  "data": [
    {
      "id": "f4c0c200-1111-4444-9999-aaaaaaaaaaaa",
      "creditCardId": "a2c8d3e4-1111-4444-8888-222233334444",
      "referenceYear": 2026,
      "referenceMonth": 5,
      "closingOn": "2026-05-10",
      "dueOn": "2026-05-17",
      "status": "OPEN",
      "paidAt": null,
      "totalAmountCents": 133340,
      "itemsCount": 2,
      "createdAt": "2026-05-01T12:00:00.000Z",
      "updatedAt": "2026-05-01T12:00:00.000Z"
    }
  ]
}
```

#### `GET /api/v1/statements/:statementId`
Retorna detalhes da fatura, dados resumidos do cartão e a lista de transações vinculadas.
- **Response `200 OK`:**
```json
{
  "data": {
    "id": "f4c0c200-1111-4444-9999-aaaaaaaaaaaa",
    "creditCardId": "a2c8d3e4-1111-4444-8888-222233334444",
    "referenceYear": 2026,
    "referenceMonth": 5,
    "closingOn": "2026-05-10",
    "dueOn": "2026-05-17",
    "status": "OPEN",
    "paidAt": null,
    "totalAmountCents": 3334,
    "itemsCount": 1,
    "creditCard": {
      "id": "a2c8d3e4-1111-4444-8888-222233334444",
      "name": "Mastercard Black",
      "lastFourDigits": "9876"
    },
    "transactions": [ /* TransactionDto[] */ ],
    "createdAt": "2026-05-01T12:00:00.000Z",
    "updatedAt": "2026-05-01T12:00:00.000Z"
  }
}
```

#### `POST /api/v1/statements/:statementId/pay`
Marca a fatura como `PAID` com `paidAt` atual e confirma automaticamente transações `PENDING` vinculadas que possuam `amountCents != null`.
- **Request:** sem body.
- **Response `200 OK`:** `{ "data": { ...StatementDto } }`.

---

### 3.4 Categorias (`/api/v1/categories`) — Autenticado

#### `GET /api/v1/categories`
Retorna as categorias padrão do sistema (`isSystem: true`) + categorias customizadas do usuário. Quando `type` é `EXPENSE` ou `INCOME`, inclui automaticamente categorias `BOTH` (ex.: `"Outros"`).
- **Query Params:** `type` (`EXPENSE | INCOME`, opcional).
- **Response `200 OK`:**
```json
{
  "data": [
    {
      "id": "c1111111-2222-3333-4444-555555555555",
      "name": "Alimentação",
      "type": "EXPENSE",
      "icon": "utensils",
      "color": "#F97316",
      "isSystem": true,
      "createdAt": "2026-05-01T12:00:00.000Z",
      "updatedAt": "2026-05-01T12:00:00.000Z"
    }
  ]
}
```

#### `POST /api/v1/categories`
Cria categoria customizada (`isSystem: false`). Nome duplicado (case-insensitive) retorna `409 CONFLICT`.
- **Request JSON:**
```json
{
  "name": "Pets",
  "type": "EXPENSE",
  "icon": "paw-print",
  "color": "#10B981"
}
```
- **Response `201 Created`:** `{ "data": { ...CategoryDto } }`.

#### `PATCH /api/v1/categories/:id`
Edita categoria customizada. Categorias do sistema retornam `403 FORBIDDEN`.
- **Request JSON (opcionais):** `name`, `type`, `icon`, `color`.
- **Response `200 OK`:** `{ "data": { ...CategoryDto } }`.

#### `DELETE /api/v1/categories/:id`
Soft delete de categoria customizada. Categorias do sistema retornam `403 FORBIDDEN`.
- **Response:** `204 No Content`.

---

### 3.5 Transações & Parcelamentos (`/api/v1/transactions` e `/api/v1/installment-groups`) — Autenticado

#### `GET /api/v1/transactions`
Lista transações paginadas. Quando `month` ou `to` é informado, materializa automaticamente e de forma idempotente as recorrências ativas até o fim do período (limitado a +12 meses).

- **Query Params:**
  - `month`: `YYYY-MM` (opcional; tem precedência sobre `from`/`to`)
  - `from`, `to`: `YYYY-MM-DD` (opcionais)
  - `dateMode`: `settlement` (default — **Regime de Caixa**) | `occurred` (**Regime de Competência**)
  - `type`: `INCOME | EXPENSE`
  - `status`: `PENDING | CONFIRMED | CANCELLED`
  - `categoryId`, `accountId`, `creditCardId`, `statementId`: UUID
  - `paymentMethod`: `PaymentMethod`
  - `search`: texto livre (busca case-insensitive em `description` e `notes`)
  - `page` (default `1`), `pageSize` (default `20`, máx. `100`)

- **Response `200 OK`:**
```json
{
  "data": [
    {
      "id": "9f1e2d3c-4b5a-6789-abcd-ef0123456789",
      "type": "EXPENSE",
      "status": "CONFIRMED",
      "amountCents": 15075,
      "currency": "BRL",
      "description": "Supermercado",
      "notes": "Compras da semana",
      "occurredOn": "2026-05-05",
      "settlementOn": "2026-05-05",
      "paymentMethod": "PIX",
      "categoryId": "c1111111-2222-3333-4444-555555555555",
      "accountId": "b1a7a8f2-4a8e-4e92-8e4f-7b25f1f0c111",
      "creditCardId": null,
      "statementId": null,
      "installmentGroupId": null,
      "installmentNumber": null,
      "totalInstallments": null,
      "recurrenceRuleId": null,
      "recurrenceOccurrenceOn": null,
      "category": {
        "id": "c1111111-2222-3333-4444-555555555555",
        "name": "Alimentação",
        "type": "EXPENSE",
        "icon": "utensils",
        "color": "#F97316",
        "isSystem": true
      },
      "account": {
        "id": "b1a7a8f2-4a8e-4e92-8e4f-7b25f1f0c111",
        "name": "Conta Principal",
        "type": "CHECKING",
        "color": "#820AD1"
      },
      "creditCard": null,
      "createdAt": "2026-05-05T14:20:00.000Z",
      "updatedAt": "2026-05-05T14:20:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "total": 1,
    "totalPages": 1
  }
}
```

#### `GET /api/v1/transactions/:id`
- **Response `200 OK`:** `{ "data": { ...TransactionDto } }`.

#### `POST /api/v1/transactions` (Suporta header `Idempotency-Key`)
Cria transação simples (à vista, confirmada ou pendente — inclusive `PENDING` com `amountCents: null`). Se `paymentMethod === "CREDIT"`, exige `creditCardId`, resolve/faz upsert da fatura correspondente e define `statementId` + `settlementOn = statement.dueOn`.

- **Request JSON:**
```json
{
  "type": "EXPENSE",
  "status": "PENDING",
  "amountCents": null,
  "description": "Conta de Energia",
  "notes": "Aguardando fechamento do mês",
  "occurredOn": "2026-05-15",
  "settlementOn": "2026-05-20",
  "paymentMethod": "BOLETO",
  "categoryId": "c1111111-2222-3333-4444-555555555555",
  "accountId": "b1a7a8f2-4a8e-4e92-8e4f-7b25f1f0c111",
  "creditCardId": null
}
```
- **Response `201 Created`:** `{ "data": { ...TransactionDto } }`.

#### `POST /api/v1/transactions/installments` (Suporta header `Idempotency-Key`)
Cria compra parcelada no cartão de crédito em uma única transação atômica (`InstallmentGroup` + N `CreditCardStatement`s + N `Transaction`s). O resto da divisão inteira vai para a 1ª parcela.

- **Request JSON:**
```json
{
  "description": "Monitor 4K",
  "totalAmountCents": 10000,
  "totalInstallments": 3,
  "purchaseOn": "2026-05-05",
  "categoryId": "c1111111-2222-3333-4444-555555555555",
  "creditCardId": "a2c8d3e4-1111-4444-8888-222233334444",
  "notes": "Loja online",
  "status": "CONFIRMED"
}
```
- **Response `201 Created`:**
```json
{
  "data": {
    "installmentGroup": {
      "id": "e1111111-2222-3333-4444-555555555555",
      "description": "Monitor 4K",
      "totalAmountCents": 10000,
      "totalInstallments": 3,
      "currency": "BRL",
      "purchaseOn": "2026-05-05",
      "creditCardId": "a2c8d3e4-1111-4444-8888-222233334444",
      "createdAt": "2026-05-05T14:20:00.000Z",
      "updatedAt": "2026-05-05T14:20:00.000Z"
    },
    "transactions": [ /* 3 TransactionDto com amountCents: 3334, 3333, 3333 */ ]
  }
}
```

#### `PATCH /api/v1/transactions/:id`
Atualiza campos permitidos (`type`, `status`, `amountCents`, `description`, `notes`, `occurredOn`, `settlementOn`, `paymentMethod`, `categoryId`, `accountId`, `creditCardId`).
- **Response `200 OK`:** `{ "data": { ...TransactionDto } }`.

#### `POST /api/v1/transactions/:id/confirm`
Confirma transação `PENDING`. Se a transação estiver com `amountCents: null`, **exige** `amountCents > 0` no body (senão retorna `400 VALIDATION_ERROR`).
- **Request JSON (campos opcionais):**
```json
{
  "amountCents": 18450,
  "settlementOn": "2026-05-20"
}
```
- **Response `200 OK`:** `{ "data": { ...TransactionDto } }`.

#### `POST /api/v1/transactions/:id/cancel`
Marca transação como `CANCELLED`.
- **Response `200 OK`:** `{ "data": { ...TransactionDto } }`.

#### `DELETE /api/v1/transactions/:id`
Soft delete da transação.
- **Response:** `204 No Content`.

#### `DELETE /api/v1/installment-groups/:id`
Soft delete atômico de todas as parcelas ativas pertencentes ao `InstallmentGroup`.
- **Response:** `204 No Content`.

---

### 3.6 Regras de Recorrência (`/api/v1/recurrences`) — Autenticado

#### `GET /api/v1/recurrences`
- **Query Params:** `includeInactive` (`boolean`, default `false`).
- **Response `200 OK`:**
```json
{
  "data": [
    {
      "id": "d1111111-2222-3333-4444-555555555555",
      "type": "EXPENSE",
      "description": "Aluguel",
      "defaultAmountCents": 200000,
      "isAmountUndefined": false,
      "currency": "BRL",
      "categoryId": "c1111111-2222-3333-4444-555555555555",
      "accountId": null,
      "creditCardId": null,
      "paymentMethod": "PIX",
      "frequency": "MONTHLY",
      "intervalValue": 1,
      "intervalUnit": null,
      "startOn": "2026-05-05",
      "endOn": null,
      "dayOfMonth": 5,
      "isActive": true,
      "category": { /* CategorySummaryDto */ },
      "account": null,
      "creditCard": null,
      "createdAt": "2026-05-01T12:00:00.000Z",
      "updatedAt": "2026-05-01T12:00:00.000Z"
    }
  ]
}
```

#### `POST /api/v1/recurrences`
- **Request JSON:**
```json
{
  "type": "EXPENSE",
  "description": "Energia Elétrica",
  "defaultAmountCents": null,
  "isAmountUndefined": true,
  "categoryId": "c1111111-2222-3333-4444-555555555555",
  "accountId": null,
  "creditCardId": null,
  "paymentMethod": "BOLETO",
  "frequency": "MONTHLY",
  "intervalValue": 1,
  "intervalUnit": null,
  "startOn": "2026-05-15",
  "endOn": null,
  "dayOfMonth": 15,
  "isActive": true
}
```
- **Regras:**
  - `isAmountUndefined: true` exige `defaultAmountCents: null`; `isAmountUndefined: false` exige `defaultAmountCents > 0`.
  - `frequency: "CUSTOM"` exige `intervalUnit` (`DAY | WEEK | MONTH | YEAR`).
  - `paymentMethod: "CREDIT"` exige `creditCardId`.
- **Response `201 Created`:** `{ "data": { ...RecurrenceRuleDto } }`.

#### `PATCH /api/v1/recurrences/:id`
Atualiza campos da regra (mesmas validações).
- **Response `200 OK`:** `{ "data": { ...RecurrenceRuleDto } }`.

#### `DELETE /api/v1/recurrences/:id`
Soft delete da regra (`deletedAt` + `isActive = false`), preservando transações já materializadas.
- **Response:** `204 No Content`.

#### `POST /api/v1/recurrences/materialize`
Materializa ocorrências `PENDING` de forma idempotente até a data `until` (default: fim do mês UTC atual; máximo: +12 meses).
- **Request JSON (opcional):**
```json
{
  "until": "2026-05-31"
}
```
- **Response `200 OK`:**
```json
{
  "data": {
    "until": "2026-05-31",
    "createdCount": 2,
    "skippedCount": 0
  }
}
```

---

### 3.7 Dashboard Mensal (`/api/v1/dashboard`) — Autenticado

#### `GET /api/v1/dashboard/summary`
Materializa recorrências até o fim do mês solicitado e agrega receitas, despesas, saldo confirmado/projetado, pendências indefinidas, categorias, faturas com vencimento no mês e próximas pendências.

- **Query Params:**
  - `month`: `YYYY-MM` (default: mês UTC atual)
  - `dateMode`: `settlement` (default — **Regime de Caixa**) | `occurred` (**Regime de Competência**)

- **Response `200 OK`:**
```json
{
  "period": {
    "month": "2026-05",
    "from": "2026-05-01",
    "to": "2026-05-31",
    "dateMode": "settlement"
  },
  "totals": {
    "incomeConfirmedCents": 500000,
    "incomePendingCents": 0,
    "incomeTotalCents": 500000,
    "expenseConfirmedCents": 0,
    "expensePendingCents": 200000,
    "expenseTotalCents": 200000,
    "balanceConfirmedCents": 500000,
    "balanceProjectedCents": 300000,
    "undefinedPendingCount": 1
  },
  "expensesByCategory": [
    {
      "categoryId": "c2222222-2222-3333-4444-555555555555",
      "name": "Moradia",
      "color": "#6366F1",
      "icon": "home",
      "totalCents": 200000,
      "percentage": 100,
      "count": 1
    }
  ],
  "incomesByCategory": [
    {
      "categoryId": "c3333333-2222-3333-4444-555555555555",
      "name": "Salário",
      "color": "#10B981",
      "icon": "briefcase",
      "totalCents": 500000,
      "percentage": 100,
      "count": 1
    }
  ],
  "statements": [
    {
      "statementId": "f4c0c200-1111-4444-9999-aaaaaaaaaaaa",
      "creditCardId": "a2c8d3e4-1111-4444-8888-222233334444",
      "cardName": "Visa Infinite",
      "status": "OPEN",
      "closingOn": "2026-05-10",
      "dueOn": "2026-05-17",
      "totalAmountCents": 100000,
      "itemsCount": 1
    }
  ],
  "upcomingPending": [
    {
      "id": "9f1e2d3c-4b5a-6789-abcd-ef0123456789",
      "description": "Aluguel",
      "type": "EXPENSE",
      "amountCents": 200000,
      "settlementOn": "2026-05-05",
      "category": {
        "id": "c2222222-2222-3333-4444-555555555555",
        "name": "Moradia",
        "color": "#6366F1",
        "icon": "home"
      },
      "paymentMethod": "PIX"
    }
  ]
}
```

#### `GET /api/v1/dashboard/cashflow`
Retorna série mensal ordenada cronologicamente para gráficos de evolução (Recharts).

- **Query Params:**
  - `months`: inteiro `1..24` (default `6`)
  - `endMonth`: `YYYY-MM` (default: mês UTC atual)
  - `dateMode`: `settlement` (default) | `occurred`

- **Response `200 OK`:**
```json
{
  "dateMode": "settlement",
  "series": [
    {
      "month": "2026-01",
      "incomeConfirmedCents": 0,
      "incomePendingCents": 0,
      "expenseConfirmedCents": 0,
      "expensePendingCents": 0,
      "balanceProjectedCents": 0
    },
    {
      "month": "2026-05",
      "incomeConfirmedCents": 500000,
      "incomePendingCents": 0,
      "expenseConfirmedCents": 0,
      "expensePendingCents": 200000,
      "balanceProjectedCents": 300000
    }
  ]
}
```

---

## 4. Dicionário de Enums e Regras de Formatação (Frontend)

### 4.1 Enums Exatos Aceitos e Retornados em JSON

| Enum | Valores Literais |
|---|---|
| `UserRole` | `USER`, `ADMIN` |
| `AccountType` | `CHECKING`, `SAVINGS`, `DIGITAL_WALLET`, `CASH`, `INVESTMENT`, `OTHER` |
| `CategoryType` | `INCOME`, `EXPENSE`, `BOTH` |
| `TransactionType` | `INCOME`, `EXPENSE` |
| `TransactionStatus` | `PENDING`, `CONFIRMED`, `CANCELLED` |
| `PaymentMethod` | `PIX`, `DEBIT`, `CREDIT`, `CASH`, `BOLETO`, `BANK_TRANSFER`, `OTHER` |
| `StatementStatus` | `OPEN`, `CLOSED`, `PAID` |
| `RecurrenceFrequency` | `DAILY`, `WEEKLY`, `MONTHLY`, `YEARLY`, `CUSTOM` |
| `RecurrenceIntervalUnit` | `DAY`, `WEEK`, `MONTH`, `YEAR` |
| `DateMode` | `settlement` (Regime de Caixa), `occurred` (Regime de Competência) |

### 4.2 Formatação de Moeda (Centavos inteiros)
- Todos os valores monetários trafegam como **inteiros em centavos** (`number` ou `null`). Ex.: `15075` = `R$ 150,75`.
- **Exibição no Frontend:** `new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)`.
- **Entrada no formulário:** converter string monetária para centavos inteiros com `Math.round(parsedFloat * 100)` ou parsing de dígitos (sempre enviar inteiro positivo para a API).
- Quando `amountCents === null` (transação `PENDING` indefinida), exibir badge `"A definir"` / `"Valor pendente"` e abrir ação de confirmação exigindo preenchimento do valor.

### 4.3 Formatação de Datas Financeiras (`"YYYY-MM-DD"`)
- **Nunca** fazer `new Date("2026-05-05")` para formatar em fuso local no browser (no Brasil UTC-3, isso exibe `04/05/2026`!).
- **Regra obrigatória no Frontend:** formatar `"YYYY-MM-DD"` fazendo `split('-')` (`const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`;`) ou usando `Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' })`.
- Campos de timestamp (`createdAt`, `updatedAt`, `paidAt`) são ISO-8601 UTC (`2026-05-05T14:20:00.000Z`) e podem ser exibidos no fuso local do usuário.

---

## 5. Resultado das Validações Executadas (Passo 3)

| Validação | Comando | Resultado |
|---|---|---|
| Typecheck Monorepo | `npm run typecheck` | **Aprovado** (`@financas/api` e `@financas/web`, 0 erros) |
| Build Monorepo | `npm run build` | **Aprovado** (`prisma generate && tsc` + `vite build`, 0 erros) |
| Testes Unitários (Domínio Puro) | `npm test` | **23/23 aprovados** (`installments`, `statements`, `recurrences`, `date-money`) |
| Testes de Integração (PostgreSQL real) | `npm test` | **8/8 aprovados** (`auth` + reuso de refresh, `multi-tenant` anti-IDOR, `transactions/installments/statements/idempotency`, `recurrences/dashboard` Caixa vs Competência) |
| Integridade do Seed após testes | Verificação SQL | **14 categorias padrão preservadas**, **0 usuários de teste remanescentes** |

---

## 6. Instruções de Handoff para o Chat de Frontend (Passo 4)

1. **Não alterar `apps/api/`** — todos os contratos REST e regras financeiras estão completos e validados.
2. **Criar cliente HTTP centralizado** em `apps/web/src/lib/api.ts`:
   - Base URL via `import.meta.env.VITE_API_URL` (`http://localhost:3333/api/v1`).
   - Anexar `Authorization: Bearer <token>` em memória.
   - Enviar `credentials: 'include'` nas chamadas de autenticação (`/auth/*`).
   - Implementar *interceptor* de `401` com fila/mutex de refresh único (`POST /auth/refresh`) para evitar colisão de rotação de refresh token.
   - Anexar `Idempotency-Key: crypto.randomUUID()` nos formulários de criação de transação e parcelamento.
3. **Invalidar caches do TanStack Query de forma coordenada:**
   - Após criar/editar/confirmar/cancelar/deletar transação, parcelamento, recorrência ou pagar fatura, invalidar queries `['transactions']`, `['dashboard']` e `['statements']`.
4. **Telas MVP recomendadas no Passo 4:**
   - Autenticação (`/login`, `/register` tratando `403 REGISTRATION_DISABLED`).
   - Dashboard Mensal (seletor de mês + toggle **Regime de Caixa / Competência**, cards de resumo, alerta de `undefinedPendingCount`, gráficos por categoria e fluxo de caixa Recharts, resumo de faturas e lista de próximas pendências com confirmação rápida).
   - Movimentações (filtros completos, paginação, modal de transação simples, modal de parcelamento no cartão, confirmação rápida de pendentes indefinidas e exclusão de parcela/grupo).
   - Cadastros: Contas Bancárias, Cartões de Crédito & Faturas (com detalhe e botão "Pagar Fatura"), Categorias (respeitando `isSystem: true` como somente leitura) e Recorrências.

---

## 7. Atualizações — Onda 2 (Multi-filtros, Totalizador, Filtros Dashboard & Configurações)

Todas as evoluções da Onda 2 são **100% aditivas e retrocompatíveis** com o contrato da Fase 1 (nenhuma migration de banco foi necessária).

### 7.1 Convenção de Query Params Multi-valor
Todos os novos filtros plurais aceitam na query string qualquer um dos três formatos (espaços, itens vazios e duplicatas são removidos automaticamente):
- **CSV:** `?categoryIds=uuid1,uuid2`
- **Parâmetro repetido:** `?categoryIds=uuid1&categoryIds=uuid2`
- **Valor único:** `?categoryIds=uuid1`

### 7.2 Evolução de `GET /api/v1/transactions`

#### Novos Query Params (Mantendo Todos os Singulares)
| Parâmetro | Tipo | Regras |
|---|---|---|
| `months` | lista de `YYYY-MM` (máx. 24) | Suporta meses não consecutivos (ex.: `months=2026-01,2026-05`). **Precedência de período:** `months` > `month` > `from`/`to`. Materializa recorrências até o último dia do maior mês informado (respeitando limite seguro de +12 meses). |
| `types` | lista de `TransactionType` | `INCOME`, `EXPENSE`. Se `type` também for enviado, combina ambos sem duplicatas. |
| `statuses` | lista de `TransactionStatus` | `PENDING`, `CONFIRMED`, `CANCELLED`. Combina com `status` se ambos forem enviados. |
| `categoryIds` | lista de UUID (máx. 50) | Combina com `categoryId` se ambos forem enviados. |
| `accountIds` | lista de UUID (máx. 50) | Combina com `accountId` se ambos forem enviados. |
| `creditCardIds` | lista de UUID (máx. 50) | Combina com `creditCardId` se ambos forem enviados. |
| `paymentMethods` | lista de `PaymentMethod` | Combina com `paymentMethod` se ambos forem enviados. |

#### Novo Bloco `summary` no Response `200 OK`
Calculado em `BigInt` exato sobre **todo o conjunto filtrado** (independente de `page`/`pageSize`). Transações com `status === "CANCELLED"` não entram nos somatórios monetários, mas são contabilizadas em `cancelledCount`.

```json
{
  "data": [ /* TransactionDto[] da página atual */ ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "total": 42,
    "totalPages": 3
  },
  "summary": {
    "totalCount": 42,
    "incomeConfirmedCents": 500000,
    "incomePendingCents": 0,
    "incomeTotalCents": 500000,
    "expenseConfirmedCents": 120000,
    "expensePendingCents": 85000,
    "expenseTotalCents": 205000,
    "netTotalCents": 295000,
    "undefinedAmountCount": 2,
    "cancelledCount": 1
  }
}
```

### 7.3 Filtros Opcionais no Dashboard (`GET /api/v1/dashboard/summary` e `/cashflow`)

Quando nenhum filtro é enviado, ambos mantêm o comportamento padrão (visão geral completa do período).

#### Novos Query Params Opcionais (em `/summary` e `/cashflow`)
- `types`: lista de `INCOME | EXPENSE`
- `statuses`: lista de `PENDING | CONFIRMED` (`CANCELLED` nunca entra nos totais do dashboard)
- `categoryIds`: lista de UUID
- `accountIds`: lista de UUID
- `creditCardIds`: lista de UUID (em `/summary`, filtra também o array `statements` pelas faturas dos cartões selecionados)
- `paymentMethods`: lista de `PaymentMethod`

#### Novo Campo `appliedFilters` no Response `200 OK` (em `/summary` e `/cashflow`)
Sempre presente com arrays explícitos (vazios `[]` quando não filtrados) para sincronização do estado da UI:

```json
{
  "appliedFilters": {
    "types": [],
    "statuses": ["CONFIRMED"],
    "categoryIds": ["c1111111-2222-3333-4444-555555555555"],
    "accountIds": [],
    "creditCardIds": ["a2c8d3e4-1111-4444-8888-222233334444"],
    "paymentMethods": []
  }
}
```

### 7.4 Configurações da Conta (`/api/v1/auth/me` e `/api/v1/auth/change-password`)

#### `PATCH /api/v1/auth/me` (Autenticado)
Atualiza nome e/ou e-mail do usuário autenticado. Exige pelo menos `name` ou `email`.
- Alterar apenas `name`: **não exige** `currentPassword`.
- Alterar `email` (quando diferente do e-mail atual normalizado): **exige** `currentPassword` (`400 VALIDATION_ERROR` se omitida, `401 UNAUTHORIZED` se incorreta, `409 CONFLICT` se e-mail já estiver em uso por outro usuário ativo).
- Grava auditoria `UPDATE_PROFILE` (sem senhas).

- **Request JSON:**
```json
{
  "name": "Maria Oliveira",
  "email": "maria.nova@exemplo.com",
  "currentPassword": "MinhaSenhaForte#2026"
}
```
- **Response `200 OK`:**
```json
{
  "user": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "name": "Maria Oliveira",
    "email": "maria.nova@exemplo.com",
    "role": "USER",
    "createdAt": "2026-05-01T12:00:00.000Z"
  }
}
```

#### `POST /api/v1/auth/change-password` (Autenticado · Rate limit: 10 req/min · Enviar `credentials: 'include'`)
Altera a senha com Argon2id, **revoga todos os refresh tokens ativos** do usuário (desconectando outros dispositivos), cria nova sessão em nova `familyId`, atualiza o cookie `HttpOnly` `refresh_token` e retorna novo `accessToken`.
- Senha atual incorreta → `401 UNAUTHORIZED` (`Senha atual incorreta.`) + auditoria `CHANGE_PASSWORD_FAILED`.
- `newPassword === currentPassword` → `400 VALIDATION_ERROR`.
- Sucesso → auditoria `CHANGE_PASSWORD`.

- **Request JSON:**
```json
{
  "currentPassword": "MinhaSenhaForte#2026",
  "newPassword": "NovaSenhaSuperForte#2027"
}
```
- **Response `200 OK`:**
```json
{
  "user": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "name": "Maria Oliveira",
    "email": "maria.nova@exemplo.com",
    "role": "USER",
    "createdAt": "2026-05-01T12:00:00.000Z"
  },
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

> **Nota para o Frontend:** ao concluir `POST /api/v1/auth/change-password`, atualizar imediatamente o `accessToken` e `user` mantidos em memória com os valores retornados no response `200`.

### 7.5 Resultado das Validações Executadas (Onda 2)

| Validação | Comando | Resultado |
|---|---|---|
| Typecheck Monorepo | `npm run typecheck` | **Aprovado** (`@financas/api` e `@financas/web`, 0 erros) |
| Compilação TypeScript da API | `npx --workspace=apps/api tsc` | **Aprovado** (0 erros) |
| Testes Unitários | `npm test` | **27/27 aprovados** (23 da Fase 1 + 4 de `csvOrArraySchema`) |
| Testes de Integração (PostgreSQL real) | `npm test` | **12/12 aprovados** (8 da Fase 1 + 4 da Onda 2: multi-filtros/summary, filtros dashboard, `PATCH /auth/me`, `POST /auth/change-password`) |
| Integridade do Seed após testes | Verificação SQL | **14 categorias padrão preservadas**, **0 usuários de teste remanescentes** |

---

## 8. Atualizações Fase 2 / Onda 3 (Patrimônio, Metas, Lista de Desejos & Calendário Unificado)

Todas as evoluções da Fase 2 / Onda 3 são **100% aditivas e retrocompatíveis**, operando sobre a migration `20261204153540_phase2_goals_wishlist_balance`.

### 8.1 Novos Enums da Fase 2 (JSON)

| Enum | Valores Literais |
|---|---|
| `GoalType` | `MONTHLY_SAVINGS`, `MONTHLY_SPENDING_CAP`, `LONG_TERM_SAVINGS` |
| `GoalStatus` | `ACTIVE`, `COMPLETED`, `ARCHIVED` |
| `WishlistPriority` | `LOW`, `MEDIUM`, `HIGH` |
| `WishlistStatus` | `WANTING`, `PURCHASED`, `DISCARDED` |
| `WishlistTrafficLight` | `GREEN`, `YELLOW`, `RED` |
| `CalendarEventKind` | `TRANSACTION`, `STATEMENT_DUE`, `STATEMENT_CLOSING` |

### 8.2 Patrimônio / Saldo Inicial (`UserDto`, `PUT /auth/me/initial-balance` e `Dashboard.netWorth`)

#### Campos Aditivos em `UserDto`
Todos os endpoints de Auth que retornam `user` (`register`, `login`, `refresh`, `GET /auth/me`, `PATCH /auth/me`, `POST /auth/change-password`, `PUT /auth/me/initial-balance`) passam a incluir:

```json
{
  "user": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "name": "Maria Silva",
    "email": "maria@exemplo.com",
    "role": "USER",
    "initialBalanceCents": 100000,
    "initialBalanceOn": "2026-04-01",
    "createdAt": "2026-05-01T12:00:00.000Z"
  }
}
```

#### `PUT /api/v1/auth/me/initial-balance` (Autenticado)
Define ou remove o saldo inicial do usuário. Aceita `0` e valores negativos (cheque especial). Exige paridade estrita: ambos preenchidos ou ambos `null` (caso contrário retorna `400 VALIDATION_ERROR`). Grava auditoria `UPDATE_INITIAL_BALANCE`.

- **Request JSON (definir):**
```json
{
  "initialBalanceCents": 100000,
  "initialBalanceOn": "2026-04-01"
}
```
- **Request JSON (remover):**
```json
{
  "initialBalanceCents": null,
  "initialBalanceOn": null
}
```
- **Response `200 OK`:** `{ "user": { ...UserDto } }`.

#### Novo Bloco `netWorth` em `GET /api/v1/dashboard/summary`
Retorna `null` se o usuário não tiver saldo inicial configurado. Quando configurado, é calculado em `BigInt` sobre o patrimônio global do usuário (Regime de Caixa `settlementOn >= initialBalanceOn`, ignorando `CANCELLED` e filtros parciais do dashboard):

```json
{
  "netWorth": {
    "initialBalanceCents": 100000,
    "initialBalanceOn": "2026-04-01",
    "currentBalanceCents": 650000,
    "periodEndConfirmedBalanceCents": 250000,
    "periodEndProjectedBalanceCents": 220000
  }
}
```

### 8.3 Metas Financeiras (`/api/v1/goals`) — Autenticado

#### `GET /api/v1/goals`
- **Query Params (opcionais):** `type` (`GoalType`), `status` (`GoalStatus`), `includeArchived` (`boolean`, default `false`).
- **Response `200 OK`:**
```json
{
  "data": [
    {
      "id": "g1111111-2222-3333-4444-555555555555",
      "type": "MONTHLY_SAVINGS",
      "status": "ACTIVE",
      "name": "Economia Padrão",
      "targetAmountCents": 150000,
      "currentAmountCents": 0,
      "currency": "BRL",
      "referenceYear": null,
      "referenceMonth": null,
      "targetOn": null,
      "notes": null,
      "createdAt": "2026-05-01T12:00:00.000Z",
      "updatedAt": "2026-05-01T12:00:00.000Z"
    }
  ]
}
```

#### `GET /api/v1/goals/overview`
- **Query Params:** `month` (`YYYY-MM`, default mês UTC atual).
- Materializa recorrências até o fim do mês, aplica precedência obrigatória (**override mensal ativo** → **meta padrão ativa**) e retorna o panorama mensal + metas de longo prazo enriquecidas.
- **Response `200 OK`:**
```json
{
  "month": "2026-05",
  "monthlyFlow": {
    "incomeConfirmedCents": 500000,
    "incomePendingCents": 0,
    "incomeTotalCents": 500000,
    "expenseConfirmedCents": 200000,
    "expensePendingCents": 0,
    "expenseTotalCents": 200000,
    "confirmedSavingsCents": 300000,
    "projectedSavingsCents": 300000,
    "undefinedPendingCount": 0,
    "availableForWishlistCents": 50000
  },
  "monthlySavings": {
    "goal": { /* FinancialGoalDto */ },
    "isDefault": false,
    "targetAmountCents": 250000,
    "projectedSavingsCents": 300000,
    "percentage": 120,
    "remainingToGoalCents": 0,
    "isOnTrack": true
  },
  "monthlySpendingCap": null,
  "longTermGoals": [
    {
      "id": "g2222222-2222-3333-4444-555555555555",
      "type": "LONG_TERM_SAVINGS",
      "status": "ACTIVE",
      "name": "Reserva de Emergência",
      "targetAmountCents": 100000,
      "currentAmountCents": 40000,
      "currency": "BRL",
      "referenceYear": null,
      "referenceMonth": null,
      "targetOn": "2026-11-01",
      "notes": null,
      "createdAt": "2026-05-01T12:00:00.000Z",
      "updatedAt": "2026-05-01T12:00:00.000Z",
      "remainingAmountCents": 60000,
      "progressPercentage": 40,
      "monthsRemaining": 6,
      "suggestedMonthlyContributionCents": 10000
    }
  ]
}
```

#### `POST /api/v1/goals`
- **Request JSON (meta mensal padrão ou override):**
```json
{
  "type": "MONTHLY_SAVINGS",
  "name": "Economia Especial Maio",
  "targetAmountCents": 250000,
  "referenceYear": 2026,
  "referenceMonth": 5,
  "replaceExisting": true
}
```
- **Request JSON (meta de longo prazo):**
```json
{
  "type": "LONG_TERM_SAVINGS",
  "name": "Reserva de Emergência",
  "targetAmountCents": 100000,
  "currentAmountCents": 40000,
  "targetOn": "2026-11-01",
  "notes": "Meta de 6 meses de custo fixo"
}
```
- **Regras:** `LONG_TERM_SAVINGS` exige `targetOn` e proíbe `referenceYear/Month`. Metas mensais proíbem `targetOn` e exigem par `(referenceYear, referenceMonth)` ou ambos nulos. Se já houver meta mensal ativa conflitante e `replaceExisting` for `false`, retorna `409 CONFLICT`; se `replaceExisting: true`, arquiva a anterior atomicamente antes de criar.
- **Response `201 Created`:** `{ "data": { ...FinancialGoalDto } }`.

#### `PATCH /api/v1/goals/:id`
- **Request JSON (opcionais):** `name`, `targetAmountCents`, `currentAmountCents`, `targetOn`, `status`, `notes`.
- **Response `200 OK`:** `{ "data": { ...FinancialGoalDto } }`.

#### `POST /api/v1/goals/:id/contribute`
Registra aporte (`deltaCents > 0`) ou retirada (`deltaCents < 0`) em meta `LONG_TERM_SAVINGS` não arquivada. Impede saldo negativo (`400 VALIDATION_ERROR`) e atualiza automaticamente `status` entre `ACTIVE` e `COMPLETED`.
- **Request JSON:**
```json
{
  "deltaCents": 60000
}
```
- **Response `200 OK`:** `{ "data": { ...FinancialGoalDto } }`.

#### `DELETE /api/v1/goals/:id`
Soft delete (`deletedAt` + `status = 'ARCHIVED'`).
- **Response:** `204 No Content`.

### 8.4 Lista de Desejos (`/api/v1/wishlist`) — Autenticado

#### `GET /api/v1/wishlist`
- **Query Params (opcionais):** `month` (`YYYY-MM`, default mês UTC atual), `status` (`WishlistStatus`), `priority` (`WishlistPriority`).
- Ordenado por `status` (`WANTING` → `PURCHASED` → `DISCARDED`), `priority` (`HIGH` → `MEDIUM` → `LOW`) e `createdAt` desc.
- **Response `200 OK`:**
```json
{
  "context": {
    "month": "2026-05",
    "availableForWishlistCents": 100000,
    "monthlySavingsTargetCents": null,
    "monthlySpendingCapCents": null,
    "undefinedPendingCount": 1
  },
  "data": [
    {
      "id": "w1111111-2222-3333-4444-555555555555",
      "name": "Teclado Mecânico",
      "priceCents": 50000,
      "plannedInstallments": 1,
      "currency": "BRL",
      "priority": "HIGH",
      "status": "WANTING",
      "targetMonth": "2026-05",
      "url": "https://loja.exemplo.com/teclado",
      "notes": null,
      "purchasedAt": null,
      "purchasedTransactionId": null,
      "createdAt": "2026-05-01T12:00:00.000Z",
      "updatedAt": "2026-05-01T12:00:00.000Z",
      "viability": {
        "monthlyImpactCents": 50000,
        "remainingAfterPurchaseCents": 50000,
        "remainingMarginPercent": 50,
        "trafficLight": "GREEN",
        "reason": "Cabe com folga na meta do mês (>= 30% de margem restante).",
        "hasUndefinedPendingWarning": true
      }
    }
  ]
}
```

#### `POST /api/v1/wishlist`
- **Request JSON:**
```json
{
  "name": "Teclado Mecânico",
  "priceCents": 50000,
  "plannedInstallments": 1,
  "priority": "HIGH",
  "targetMonth": "2026-05",
  "url": "https://loja.exemplo.com/teclado",
  "notes": "Switch tátil"
}
```
- **Response `201 Created`:** `{ "data": { ...WishlistItemDto } }`.

#### `PATCH /api/v1/wishlist/:id`
- **Request JSON (opcionais):** `name`, `priceCents`, `plannedInstallments`, `priority`, `status`, `targetMonth`, `url`, `notes`.
- **Regra de integridade:** ao mudar `status` para `WANTING` ou `DISCARDED`, `purchasedAt` e `purchasedTransactionId` são limpos (`null`) automaticamente; ao mudar para `PURCHASED`, `purchasedAt` é preenchido.
- **Response `200 OK`:** `{ "data": { ...WishlistItemDto } }`.

#### `POST /api/v1/wishlist/:id/purchase`
Marca item como `PURCHASED`, define `purchasedAt = now` e opcionalmente vincula a uma transação ativa do usuário (validada anti-IDOR).
- **Request JSON (opcional):**
```json
{
  "purchasedTransactionId": "9f1e2d3c-4b5a-6789-abcd-ef0123456789"
}
```
- **Response `200 OK`:** `{ "data": { ...WishlistItemDto } }`.

#### `DELETE /api/v1/wishlist/:id`
Soft delete (`deletedAt`).
- **Response:** `204 No Content`.

### 8.5 Calendário Financeiro Unificado (`/api/v1/calendar`) — Autenticado

#### `GET /api/v1/calendar`
- **Query Params:** `month` (`YYYY-MM`, default mês UTC atual).
- Materializa recorrências ativas até o fim do mês e agrupa por dia (`days`, ordenado cronologicamente) transações (`TRANSACTION`), vencimentos de faturas (`STATEMENT_DUE`) e fechamentos de faturas (`STATEMENT_CLOSING`).
- **Response `200 OK`:**
```json
{
  "summary": {
    "month": "2026-05",
    "from": "2026-05-01",
    "to": "2026-05-31",
    "totalEvents": 4,
    "pendingCount": 1,
    "undefinedAmountCount": 1,
    "statementsDueCount": 1,
    "incomeTotalCents": 0,
    "expenseTotalCents": 45000
  },
  "days": [
    {
      "date": "2026-05-10",
      "incomeTotalCents": 0,
      "expenseTotalCents": 0,
      "hasPending": false,
      "hasUndefinedAmount": false,
      "events": [
        {
          "kind": "STATEMENT_CLOSING",
          "id": "f4c0c200-1111-4444-9999-aaaaaaaaaaaa",
          "statementId": "f4c0c200-1111-4444-9999-aaaaaaaaaaaa",
          "creditCardId": "a2c8d3e4-1111-4444-8888-222233334444",
          "cardName": "Cartão Calendário",
          "date": "2026-05-10",
          "dueOn": "2026-05-17",
          "status": "OPEN",
          "totalAmountCents": 45000,
          "itemsCount": 1
        }
      ]
    },
    {
      "date": "2026-05-17",
      "incomeTotalCents": 0,
      "expenseTotalCents": 45000,
      "hasPending": false,
      "hasUndefinedAmount": false,
      "events": [
        {
          "kind": "TRANSACTION",
          "id": "9f1e2d3c-4b5a-6789-abcd-ef0123456789",
          "date": "2026-05-17",
          "type": "EXPENSE",
          "status": "CONFIRMED",
          "description": "Compra Cartão",
          "amountCents": 45000,
          "paymentMethod": "CREDIT",
          "category": { /* CategorySummaryDto */ },
          "account": null,
          "creditCard": { /* CreditCardSummaryDto */ },
          "isRecurrent": false,
          "installmentNumber": null,
          "totalInstallments": null
        },
        {
          "kind": "STATEMENT_DUE",
          "id": "f4c0c200-1111-4444-9999-aaaaaaaaaaaa",
          "statementId": "f4c0c200-1111-4444-9999-aaaaaaaaaaaa",
          "creditCardId": "a2c8d3e4-1111-4444-8888-222233334444",
          "cardName": "Cartão Calendário",
          "date": "2026-05-17",
          "closingOn": "2026-05-10",
          "status": "OPEN",
          "totalAmountCents": 45000,
          "itemsCount": 1
        }
      ]
    }
  ]
}
```

### 8.6 Resultado das Validações Executadas (Fase 2 / Onda 3)

| Validação | Comando | Resultado |
|---|---|---|
| Typecheck Monorepo | `npm run typecheck` | **Aprovado** (`@financas/api` e `@financas/web`, 0 erros) |
| Build Monorepo | `npm run build` | **Aprovado** (`prisma generate && tsc` + `vite build`, 0 erros) |
| Testes Unitários | `npm test` | **37/37 aprovados** (27 anteriores + 10 de `goals-wishlist`) |
| Testes de Integração (PostgreSQL real) | `npm test` | **16/16 aprovados** (12 anteriores + 4 da Fase 2: `initial-balance`/`netWorth`, Metas, Wishlist + anti-IDOR, Calendário Unificado) |
| Integridade do Seed após testes | Verificação SQL | **14 categorias padrão preservadas**, **0 usuários de teste remanescentes** |

---

## 9. Atualizações Onda 4 (Recuperação de Senha & Hardening Cloud)

Todas as adições da Onda 4 são **100% aditivas e retrocompatíveis**, operando sobre a migration `20261204164820_phase3_password_reset_tokens`.

### 9.1 Endpoints de Recuperação de Senha (`/api/v1/auth`)

#### `POST /api/v1/auth/forgot-password` (Público · Rate limit: 10 req/min)
Solicita o envio de e-mail transacional com link de redefinição de senha (`/reset-password?token=...`).
- **Segurança & Anti-enumeração:** retorna **sempre `200 OK`** com a mesma mensagem neutra independentemente de o e-mail estar cadastrado ou ativo.
- Para usuários ativos: invalida atomicamente tokens anteriores não utilizados, persiste **apenas SHA-256** do novo token em `password_reset_tokens` com expiração de `PASSWORD_RESET_TTL_MINUTES` (padrão `30` minutos), grava auditoria `PASSWORD_RESET_REQUESTED` e dispara e-mail via `EMAIL_PROVIDER` (`console` em dev/test ou `resend` em produção).

- **Request JSON:**
```json
{
  "email": "maria@exemplo.com"
}
```
- **Response `200 OK`:**
```json
{
  "message": "Se o e-mail estiver cadastrado, enviaremos um link para redefinição de senha."
}
```

#### `POST /api/v1/auth/reset-password` (Público · Rate limit: 10 req/min · Enviar `credentials: 'include'`)
Valida o token único recebido no link, redefine a senha com **Argon2id**, consome o token atomicamente (`updateMany WHERE usedAt IS NULL AND expiresAt > NOW()`), **revoga todos os `refresh_tokens` ativos do usuário**, limpa eventual cookie `refresh_token` e grava auditoria `PASSWORD_RESET_COMPLETED`.

- **Request JSON:**
```json
{
  "token": "a1b2c3d4e5f6...",
  "newPassword": "NovaSenhaForte#2027"
}
```
- **Response `200 OK`:**
```json
{
  "message": "Senha redefinida com sucesso. Faça login com sua nova senha."
}
```
- **Response `400 VALIDATION_ERROR` (token inexistente, já usado, substituído ou expirado):**
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Link de recuperação inválido ou expirado. Solicite um novo link.",
    "details": []
  }
}
```

> **Nota para o Frontend (Onda 4):** criar rotas públicas `/forgot-password` (formulário de e-mail exibindo a mensagem neutra de sucesso) e `/reset-password` (lendo `?token=` da query string, exibindo formulário de nova senha e confirmação, redirecionando para `/login` após `200 OK`).

### 9.2 Novas Variáveis de Ambiente e Hardening Cloud

| Variável | Padrão | Finalidade |
|---|---|---|
| `APP_WEB_URL` | `http://localhost:5173` | URL base da SPA usada para compor o link `${APP_WEB_URL}/reset-password?token=...`. |
| `EMAIL_PROVIDER` | `console` | Provedor de e-mail: `console` (dev/test) ou `resend` (produção). |
| `RESEND_API_KEY` | *(opcional)* | Chave de API do Resend (**obrigatória** quando `EMAIL_PROVIDER=resend`). |
| `EMAIL_FROM` | `Financas Pessoais <onboarding@resend.dev>` | Remetente exibido nos e-mails transacionais. |
| `PASSWORD_RESET_TTL_MINUTES` | `30` | Validade do link de redefinição (`5..120` minutos). |
| `COOKIE_SAME_SITE` | `lax` | `lax` (mesmo domínio raiz / local) ou `none` (Frontend e API em domínios diferentes; força `Secure=true`). |
| `TRUST_PROXY` | `false` | Habilita `trustProxy` no Fastify (`true` obrigatório atrás de Render/Railway/Fly.io). |

- **Redação de Logs:** adicionados `*.newPassword` e `*.currentPassword` ao `logger.redact.paths`.
- **Limpeza de Cookies:** `reply.clearCookie` em `/refresh`, `/logout` e `/reset-password` agora envia explicitamente `path`, `sameSite` e `secure` idênticos aos de emissão.
- **Guia de Produção:** ver `docs/deploy_cloud.md` (Supabase/Neon + Resend + Render/Railway/Fly.io + Vercel/Cloudflare Pages).

### 9.3 Resultado das Validações Executadas (Onda 4)

| Validação | Comando | Resultado |
|---|---|---|
| Typecheck Monorepo | `npm run typecheck` | **Aprovado** (`@financas/api` e `@financas/web`, 0 erros) |
| Build Monorepo | `npm run build` | **Aprovado** (`prisma generate && tsc` + `vite build`, 0 erros) |
| Testes Unitários | `npm test` | **37/37 aprovados** |
| Testes de Integração (PostgreSQL real) | `npm test` | **18/18 aprovados** (16 anteriores + 2 da Onda 4: anti-enumeração, invalidação de token anterior, uso único, revogação de sessões e login com nova senha) |
| Integridade do Seed após testes | Verificação SQL | **14 categorias padrão preservadas**, **0 usuários de teste remanescentes** |

---

## 10. Edição de Grupos de Parcelamento (`GET/PATCH /api/v1/installment-groups/:id`)

### 10.1 Herança Automática de Conta Padrão do Cartão no Crédito
- Em **`POST /api/v1/transactions`**: quando `paymentMethod === "CREDIT"` e `accountId` não for informado (`undefined`), a API herda automaticamente `creditCard.accountId ?? null`.
- Em **`POST /api/v1/transactions/installments`** (e em alterações estruturais de `PATCH /api/v1/installment-groups/:id`): cada parcela recebe automaticamente `accountId = creditCard.accountId ?? null`.

### 10.2 `GET /api/v1/installment-groups/:id` (Autenticado)
Retorna os metadados do grupo de parcelamento, todas as parcelas ativas (`deletedAt: null`) ordenadas por `installmentNumber` asc e o indicador `hasPaidStatement` (`true` se qualquer parcela ativa não-cancelada estiver vinculada a uma fatura com `status === "PAID"`).

- **Response `200 OK`:**
```json
{
  "data": {
    "installmentGroup": {
      "id": "e1111111-2222-3333-4444-555555555555",
      "description": "Cadeira Gamer",
      "totalAmountCents": 30000,
      "totalInstallments": 3,
      "currency": "BRL",
      "purchaseOn": "2026-05-05",
      "creditCardId": "a2c8d3e4-1111-4444-8888-222233334444",
      "createdAt": "2026-05-05T14:20:00.000Z",
      "updatedAt": "2026-05-05T14:20:00.000Z"
    },
    "transactions": [ /* TransactionDto[] ordenadas por installmentNumber asc */ ],
    "hasPaidStatement": false
  }
}
```
- **Anti-IDOR:** retorna `404 NOT_FOUND` se o grupo não existir ou pertencer a outro usuário.

### 10.3 `PATCH /api/v1/installment-groups/:id` (Autenticado)
Atualiza atomicamente todo o parcelamento (em `prisma.$transaction` com criação de faturas em lote via `ensureStatementsForCardBatch` e atualização O(1) das parcelas).

- **Request JSON (todos os campos opcionais; exige pelo menos 1 campo):**
```json
{
  "description": "Cadeira Gamer Corrigida",
  "categoryId": "c1111111-2222-3333-4444-555555555555",
  "notes": "Garantia estendida",
  "purchaseOn": "2026-05-15",
  "creditCardId": "a2c8d3e4-1111-4444-8888-222233334444",
  "totalAmountCents": 10000,
  "status": "CONFIRMED"
}
```
- **Comportamento por Tipo de Edição:**
  - **Não-estrutural (`description`, `categoryId`, `notes`, `status`):** sempre permitida mesmo se houver fatura paga; atualiza o grupo e todas as parcelas ativas não-canceladas em um único `updateMany`.
  - **Estrutural (`purchaseOn`, `creditCardId`, `totalAmountCents`):** recalcula as faturas do cartão alvo para `1..totalInstallments`, realoca cada parcela ativa pelo seu `installmentNumber` (atualizando `occurredOn`, `settlementOn`, `statementId`, `creditCardId`, `accountId` padrão do cartão e a nova divisão exata em centavos via `splitInstallments`).
- **Response `200 OK`:** mesmo formato de `GET /api/v1/installment-groups/:id` (`{ data: { installmentGroup, transactions, hasPaidStatement } }`).
- **Response `409 CONFLICT` (Trava Contábil de Fatura Paga):**
```json
{
  "error": {
    "code": "CONFLICT",
    "message": "Não é possível alterar data, cartão ou valor de um parcelamento que já possui fatura paga. Você ainda pode editar descrição, categoria ou observações.",
    "details": []
  }
}
```

### 10.4 Notas de Handoff para o Frontend
1. Ao clicar em **Editar** sobre uma transação com `installmentGroupId !== null`, oferecer ao usuário a opção de editar **o parcelamento inteiro** (`GET` + `PATCH /api/v1/installment-groups/:id`) ou apenas aquela parcela individual (`PATCH /api/v1/transactions/:id`).
2. Quando `hasPaidStatement === true` no retorno de `GET /api/v1/installment-groups/:id`, desabilitar os campos `purchaseOn`, `creditCardId` e `totalAmountCents` no formulário exibindo um aviso explicativo, mantendo `description`, `categoryId`, `notes` e `status` editáveis.
3. Após concluir `PATCH /api/v1/installment-groups/:id`, invalidar as queries `['transactions']`, `['dashboard']`, `['statements']`, `['calendar']` e `['goals']`.

### 10.5 Resultado das Validações Executadas (Etapa 1 — Edição de Parcelamentos)

| Validação | Comando | Resultado |
|---|---|---|
| Typecheck Monorepo | `npm run typecheck` | **Aprovado** (`@financas/api` e `@financas/web`, 0 erros) |
| Build Monorepo | `npm run build` | **Aprovado** (`prisma generate && tsc` + `vite build`, 0 erros) |
| Testes Unitários | `npm test` | **37/37 aprovados** |
| Testes de Integração (PostgreSQL real) | `npm test` | **22/22 aprovados** (19 anteriores + 3 novos: herança `accountId` + `GET /installment-groups/:id` anti-IDOR, recálculo estrutural em `PATCH`, trava contábil `409` vs edição não-estrutural `200`) |
| Integridade do Seed após testes | Verificação SQL | **14 categorias padrão preservadas**, **0 usuários de teste remanescentes** |

---

## 11. Sincronização de Movimentações ao Excluir e Editar Recorrências

### 11.1 Herança Automática de Conta Padrão do Cartão no Crédito
- Em **`POST /api/v1/recurrences`** e **`PATCH /api/v1/recurrences/:id`**: quando `paymentMethod === "CREDIT"` e `accountId` não for informado (`undefined`), a regra herda automaticamente `creditCard.accountId ?? null` (propagado também às movimentações materializadas).

### 11.2 Exclusão de Recorrência com Sincronização (`DELETE /api/v1/recurrences/:id`)
Faz soft delete da regra (`deletedAt = now`, `isActive = false`) e sincroniza as movimentações geradas pela regra dentro de uma única transação atômica, **sempre protegendo** transações vinculadas a faturas com `status === "PAID"`.

- **Query Params:**
  - `deleteTransactions`: `"PENDING_ONLY"` *(default)* | `"ALL"` | `"NONE"`
    - `"PENDING_ONLY"`: soft delete apenas nas movimentações `PENDING` da regra que não estejam em fatura `PAID`; preserva todas as `CONFIRMED`.
    - `"ALL"`: soft delete em todas as movimentações ativas (`PENDING` e `CONFIRMED`) da regra que não estejam em fatura `PAID`; protege e contabiliza em `preservedPaidTransactionsCount` as que estiverem em fatura `PAID`.
    - `"NONE"`: remove apenas a regra e mantém todas as movimentações já geradas.
- **Response `200 OK`:**
```json
{
  "data": {
    "deletedRecurrenceId": "d1111111-2222-3333-4444-555555555555",
    "deleteTransactions": "PENDING_ONLY",
    "deletedTransactionsCount": 2,
    "preservedPaidTransactionsCount": 0
  }
}
```

### 11.3 Edição / Pausa de Recorrência com Sincronização (`PATCH /api/v1/recurrences/:id`)
Preserva **sempre** transações `CONFIRMED` e transações em fatura `PAID`. Aceita novo campo opcional no body:
- `syncPending`: `boolean` (default `true`). Quando `true`:
  - **Caso A — Pausa (`isActive: true -> false`):** faz soft delete nas movimentações `PENDING` não-pagas da regra (`deletedPendingCount`).
  - **Caso B — Alteração de agenda/pagamento/cartão (`frequency`, `intervalValue`, `intervalUnit`, `startOn`, `endOn`, `dayOfMonth`, `paymentMethod`, `creditCardId`) ou reativação (`isActive: false -> true`):** faz soft delete nas `PENDING` não-pagas e rematerializa atomicamente a regra até `max(fimDoMêsAtualUTC, maiorRecurrenceOccurrenceOnAnterior)` limitado a +12 meses (`deletedPendingCount` + `recreatedPendingCount`), sem duplicar datas `CONFIRMED`.
  - **Caso C — Alteração apenas de metadados/valor (`type`, `description`, `defaultAmountCents`, `isAmountUndefined`, `categoryId`, `accountId`):** atualiza em lote todas as `PENDING` não-pagas (`updatedPendingCount`).

- **Response `200 OK` (100% retrocompatível):**
```json
{
  "data": { /* RecurrenceRuleDto atualizado */ },
  "sync": {
    "updatedPendingCount": 2,
    "deletedPendingCount": 0,
    "recreatedPendingCount": 0
  }
}
```

### 11.4 Resultado das Validações Executadas (Sincronização de Recorrências)

| Validação | Comando | Resultado |
|---|---|---|
| Typecheck Monorepo | `npm run typecheck` | **Aprovado** (`@financas/api` e `@financas/web`, 0 erros) |
| Build Monorepo | `npm run build` | **Aprovado** (`prisma generate && tsc` + `vite build`, 0 erros) |
| Testes Unitários | `npm test` | **37/37 aprovados** |
| Testes de Integração (PostgreSQL real) | `npm test` | **26/26 aprovados** (22 anteriores + 4 novos: `DELETE` `PENDING_ONLY`/`ALL` com proteção `PAID`/`NONE` + herança `accountId`, e `PATCH` sincronizando metadados, agenda e pausa) |
| Integridade do Seed após testes | Verificação SQL | **14 categorias padrão preservadas**, **0 usuários de teste remanescentes** |

---

## 12. Atualizações — Onda 6 (Performance, Redução de Round Trips & Compressão HTTP)

Todas as otimizações da Onda 6 — Etapa 1 são **100% transparentes e retrocompatíveis** com os contratos JSON, precisão monetária em `BigInt`, isolamento multi-tenant `userId` e trilhas de auditoria (`audit_logs`).

### 12.1 Cache em Memória + Deduplicação In-Flight para Materialização de Recorrências
- **Módulo:** `apps/api/src/modules/recurrences/recurrences.service.ts`
- `materializeUserRecurrences(userId, untilIso, options)` mantém um cache em memória por `userId` (`TTL = 5 min`, teto de segurança de `2000` entradas com poda automática) armazenando o maior horizonte `maxUntilIso` já materializado.
- **Deduplicação in-flight:** requisições simultâneas para o mesmo `userId` (ex.: Dashboard chamando `GET /dashboard/summary` e `GET /dashboard/cashflow` em paralelo) compartilham a mesma `Promise` em andamento quando o horizonte em voo cobre o solicitado, eliminando queries duplicadas.
- **Invalidação determinística:** `invalidateRecurrenceMaterializationCache(userId)` (com controle de versão/geração anti-race condition) é chamada automaticamente após commits de `createRecurrence`, `updateRecurrence` e `deleteRecurrence`.
- **Bypass explícito:** `POST /api/v1/recurrences/materialize` passa `{ enforceMaxLimit: true, force: true }`, garantindo revalidação direta no banco quando acionado explicitamente pelo cliente.

### 12.2 Eliminação de Round Trips Sequenciais em Idempotência e Transações
- **`withIdempotency` (`apps/api/src/lib/idempotency.ts`):** no caminho feliz (chave nova), executa diretamente `prisma.idempotencyKey.create(...)` sem `findUnique` prévio — eliminando **1 round trip** em todo `POST /api/v1/transactions` e `POST /api/v1/transactions/installments`. Em caso de colisão `P2002`, consulta `findUnique` preservando integralmente o replay idempotente, o `409 CONFLICT` para payload divergente/concorrente e a limpeza + reuso automático de chaves expiradas.
- **`listTransactions` (`apps/api/src/modules/transactions/transactions.service.ts`):** substituiu `prisma.$transaction([count, findMany, groupBy, count])` por `Promise.all([...])`, permitindo execução paralela das 4 leituras sem `BEGIN/COMMIT` serializado.
- **`createTransaction`, `createInstallmentPurchase` e `updateTransaction`:** verificações independentes de ownership (`assertCategoryAccess`, `assertAccountOwnership`, `assertCreditCardOwnership`) executam em paralelo via `Promise.all`.

### 12.3 Agregações SQL / `groupBy` e Paralelização no Dashboard e Calendário
- **`GET /api/v1/dashboard/summary` (`dashboard.service.ts`):**
  - Totais de faturas (`statements`) migrados de `findMany` para `prisma.transaction.groupBy({ by: ['statementId'], _sum: { amountCents: true }, _count: { _all: true } })`.
  - Cálculo de patrimônio (`netWorth`) migrado de `findMany` (que trafegava todo o histórico desde `initialBalanceOn`) para uma **única query SQL parametrizada** (`prisma.$queryRaw` com `COALESCE(SUM(CASE ...), 0)::bigint`), retornando apenas 1 linha com os deltas exatos (`current_confirmed_delta`, `period_confirmed_delta`, `period_pending_delta`).
  - A agregação de faturas (`groupBy`) e a agregação de patrimônio (`$queryRaw`) executam **em paralelo via `Promise.all`**.
- **`GET /api/v1/calendar` (`calendar.service.ts`):**
  - Totais de faturas (`STATEMENT_DUE` / `STATEMENT_CLOSING`) migrados de `findMany` para `prisma.transaction.groupBy({ by: ['statementId'], _sum: { amountCents: true }, _count: { _all: true } })`.

### 12.4 Compressão HTTP (`@fastify/compress`)
- Registrado `@fastify/compress` em `apps/api/src/server.ts` com `threshold: 1024` e `encodings: ['br', 'gzip']` antes do registro das rotas.
- Respostas JSON acima de `1 KB` (ex.: `/api/v1/transactions`, `/api/v1/dashboard/*`, `/api/v1/calendar`, `/docs/json`) são comprimidas automaticamente quando o cliente envia `Accept-Encoding: br` ou `gzip`.

### 12.5 Resultado das Validações Executadas (Onda 6 — Etapa 1)

| Validação | Comando | Resultado |
|---|---|---|
| Typecheck Monorepo | `npm run typecheck` | **Aprovado** (`@financas/api` e `@financas/web`, 0 erros) |
| Build Monorepo | `npm run build` | **Aprovado** (`prisma generate && tsc` + `vite build`, 0 erros) |
| Testes Unitários | `npm test` | **37/37 aprovados** |
| Testes de Integração (PostgreSQL real) | `npm test` | **30/30 aprovados** (26 anteriores + 4 novos em `performance-wave6.integration.test.ts`: cache/invalidação/dedup in-flight de recorrências, `withIdempotency` otimizado + chave expirada, integridade de `netWorth` SQL + `statements` `groupBy`, compressão HTTP `gzip`) |
| Integridade do Seed após testes | Verificação SQL | **14 categorias padrão preservadas**, **0 usuários de teste remanescentes** |

---

## 13. Ciclo de Vida de Faturas (`OPEN -> CLOSED -> PAID`) & Fechamento Manual

Sem qualquer migration de banco, o enum `StatementStatus` (`OPEN | CLOSED | PAID`) passa a refletir automaticamente o fechamento por data (`closingOn`) e também suporta fechamento manual explícito pelo usuário.

### 13.1 Regra Automática de Status Efetivo (`resolveEffectiveStatementStatus`)
- **Função pura de domínio:** `apps/api/src/domain/statements.ts` (`resolveEffectiveStatementStatus(persistedStatus, closingOnIso, todayIso?)`).
- **Regras:**
  - `PAID` -> sempre retorna `PAID`.
  - `CLOSED` -> sempre retorna `CLOSED` (inclusive quando fechada manualmente antes de `closingOn`).
  - `OPEN` e `todayUtcIso >= closingOnIso` -> retorna automaticamente `CLOSED` (alinhado com `calculateStatementPeriod`, onde compras no dia `closingOn` já entram na fatura seguinte).
  - `OPEN` e `todayUtcIso < closingOnIso` -> retorna `OPEN`.
- **Consistência global na API:** aplicada em `GET /api/v1/credit-cards/:id/statements`, `GET /api/v1/statements/:statementId`, `GET /api/v1/dashboard/summary` (`statements[]`) e `GET /api/v1/calendar` (`STATEMENT_DUE` e `STATEMENT_CLOSING`).
- **Criação de faturas retroativas:** `upsertStatementForCard` e `ensureStatementsForCardBatch` já persistem `status = 'CLOSED'` quando `period.closingOnIso <= todayUtcIso` (e `'OPEN'` caso contrário).
- **Trava contábil preservada:** a proteção estrutural de parcelamentos (`PATCH /api/v1/installment-groups/:id`) e a proteção de sincronização de recorrências (`PATCH/DELETE /api/v1/recurrences/:id`) continuam bloqueando **apenas faturas `PAID`**; faturas `CLOSED` ainda permitem ajustes/lançamentos antes do pagamento.
- **Otimização adicional:** `aggregateStatementTotals` em `statements.service.ts` foi migrado para `transaction.groupBy` (`_sum` + `_count`), eliminando transferências de linhas individuais.

### 13.2 Fechamento Manual de Fatura (`POST /api/v1/statements/:statementId/close`)
- **Autenticação:** Obrigatória (`Bearer` JWT) com validação estrita de ownership (`userId` -> `404 NOT_FOUND` anti-IDOR).
- **Comportamento:**
  - `OPEN -> CLOSED`: atualiza atomicamente no banco para `status = 'CLOSED'` e grava `audit_logs` (`entityType: 'CREDIT_CARD_STATEMENT'`, `action: 'CLOSE'`).
  - `CLOSED -> CLOSED`: operação **idempotente**, retorna `200 OK` com o `StatementDto` atualizado sem regravar auditoria.
  - `PAID`: retorna **`409 CONFLICT`** (`"Não é possível fechar uma fatura que já está paga."`).
  - `POST /api/v1/statements/:statementId/pay` continua aceitando tanto faturas `OPEN` quanto `CLOSED` normalmente.
- **Response `200 OK`:**
```json
{
  "data": {
    "id": "b1111111-2222-3333-4444-555555555555",
    "creditCardId": "c1111111-2222-3333-4444-555555555555",
    "referenceYear": 2026,
    "referenceMonth": 12,
    "closingOn": "2026-12-10",
    "dueOn": "2026-12-17",
    "status": "CLOSED",
    "paidAt": null,
    "totalAmountCents": 12000,
    "itemsCount": 1,
    "createdAt": "2026-12-01T10:00:00.000Z",
    "updatedAt": "2026-12-11T14:30:00.000Z"
  }
}
```
- **Erro `409 CONFLICT` (fatura já paga):**
```json
{
  "error": {
    "code": "CONFLICT",
    "message": "Não é possível fechar uma fatura que já está paga.",
    "details": []
  }
}
```

### 13.3 Resultado das Validações Executadas (Ciclo de Vida de Faturas `CLOSED`)

| Validação | Comando | Resultado |
|---|---|---|
| Typecheck Monorepo | `npm run typecheck` | **Aprovado** (`@financas/api` e `@financas/web`, 0 erros) |
| Build Monorepo | `npm run build` | **Aprovado** (`prisma generate && tsc` + `tsc --noEmit && vite build`, 0 erros) |
| Testes Unitários | `npm test` | **42/42 aprovados** (37 anteriores + 5 novos para `resolveEffectiveStatementStatus`) |
| Testes de Integração (PostgreSQL real) | `npm test` | **31/31 aprovados** (30 anteriores + 1 novo cobrindo `OPEN -> CLOSED` manual idempotente, `CLOSED -> PAID`, `409` em `PAID`, anti-IDOR `404` e resolução automática `CLOSED` por `closingOn` em statements, dashboard e calendário) |
| Integridade do Seed após testes | Verificação SQL | **14 categorias padrão preservadas**, **0 usuários de teste remanescentes** |

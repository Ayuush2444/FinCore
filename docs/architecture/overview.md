# Architecture

```mermaid
flowchart LR
  Browser --> Next
  Next --> Express
  Express --> PostgreSQL
  Worker --> Redis
  Worker --> PostgreSQL
  Worker --> FastAPI
  Simulator --> Express
```

PostgreSQL owns user, wallet, and financial state. Express validates requests, scopes customer resources, and opens PostgreSQL transactions. The Next.js server forwards requests to Express with same-origin API paths. BullMQ schedules retryable maintenance. FastAPI receives bounded historical samples and calculates risk flags with decimal money values. The notification simulator records delivery timestamps in PostgreSQL.

```mermaid
erDiagram
  USERS ||--o{ WALLETS : owns
  USERS ||--o{ SESSIONS : opens
  SESSIONS ||--o{ REFRESH_TOKENS : rotates
  WALLETS ||--o{ LEDGER_ENTRIES : contains
  LEDGER_TRANSACTIONS ||--|{ LEDGER_ENTRIES : posts
  WALLETS ||--o{ HOLDS : reserves
  HOLDS ||--|| PAYMENT_INTENTS : secures
  PAYMENT_INTENTS ||--o{ PROVIDER_EVENTS : receives
  TRANSFERS ||--o{ DISPUTES : referenced
```

A transfer locks both wallet rows in a stable UUID order. Its idempotency record, debit, credit, transfer and audit entry share one SQL transaction. A deferred constraint checks journal balance at commit. Posted journal entries are sealed to their originating database transaction. PostgreSQL NUMERIC values cross the API as decimal strings. The UI converts values to numbers only for chart coordinates.

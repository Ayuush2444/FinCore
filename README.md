# FinCore

FinCore is a local INR digital wallet and payment operations simulator. It uses synthetic customers, an immutable double-entry journal, signed local payment events, and simulated email and SMS delivery.

## Run on Windows

From this folder, with Node 24, Python 3.11, and Docker Desktop running Linux containers:

```powershell
./scripts/setup.ps1
./scripts/start.ps1
./scripts/health-check.ps1
```

Open http://localhost:3000. The local seed password is `Local-FinCore-2026!`. Use `customer@fincore.test`, `recipient@fincore.test`, `support@fincore.test`, `operations@fincore.test`, `finance@fincore.test`, or `platform@fincore.test`. The login screen shows the simulated verification code.

Use the published port reported by the startup script if you override `FINCORE_PORT` in `.env`. The verification workspace uses port 3300 because port 3000 was occupied.

The seeded customer can confirm sensitive actions, then send simulated funds to Demo recipient. Open a payment intent to reserve funds. An operations or finance user can enter its ID in Reconciliation and submit a local success or failure event. Finance can refund a captured intent or reverse a transfer if the destination still has enough available funds.

## Development commands

| Task | Command |
|---|---|
| Next.js | `npm --prefix frontend run dev` |
| Express | `npm --prefix backend run dev` |
| FastAPI | `./.venv/Scripts/python.exe -m uvicorn app.main:app --app-dir analytics-service` |
| BullMQ | `npm --prefix backend run worker` |
| Migration | `npm --prefix backend run migrate` |
| Synthetic seed | `npm --prefix backend run seed` |
| Local quality checks | `./scripts/test.ps1` |
| Database suite | `./scripts/test.ps1 -Integration` |
| Isolated Compose database suite and coverage | `./scripts/test-database.ps1 -Coverage` |
| Browser suite against a running stack | `./scripts/test.ps1 -Browser` |

For browser tests, set `PW_CHANNEL=msedge` in the current PowerShell environment when using an installed Microsoft Edge. Set `FINCORE_BASE_URL` to the published frontend address. The smoke and incident scripts use the same base URL.

For native development, start data services with `docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --wait postgres redis`. Set `DATABASE_URL` to the loopback PostgreSQL URL on port 55432 using your .env password, `REDIS_PORT` to 56379, and `MFA_SECRET` and `WEBHOOK_SECRET` to the local values. Set `FINCORE_DB_TEST=1` only against an isolated synthetic test database.

Node dependencies live in each application's `node_modules/`. Python dependencies live in `.venv/`. Docker bind mounts use `data/`. Regenerate dependency directories on the destination computer.

## Project map

- `frontend/` contains the Next.js workspace and browser tests.
- `backend/` contains the API, SQL migrations, BullMQ worker and PostgreSQL tests.
- `analytics-service/` contains FastAPI calculation and risk endpoints.
- `infrastructure/` and the Compose files contain local networking and monitoring configuration.
- `scripts/` contains PowerShell setup and local recovery commands.
- `docs/` contains the [architecture](docs/architecture/overview.md), [API contract](docs/api/contracts.md), [Windows and recovery guide](docs/deployment/local.md) and [assessment tracker](docs/ASSESSMENT_TRACKER.md).
- `evidence/` contains captured local verification artifacts.

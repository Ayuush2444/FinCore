# FinCore self-evaluation

The evaluator allocates 30 points to functionality, 25 to architecture, and 15 each to maintainability, testing and documentation. The entries below record observed evidence and remaining work.

## Provisional point estimates

These self-evaluation estimates credit the features and evidence observed locally. The evaluator may score the work differently. No points here rely on deployment or remote CI execution.

| Assessment | Function (30) | Architecture (25) | Maintainability (15) | Tests (15) | Documentation (15) | Total |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | 21 | 19 | 12 | 10 | 11 | 73 |
| 02 | 22 | 19 | 12 | 11 | 11 | 75 |
| 03 | 27 | 23 | 13 | 13 | 13 | 89 |
| 04 | 25 | 21 | 12 | 12 | 12 | 82 |
| 05 | 27 | 23 | 13 | 13 | 13 | 89 |
| 06 | 26 | 22 | 13 | 13 | 12 | 86 |
| 07 | 28 | 23 | 13 | 14 | 13 | 91 |
| 08 | 23 | 20 | 12 | 11 | 12 | 78 |
| 09 | 27 | 23 | 13 | 13 | 13 | 89 |
| 10 | 26 | 22 | 13 | 11 | 14 | 86 |
| 11 | 15 | 15 | 10 | 6 | 11 | 57 |
| 12 | 26 | 22 | 13 | 13 | 13 | 87 |
| 13 | 20 | 18 | 11 | 8 | 12 | 69 |
| 14 | 23 | 19 | 12 | 11 | 13 | 78 |
| 15 | 27 | 22 | 12 | 13 | 14 | 88 |

**Provisional total 1217 / 1,500.**

## 01 Financial customer frontend

- **Functionality** Five role-based workspaces, balance cards, monthly transfers, statements and disputes.
- **Architecture** See the [service and data design](architecture/overview.md) and the [assessment notes](assessments/assessment-01/README.md).
- **Maintainability** Setup uses local dependency manifests, versioned SQL and reproducible entry points.
- **Testing** Playwright customer and operations journeys.
- **Documentation** Partial. Broader browser coverage of disputes, finance and platform administration remains.

## 02 Financial REST APIs

- **Functionality** Versioned Express APIs, safe errors, ownership checks and pagination.
- **Architecture** See the [service and data design](architecture/overview.md) and the [assessment notes](assessments/assessment-02/README.md).
- **Maintainability** Setup uses local dependency manifests, versioned SQL and reproducible entry points.
- **Testing** Backend integration and local API smoke.
- **Documentation** Partial. Broader endpoint-specific tests, filtering and reporting exports.

## 03 Double-entry ledger database

- **Functionality** PostgreSQL NUMERIC, sealed two-line journals, deferrable balance checks, foreign keys and holds.
- **Architecture** See the [service and data design](architecture/overview.md) and the [assessment notes](assessments/assessment-03/README.md).
- **Maintainability** Setup uses local dependency manifests, versioned SQL and reproducible entry points.
- **Testing** Backend tests for rollback, immutability and balance.
- **Documentation** Verified. The journal uses one currency. Wallets serve as ledger accounts.

## 04 Financial identity and authorization

- **Functionality** Hashed sessions, refresh rotation, simulated MFA, role access and reauthentication.
- **Architecture** See the [service and data design](architecture/overview.md) and the [assessment notes](assessments/assessment-04/README.md).
- **Maintainability** Setup uses local dependency manifests, versioned SQL and reproducible entry points.
- **Testing** Backend MFA, expiry, reuse and ownership tests. The API smoke signs in to all five roles.
- **Documentation** Verified. The local simulator returns its MFA code to the caller.

## 05 Python financial calculations

- **Functionality** Decimal fee, interest, statement and reconciliation calculations with half-even rounding.
- **Architecture** See the [service and data design](architecture/overview.md) and the [assessment notes](assessments/assessment-05/README.md).
- **Maintainability** Setup uses local dependency manifests, versioned SQL and reproducible entry points.
- **Testing** Pytest and the 10,000-pair analytics benchmark.
- **Documentation** Verified. The benchmark runs in-process. Interest uses actual/365.

## 06 FastAPI risk analytics

- **Functionality** Bounded risk inputs, historical median and velocity. BullMQ loads history and records flags.
- **Architecture** See the [service and data design](architecture/overview.md) and the [assessment notes](assessments/assessment-06/README.md).
- **Maintainability** Setup uses local dependency manifests, versioned SQL and reproducible entry points.
- **Testing** Pytest risk cases and the analytics benchmark.
- **Documentation** Verified. The score uses a fixed synthetic decision-support policy.

## 07 Transfer consistency engine

- **Functionality** Atomic journal posting, ordered wallet row locks, durable idempotency and reversals.
- **Architecture** See the [service and data design](architecture/overview.md) and the [assessment notes](assessments/assessment-07/README.md).
- **Maintainability** Setup uses local dependency manifests, versioned SQL and reproducible entry points.
- **Testing** Backend competing-spend, replay, conflict and reversal tests.
- **Documentation** Verified. Simulated INR only.

## 08 Payment and notification integrations

- **Functionality** Signed local events, holds, deduplication, reconciliation, email and SMS delivery records.
- **Architecture** See the [service and data design](architecture/overview.md) and the [assessment notes](assessments/assessment-08/README.md).
- **Maintainability** Setup uses local dependency manifests, versioned SQL and reproducible entry points.
- **Testing** API smoke, backend replay and failure tests.
- **Documentation** Partial. External sandbox adapters and separate notification retry drills.

## 09 Containerized financial stack

- **Functionality** Six services with project-local data mounts and loopback frontend.
- **Architecture** See the [service and data design](architecture/overview.md) and the [assessment notes](assessments/assessment-09/README.md).
- **Maintainability** Setup uses local dependency manifests, versioned SQL and reproducible entry points.
- **Testing** Compose startup and health logs, API and worker smoke.
- **Documentation** Verified. Docker manages its image cache separately.

## 10 Git and change governance

- **Functionality** Local commits, review template, migration guidance and release process.
- **Architecture** See the [service and data design](architecture/overview.md) and the [assessment notes](assessments/assessment-10/README.md).
- **Maintainability** Setup uses local dependency manifests, versioned SQL and reproducible entry points.
- **Testing** Git history, CONTRIBUTING guide and PR template.
- **Documentation** Verified. Repository-host controls and approval evidence belong to future setup.

## 11 Secure financial CI/CD

- **Functionality** Workflow and local quality scripts, Docker builds, npm audit and environment templates.
- **Architecture** See the [service and data design](architecture/overview.md) and the [assessment notes](assessments/assessment-11/README.md).
- **Maintainability** Setup uses local dependency manifests, versioned SQL and reproducible entry points.
- **Testing** Local build/test results and two npm scans.
- **Documentation** Partial. Remote execution, image and secret scans, release versioning and staging/rollback evidence.

## 12 Ledger and payment testing

- **Functionality** Concurrency, insufficient funds, replay, reversal, rounding, failed settlement, rollback and journal assertions.
- **Architecture** See the [service and data design](architecture/overview.md) and the [assessment notes](assessments/assessment-12/README.md).
- **Maintainability** Setup uses local dependency manifests, versioned SQL and reproducible entry points.
- **Testing** Backend integration, Supertest and pytest.
- **Documentation** Verified. Coverage reports are in the evidence directory. Extended recovery cases and higher route-level coverage remain.

## 13 Financial API contracts

- **Functionality** OpenAPI, Swagger UI, Postman collection and local simulator contract.
- **Architecture** See the [service and data design](architecture/overview.md) and the [assessment notes](assessments/assessment-13/README.md).
- **Maintainability** Setup uses local dependency manifests, versioned SQL and reproducible entry points.
- **Testing** Live Swagger and API checks.
- **Documentation** Partial. Full response schemas and a recorded collection run.

## 14 Secure deployment and recovery

- **Functionality** TLS proxy, private data network, monitoring configuration and authenticated encrypted backup.
- **Architecture** See the [service and data design](architecture/overview.md) and the [assessment notes](assessments/assessment-14/README.md).
- **Maintainability** Setup uses local dependency manifests, versioned SQL and reproducible entry points.
- **Testing** Health logs and isolated backup restoration.
- **Documentation** Partial. Separate staging validation and least-privilege database accounts.

## 15 Financial incident simulation

- **Functionality** Playbook and verified duplicate event, mismatch, failed settlement, rollback and reversal cases.
- **Architecture** See the [service and data design](architecture/overview.md) and the [assessment notes](assessments/assessment-15/README.md).
- **Maintainability** Setup uses local dependency manifests, versioned SQL and reproducible entry points.
- **Testing** PostgreSQL tests, API smoke and risk analytics tests.
- **Documentation** Verified. The controlled [latency drill](incidents/analytics-latency.md) records failed retries, resumed analytics, a high-velocity alert and recovery.

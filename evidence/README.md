# FinCore verification evidence

- `test-results/` contains backend integration, FastAPI, React component and Playwright reports.
- `coverage/` contains backend and analytics coverage data.
- `logs/` contains Compose startup, migrations and health checks.
- `api/` contains the live OpenAPI document, local Swagger checks and smoke output.
- `screenshots/` contains browser captures.
- `ci-cd/` contains two local npm dependency scans.
- `benchmarks/` contains timing and correctness evidence for the Python calculation and risk benchmark.
- `backups/` contains the restore drill output. Encrypted dumps use synthetic data and remain local.
- `incidents/` contains the analytics latency, retry and recovery timeline.

Future CI runs and external infrastructure validation are listed in the [assessment tracker](../docs/ASSESSMENT_TRACKER.md).


# FinCore local completion report

The local implementation is in the FinCore project root. See the [assessment tracker](ASSESSMENT_TRACKER.md) for the current classification of each of the 15 requested assessments.

## Run and rebuild

- Use `./scripts/setup.ps1` to create the local environment and install locked Node dependencies. Use `-RecreatePython` when a virtual environment was copied from another machine.
- Use `./scripts/start.ps1` to build and start the default stack. The local evaluation instance publishes port 3300 because port 3000 was in use.
- Use `./scripts/health-check.ps1` for the service health response and `./scripts/stop.ps1` to stop the local services.
- Use `./scripts/test.ps1` for local checks. Add `-Integration` with `DATABASE_URL` set to an isolated test database, or `-Browser` against a running application. The [README](../README.md) lists individual startup and migration commands.

## Dependency locations

- `frontend/node_modules/` contains Next.js, React, Tailwind, TanStack Query, React Hook Form, Zod, Recharts and browser/component test tooling.
- `backend/node_modules/` contains Express, PostgreSQL client, Zod, BullMQ, Swagger UI, TypeScript and test tooling.
- `.venv/` contains the local Python runtime environment for FastAPI, Pydantic, Uvicorn, pytest, HTTPX and coverage.
- `data/` contains local Compose bind mounts. Docker image and engine storage are managed by the installed Docker Desktop.

The two Node lockfiles and both Python requirements files are checked in. Direct PostgreSQL SQL and the `pg` driver replace an ORM to keep the row locks, monetary arithmetic, and deferred journal constraints visible and reviewable.

## Captured work

The [evidence index](../evidence/README.md) includes backend and analytics automated tests, browser and React component tests, service startup, API smoke checks, npm scans, encrypted restore, TLS readiness and Prometheus metrics. The [incident report](incidents/analytics-latency.md) records the local timeout-and-retry drill. All finance, payment, delivery and user records are synthetic.

The local run passed 10 backend tests, 3 FastAPI tests, 2 React component tests, and 3 Playwright scenarios. The backend suite reported 76.38% line coverage for the modules it loaded. The analytics suite reported 98% statement coverage. Both npm audit reports had zero advisories at execution time.

The tracked gaps include broader frontend and API test coverage, complete schema contracts and Postman run evidence, external sandbox adapter verification, and future repository-hosted CI controls. The [Windows setup and recovery guide](deployment/local.md) describes local and future deployment steps.

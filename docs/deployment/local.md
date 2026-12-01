# Windows setup and recovery

Install prerequisites separately if missing. Use Node 24, Python 3.11 and a running Docker Desktop with Linux containers. Open PowerShell at the copied project root and run `./scripts/setup.ps1`, then `./scripts/start.ps1`. The setup script creates fresh local secrets. Recreate copied dependency directories on the destination machine with the lockfiles and requirements. Copy the source, manifests, docs, evidence, and desired local Git metadata. Treat the database directory and generated secrets as machine-specific.

If the transferred folder includes a copy of `.venv`, use `./scripts/setup.ps1 -RecreatePython` to replace it with one built by the destination computer's Python. The setup script runs npm ci for both Node projects.

Use `./scripts/health-check.ps1` to check the service and `./scripts/stop.ps1` to stop it. Data lives under `data/` in the workspace. Docker manages its image cache separately.

If port 3000 is occupied, set `FINCORE_PORT` in `.env` to an available loopback port. Use the address reported by the startup script, and set `FINCORE_BASE_URL` accordingly for browser tests.

## Backup and restore drill

Set `FINCORE_BACKUP_PASSPHRASE` in the current shell using a development-only secret. Run `node scripts/recovery.mjs backup` and then `node scripts/recovery.mjs verify <encrypted-file>` from the root. Verification authenticates the AES-GCM backup, restores with pg_restore to a disposable database, checks journal invariants, and drops that isolated database. The running database is preserved.

## Optional local HTTPS and monitoring

Supply a locally trusted certificate and private key under `data/tls/cert.pem` and `data/tls/key.pem`. Start with `docker compose -f docker-compose.yml -f docker-compose.tls.yml up --build --wait`. The TLS listener binds to loopback port 8443. Add `-f docker-compose.monitoring.yml` to enable Prometheus at loopback port 9090.

## Future release and rollback

Run validation with separate environment files and project names. Provision deployment infrastructure, trusted certificates, a restricted application database account, and external secret storage on the destination environment. Check the workflow in the destination repository and require human approval before deployment. Record the previously validated image revision and encrypted backup. Use the older image if schema changes remain compatible. Otherwise restore the pre-release backup to a new restricted database, validate balances and settlement history, and switch the deployment after review.

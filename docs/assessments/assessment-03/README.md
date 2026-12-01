# Assessment 03 — Double-entry ledger database

**Verified**

## Implementation

PostgreSQL NUMERIC, sealed two-line journals, deferrable balance checks, foreign keys and holds.

## Acceptance checklist

- [x] Local source and setup are in the workspace.
- [x] Evidence exists for the behavior identified below.
- [x] Local assessment requirements are verified to the extent recorded in the tracker.

## Run and verify

Use the [Windows setup](../../deployment/local.md) and the verification commands in the [project README](../../../README.md). Backend tests for rollback, immutability and balance. See the [evidence index](../../../evidence/README.md).

## Limits or remaining work

The journal uses one currency. Wallets serve as ledger accounts.

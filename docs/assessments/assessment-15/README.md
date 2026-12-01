# Assessment 15 — Financial incident simulation

**Verified**

## Implementation

Playbook and verified duplicate event, mismatch, failed settlement, rollback and reversal cases.

## Acceptance checklist

- [x] Local source and setup are in the workspace.
- [x] Evidence exists for the behavior identified below.
- [x] Local assessment requirements are verified to the extent recorded in the tracker.

## Run and verify

Use the [Windows setup](../../deployment/local.md) and the verification commands in the [project README](../../../README.md). PostgreSQL tests, API smoke and risk analytics tests. See the [evidence index](../../../evidence/README.md).

## Limits or remaining work

The [latency drill](../../incidents/analytics-latency.md) records the timeout, retries, recovery, risk alert and six compensating transactions. The [incident playbook](../../incidents/playbook.md) explains the duplicate event, mismatch and journal checks. These exercises use synthetic data.

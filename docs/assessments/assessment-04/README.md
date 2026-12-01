# Assessment 04 — Financial identity and authorization

**Verified**

## Implementation

Hashed sessions, refresh rotation, simulated MFA, role access and reauthentication.

## Acceptance checklist

- [x] Local source and setup are in the workspace.
- [x] Evidence exists for the behavior identified below.
- [x] Local assessment requirements are verified to the extent recorded in the tracker.

## Run and verify

Use the [Windows setup](../../deployment/local.md) and the verification commands in the [project README](../../../README.md). Backend MFA, expiry, reuse and ownership tests. The API smoke signs in to all five roles. See the [evidence index](../../../evidence/README.md).

## Limits or remaining work

The local simulator returns its MFA code to the caller.

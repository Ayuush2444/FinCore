# Local incident review

Use a synthetic database. Run the PostgreSQL integration test suite and retain the request IDs in its output.

| Scenario | Signal | Containment and verification |
| --- | --- | --- |
| Concurrent transfer spend | One of two withdrawals returns an insufficient funds conflict | Wallet row locks serialize spending. Reverse the successful transfer and compare the closing balance with the opening balance. |
| Duplicate provider event | The repeated event receives a duplicate response | The provider event ID is unique. Check that only one settlement refers to it and the hold is released or captured once. |
| Settlement mismatch | The reconciliation run reports a nonzero variance | Investigate the signed event beside its expected intent amount. A mismatch leaves the intent pending. Submit a new event with the correct amount and ID. |
| Unbalanced journal | PostgreSQL rejects the commit | Leave the deferred balance trigger enabled. Verify no new journal exists and both accounts retain their previous balances. |
| Analytics latency | The worker receives a timeout, retries, and records a terminal failure when retries are exhausted | Verify analytics health and allow the next maintenance cycle to pick up unprocessed transfers. This scenario requires a separate outage drill. |
| Unusual activity | High velocity or an unusual amount raises an alert | Review the transfer series and the rule that triggered the alert. Score is a review aid. Validate the analytics threshold with the FastAPI tests. |

Use the correlation ID to connect request logs with audit events. Record the observed sequence, affected resources, and balance, hold, and settlement state before and after recovery.

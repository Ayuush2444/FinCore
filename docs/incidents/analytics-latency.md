# Analytics timeout and recovery drill

The local analytics container was paused while a seeded customer posted six synthetic INR 1.00 transfers. The worker attempted to analyze pending transfers. The application continued posting and the worker recorded a terminal maintenance failure after retrying. Resuming analytics allowed a subsequent maintenance run to process the batch and flag high velocity.

| Time on 1 December 2026 (IST) | Observation |
| --- | --- |
| 13:46:40 | Paused FastAPI to simulate a dependency that accepted connections without responding. |
| 13:47:01 | PostgreSQL recorded one exhausted maintenance job. |
| 13:47:01 | Resumed FastAPI. |
| 13:47:02 | A later job recorded the high-velocity alert with score 40. |
| 13:47:02 | Finance posted six compensating reversals. The source available balance matched its opening value. |

The transfer and analytics paths use separate transactions. The worker leaves the risk marker unset when analytics fails, which allows a subsequent job to revisit the transfer. The three-second request timeout bounds each attempt, and the queue applies retry backoff. The resulting alert supports operational review.

Repeat on a local synthetic dataset with `node scripts/risk-burst.mjs --latency-drill`. The script resumes analytics during cleanup and compensates the transfers it successfully posted. The evidence log records machine timestamps in UTC.

See [the captured timeline](../../evidence/incidents/analytics-latency.jsonl).

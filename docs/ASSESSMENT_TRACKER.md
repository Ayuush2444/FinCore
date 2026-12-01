# FinCore assessment tracker

**9 implemented and verified in the local scope, 6 partial.** All 15 have project artifacts and an acceptance checklist. Status reflects the local evidence and limits described below. The evaluator assigns scores.

| Assessment | Status | Limits or remaining work |
| --- | --- | --- |
| [01 Financial customer frontend](assessments/assessment-01/README.md) | Partial | Broader browser coverage of disputes, finance and platform administration. |
| [02 Financial REST APIs](assessments/assessment-02/README.md) | Partial | Broader endpoint-specific tests, filtering and reporting exports. |
| [03 Double-entry ledger database](assessments/assessment-03/README.md) | Verified | The journal uses one currency. Wallets serve as ledger accounts. |
| [04 Financial identity and authorization](assessments/assessment-04/README.md) | Verified | The local simulator returns its MFA code to the caller. |
| [05 Python financial calculations](assessments/assessment-05/README.md) | Verified | The benchmark runs in-process. Interest uses actual/365. |
| [06 FastAPI risk analytics](assessments/assessment-06/README.md) | Verified | The score uses a fixed synthetic decision-support policy. |
| [07 Transfer consistency engine](assessments/assessment-07/README.md) | Verified | Simulated INR only. |
| [08 Payment and notification integrations](assessments/assessment-08/README.md) | Partial | External sandbox adapters and separate notification retry drills. |
| [09 Containerized financial stack](assessments/assessment-09/README.md) | Verified | Docker manages its image cache separately. |
| [10 Git and change governance](assessments/assessment-10/README.md) | Verified | Repository-host controls and approval evidence belong to future setup. |
| [11 Secure financial CI/CD](assessments/assessment-11/README.md) | Partial | Remote execution, image and secret scans, release versioning and staging/rollback evidence. |
| [12 Ledger and payment testing](assessments/assessment-12/README.md) | Verified | Extended recovery cases and higher route-level coverage remain. |
| [13 Financial API contracts](assessments/assessment-13/README.md) | Partial | Full response schemas and a recorded collection run. |
| [14 Secure deployment and recovery](assessments/assessment-14/README.md) | Partial | Separate staging validation and least-privilege database accounts. |
| [15 Financial incident simulation](assessments/assessment-15/README.md) | Verified | Incident evidence is limited to the local synthetic stack. |

See the [evidence index](../evidence/README.md) and [self-evaluation](PROJECT_SELF_EVALUATION.md).

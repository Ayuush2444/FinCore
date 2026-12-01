# Access and financial state

| Role | Workspace |
| --- | --- |
| Customer | Own profile, wallets, beneficiaries, transfers, payments, statements, disputes, correction requests, and notifications |
| Support agent | Dispute lifecycle and transfer investigation |
| Operations analyst | Risk alerts, transfer investigation, disputes, reconciliation, settlements, reports and audit |
| Finance administrator | Settlement and ledger summaries, reconciliation, corrections and audit |
| Platform administrator | User access, failed jobs, readiness and audit |

A transfer or payment requires password confirmation for the current session. Reconciliation, provider simulation, posting or rejecting corrections, and modifying user access use the same confirmation check. Access is enforced at Express routes. Customer collections use ownership predicates in SQL. Customers can see the transfer records where they are the sender or recipient.

Wallets represent INR ledger accounts. The simulator clearing account is a system wallet and may carry a negative balance from the synthetic seed. Customer availability is ledger credit minus debit minus active holds. Payment failures release a hold. Successful payments capture it and move funds to clearing. Refunds return the full amount. Reversals compensate a posted transfer if the recipient can cover the amount, preserving both journal histories.

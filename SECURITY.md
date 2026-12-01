# Security

FinCore runs against synthetic data. The local MFA code is returned to the caller by design. Session tokens are random, stored as hashes, short-lived, and rotated. The browser holds tokens in memory. Administrative mutations require a confirmed session and write to the audit trail.

Keep .env, generated certificates, and backup passphrases outside Git. Use bound loopback ports. The default Compose file keeps PostgreSQL and Redis on a private network. Local audit logs record request identifiers, actions, and response status. They do not log request bodies or tokens.

Report issues to the project owner. Review dependency advisories and the assessment tracker before using the project for a live technical review.


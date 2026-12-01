# API contracts

The application exposes Swagger UI at `/api/v1/docs/` and OpenAPI JSON at `/api/v1/openapi.json`. Import [the local Postman collection](FinCore.postman_collection.json) and set its base URL to `http://localhost:3000/api/v1`.

Login returns a challenge and the local simulation code. Exchange that pair at `/auth/mfa` and pass the returned access token as a Bearer token. Refresh rotation invalidates the previous access token. Reusing a consumed refresh token revokes its session. Confirm your password before a sensitive action. The confirmation expires after five minutes.

Send positive money as an INR decimal string with exactly two fraction digits, such as `"500.00"`. Responses carry PostgreSQL decimal values as strings. A transfer posts both journal lines together. A reversal posts a second journal and changes the original transfer's reported state. A payment starts pending and reserves funds. A signed success captures the hold and posts the journal. A failure releases the hold. Finance may refund a captured intent once.

Use a unique `Idempotency-Key` for each transfer, payment, refund or reversal. Retry an ambiguous request with the same key and payload. The API returns the stored successful result. A different payload with the same key returns 409. The key is scoped to actor and operation.

The webhook signature header is `X-FinCore-Signature`. Its value is the Unix time in seconds, a dot, then the hexadecimal HMAC-SHA256 of that timestamp, a dot, and the original UTF-8 JSON bytes. Use the local webhook secret. The five-minute clock tolerance and unique provider event ID handle stale delivery and retries. Distinct events for a terminal intent remain available to reconciliation.

Collection endpoints support bounded limit and offset. Transfers also filter by posted or reversed status. Statements can be read as JSON or downloaded with `format=csv`. CSV results follow the requested page size. Error responses carry `error.code` and `error.requestId`. Common responses include 401 for authentication, 403 for access or confirmation, 404 for missing or unowned resources, 409 for a business conflict, and 422 for invalid input.

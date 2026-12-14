# PostgreSQL rate limiting and security monitoring

## Design and invariants

- Rate-limit state is stored in PostgreSQL `RateLimitBucket`; it is shared by all application instances. Do not replace it with an in-memory limiter.
- Each request increments or initializes its bucket in one `INSERT ... ON CONFLICT DO UPDATE` statement. The reset decision and retry delay use PostgreSQL's `clock_timestamp()`, so concurrent instances use the same clock and cannot independently accept requests beyond the limit.
- IP/account limits use independent keys. Account identifiers are keyed before storage; client IP identity is accepted only from the verified trusted-ingress path. Missing or unverified IP identity fails closed for IP-based gates.
- A denial response includes `retryAfterSeconds` from the database reset time in the detailed limiter API. Existing boolean API callers retain their response behavior.
- If PostgreSQL cannot make the rate-limit decision, handlers must not proceed as though the request were allowed. Depending on the route, the request receives a service-unavailable response or authentication is denied.

## Endpoint policy

Limits use a fixed window. Independent IP and account limits both apply where listed.

| Area | Limit |
| --- | --- |
| Registration (`/api/register`) | 30 per IP and 5 per account per 15 minutes |
| Credentials login (`/api/auth/[...nextauth]`, Auth.js callback and server action) | 30 per IP and 10 per account per 15 minutes |
| Google OAuth initiation | 30 per IP per 15 minutes |
| Email verification / resend | 5 / 3 per request identity per 10 minutes |
| Email 2FA code issue and confirmation | 3 / 8 per request identity per 10 minutes; additional account/email gates apply |
| TOTP setup / confirmation | 5 / 8 per request identity per 10 minutes |
| 2FA recovery start / confirmation | 5 / 8 per request identity per hour; additional email/account gates apply |
| Password reset request / confirmation | 5 / 10 per request identity per hour; additional email/account gates apply |
| Disable 2FA code / disable 2FA / recovery-code generation | 3 per request identity per 10 minutes / 3 per hour / 3 per hour; email/account gates also apply to code issue |
| Session revocation / revoke other sessions | 10 / 5 per signed-in account per 10 minutes |
| Account profile / notification updates | 10 per signed-in account per hour |
| Gmail connect / draft create or update / send | 10 per 10 minutes / 10 per minute / 5 per 5 minutes |
| CV upload / translation | 5 per signed-in account per hour / 30 per request identity per hour |
| Manual job sync | 5 per staff account per day |
| Security monitoring | 30 per verified staff account per minute |

Routes should continue to use the shared helpers in `src/lib/rate-limit.ts` and `src/lib/request-identity.ts`; do not create route-local counters or trust arbitrary forwarding headers.

## Auditing and operations

- The first over-limit request in a bucket window creates a `RATE_LIMIT_DENIED` audit event. Further denied requests in that same window do not create duplicate events.
- Structured warning logs include an opaque key fingerprint and limit metadata, not raw account identifiers or IP addresses. Audit-write and opportunistic-cleanup failures emit explicit structured error logs.
- Expired buckets are deleted only after their reset time is more than one hour old. Cleanup deletes at most 500 bucket rows and 500 stale denial events per batch. Denial audit events are retained for 90 days.
- The application opportunistically attempts cleanup every 100 rate-limit checks per process. For predictable cleanup independent of traffic, run `npm run rate-limit:cleanup` from a separate scheduled job. The runner repeats bounded batches until there is no full batch left, reports totals, and exits non-zero if cleanup fails.
- Do not attach a cron schedule to the web service: its start command runs the application server. A separate Railway job/service must be configured and verified; the current production check did not find a cleanup schedule.
- Verified staff can view aggregate bucket and denial counts, retention settings, and expired buckets from `/admin`. The API is at `/api/admin/security/monitoring`; it does not expose raw account/IP identifiers.

## Verification

```powershell
npm test
npm run typecheck
npm run test:integration
```

Integration tests require `DATABASE_URL` to reference a disposable PostgreSQL database with the project schema. They exercise concurrent increments, expiry and retry-delay calculations, independent identity limits, denial auditing, cleanup retention, monitoring metrics, and the standalone cleanup process. Do not point destructive integration/cleanup tests at production.

Before production release, verify the expected Prisma tables and migration state, test the cleanup job in a non-production environment, and confirm its Railway schedule and logs. Existing tables alone do not prove that the migration ledger is current.

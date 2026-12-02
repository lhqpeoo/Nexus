# Password recovery by email OTP

## Approved scope

Owner approved implementation on 2026-10-16 after choosing OTP rather than an email link.
This feature continues in the existing `fe/`, `be/` and PostgreSQL runtime; it does not
migrate application roots or the database engine. The SQL Server v3 baseline is unchanged.

Traceability: SRS 3.1.1 password recovery, 2.7 `PROFILE.RESET_PASSWORD` (all four actors),
2.8 `UserPasswordReset`, security/audit requirements. The SRS specifies a registered email
and valid new password, but does not mandate OTP or its numerical limits.

Approved implementation policies: six-digit OTP, five-minute lifetime, five failed
attempts, 60-second resend cooldown and five issuances per account/hour. Public recovery
requests return a generic message instead of disclosing whether an email exists (an
explicit proposed deviation from the SRS's nonexistent-email notification).

## Flow and contracts

1. Login links to `#/forgot-password`. Enter the registered email.
2. `POST /api/v1/auth/forgot-password` accepts `{email}` and returns generic instructions.
3. `#/reset-password` accepts email, six-digit code, new password and confirmation.
4. `POST /api/v1/auth/reset-password` verifies the code and changes the password.
5. Success ends all old sessions and directs the user to sign in. It does not issue a
   session, unlock the account or mark its email verified.

OpenAPI: `be/openapi/auth.yaml` (additive v1 endpoints; existing request/response contracts
are unchanged). Both entry points permit anonymous access, retain exact Origin/custom
header protection and a shared IP limit of 30 requests/15 minutes. Account eligibility
and the assigned `PROFILE.RESET_PASSWORD` privilege are rechecked server-side.

The public 202 response does not guarantee SMTP delivery: absent/ineligible/throttled
accounts and mail failures share the same response. Global missing SMTP configuration
returns 503. SMTP failures emit a structured warning with no email/code/credential.
Users can retry after the cooldown. No OTP/password is returned, logged,
placed in URLs, or stored in browser storage. Browser memory holds only email and cooldown
UX state; refreshing the page allows manual email entry.

## Persistence and security

Live metadata was read without writes: PostgreSQL `public.password_reset_tokens` exists
with identity `reset_id`, FK `user_id`, `token_hash`, timestamp WITHOUT time
zone `created_at`, `expires_at`, `used_at`. New columns/indexes are in
`database/migrations/0003_postgres_password_reset.sql`. Applied to the owner-approved
configured Supabase DEV connection on 2026-10-16; see the application record below.
Legacy link-token rows have no OTP digest and cannot be used by this API.

An HMAC using the existing application secret binds the code to purpose, user ID,
normalized email and current password hash. Verification-email OTPs cannot authorize a
password reset. Random opaque `token_hash` values preserve the baseline field without
storing codes. UTC is explicit for existing timestamp WITHOUT time zone fields. New
`revoked_at` uses timestamptz. No audit records are modified/deleted.

Account locking serializes issuance and attempts across processes; a partial unique
index allows at most one outstanding OTP per user. Failed attempts commit. Successful
reset changes password, consumes codes, revokes sessions/refresh tokens, and writes audit
and a minimal `{userId}` outbox payload in one local transaction. Existing session locks
are acquired before the user to match auth. A race with new sessions may produce a
deadlock; the complete transaction retries at most three times for PostgreSQL deadlock/
lock-timeout codes. Other failures roll back. Password hashing happens before SQL locks.
No external call occurs inside that transaction.

The existing outbox worker is not implemented by this task; recording `UserPasswordReset`
does not imply broker publication or notification delivery. Existing DB TLS configuration
and unrelated auth issues are outside this change.

## Applying and verifying

Review `0003_postgres_password_reset.sql` and obtain approval for a named DEV target
before applying it. It adds columns/indexes only and is rerunnable; review any preexisting
same-named objects before applying. Do not apply the SQL Server baseline to PostgreSQL.
There are no new dependencies or secrets; existing SMTP and JWT configuration is reused.

Automated tests use memory stores, a mock PostgreSQL client and a mocked SMTP adapter;
they test replay, expiry, guessing, resend, permissions, transaction rollback/retries,
session revocation and HTTP contracts. They do not establish live multi-connection DB
concurrency or real inbox delivery. Live verification requires the approved migration
and test account/email. Manual checks should cover desktop/mobile, keyboard focus,
pending/disabled/error/success, resend and returning to login.

## Verification completed

- Frontend: `node node_modules/typescript/bin/tsc --noEmit` PASS;
  `node node_modules/vite/bin/vite.js build` PASS.
- Backend: `node node_modules/typescript/bin/tsc` PASS (build and strict source check).
- Backend: `node node_modules/vitest/vitest.mjs run --coverage --configLoader runner`
  PASS: 114 tests, six opt-in live-DB tests skipped. Current configured coverage scope:
  lines/statements 99.61%, branches 94.63%, functions 98.70%; thresholds passed.
  This scope excludes repositories/DTOs/server/most frontend UI; it is not whole-project
  coverage. The reset repository has separate mock-client tests.
- Both app repositories: `git diff --check` PASS.
- The default Vitest config bundler initially hit a sandbox ancestor-directory access
  error; the supported `--configLoader runner` completed without changing dependencies.
- Browser inventory was empty and the in-app browser was unavailable. Three server-rendered
  route checks passed, but desktop/mobile visual parity and interactive browser flows
  remain unverified. No real SMTP message was sent and no DB write/migration was run.
- Read-only DB metadata reports database `postgres`, `SYSTEM_ENV` set to `DEV` in the
  currently configured connection. This does not authorize applying the migration.

## Changed source files

Frontend modified:
`fe/src/components/domains/user/AuthPageShell.tsx`, `fe/src/pages/auth/LoginPage.tsx`,
`fe/src/routes/AppRoutes.tsx`, `fe/src/services/auth.service.ts`, `fe/src/types/auth.ts`,
`fe/tests/auth-client.test.ts`.

Frontend added:
`fe/src/pages/auth/ForgotPasswordPage.tsx`, `fe/src/pages/auth/ResetPasswordPage.tsx`,
`fe/src/services/password-reset.ts`, `fe/tests/password-reset-routes.test.ts`.

Backend modified:
`be/src/app.ts`, `be/src/gateway/index.ts`, `be/src/modules/user/routes/auth.routes.ts`,
`be/src/server.ts`, `be/src/shared/tokens.ts`, `be/src/shared/verification-mailer.ts`,
`be/openapi/auth.yaml`, `be/tests/verification-mailer.test.ts`.

Backend added:
`be/src/modules/user/controllers/password-reset.controller.ts`,
`be/src/modules/user/dto/password-reset.dto.ts`,
`be/src/modules/user/repositories/password-reset.repository.ts`,
`be/src/modules/user/services/password-reset.service.ts`,
`be/src/modules/user/types/password-reset.ts`,
`be/tests/password-reset-memory-store.ts`, `be/tests/password-reset.test.ts`,
`be/tests/password-reset-repository.test.ts`.

Also added: `database/migrations/0003_postgres_password_reset.sql` and this document.
No source was moved/deleted; no dependency changed. Preexisting backend changes to
`.env.example` and `vitest.config.ts` were left intact. Generated build/coverage/cache
outputs remain ignored.

## Migration application record - 2026-10-16

The owner explicitly approved applying migration 0003 directly to the existing Supabase
connection configured in `be/.env`. Preflight and application used that connection;
guards confirmed Supabase hostname, database `postgres` and `SYSTEM_ENV="DEV"`.

- Script SHA-256: `44a3da6184be1d1b29c6a2e7273724f99396d4fda35ec6df56dbf3f66ad07258`.
- Executed the reviewed DDL in a transaction with the script's lock/statement timeouts.
  Verified schema before COMMIT, then verified persistence using a fresh connection.
- PASS: `otp_hash varchar(64)`, `failed_attempts smallint NOT NULL DEFAULT 0`,
  `revoked_at timestamptz`.
- PASS: both indexes are ready/valid; `uq_password_reset_active_otp` is unique with
  the expected unused/unrevoked OTP predicate.
- PASS: OTP digest and failed-attempt CHECK constraints are validated.
- No account passwords were changed, no reset requests or real emails were sent,
  and no rows were deleted. SQL Server baseline and migration SQL are unchanged.
- Earlier verification entries describe the pre-migration implementation run. This
  application removes the schema prerequisite; real inbox/browser end-to-end testing
  is still unverified. No application restart/deployment was performed in this step.

## Migration reapplication record - 2026-10-19

Owner approved reapplying only migration 0003 to the currently configured Supabase DEV
database after read-only diagnosis found the OTP columns/indexes absent. The current
schema differed from the successful 2026-10-16 verification; the reason (different
target or schema reset) has not been established.

- Preflight confirmed database `postgres`, `SYSTEM_ENV="DEV"`, Supabase hostname and
  unchanged script SHA-256 `44a3da6184be1d1b29c6a2e7273724f99396d4fda35ec6df56dbf3f66ad07258`.
- Applied the exact DDL under a transaction, verified columns/indexes/CHECK constraints,
  then committed. Fresh-connection read verification PASS: three OTP columns, two
  ready/valid indexes, including the unique outstanding-OTP index.
- SMTP connection/authentication diagnostic PASS before application; no email was sent.
- No passwords changed, no rows deleted, no frontend/backend source changed, and no
  registration migrations (0001/0002) applied. This document is the only local file
  modified by this reapplication task; migration SQL and baseline are unchanged.
- The owner still needs to retry the forgot-password flow. Live inbox delivery and
  password reset were not exercised by the agent. Registration schema issues found
  during diagnosis remain outside this approved scope.

## Registration OTP schema recovery - 2026-10-19

After the separate forgot-password recovery, the owner explicitly requested restoring
registration/email-verification OTP as well. Applied the existing migrations 0001 and
0002 to the currently configured Supabase connection (database `postgres`,
`SYSTEM_ENV="DEV"`) in one transaction, with verification before COMMIT.

- Preflight PASS: no duplicate normalized usernames/emails, phones or identity numbers;
  the active BUYER role has AUTH.LOGIN. No duplicate data was deleted or rewritten.
- Approved migration hashes:
  `0001_postgres_registration.sql`: `3411258593f067b691bd58f8c4651f932a0a01e293cc430f98afa680806d4832`;
  `0002_postgres_email_otp.sql`: `d0933689216ff0f065e810cd7b1b03168d4673bf9b6db67a498478ae8533d286`.
- Created email_verification_tokens (nine columns including OTP digest and failed
  attempts); added users.email_verification_required and users.email_verified_at.
  Existing accounts default to verification_required=false, as specified by migration
  0001; new registrations explicitly require verification in the existing service.
- Restored four registration uniqueness indexes and the token lookup index. All are
  ready/valid; FK, PK, token-hash UNIQUE and CHECK constraints verified.
- Changed DEFAULT_USER_ROLE from USER to BUYER for future registrations, with the
  migration's SYSTEM.CONFIG.UPDATE audit record. Existing user role assignments and
  passwords were not changed.
- Fresh-connection metadata/read-query verification PASS. No source code, baseline or
  migration script changed. Only this local document was updated for the task.
- No real email sent, account created or live OTP consumed by the agent. The owner
  should test registration/verification using their intended email. Code tests/build
  were not rerun because this step changed only the approved database schema/config.

# Admin overview and WebSocket synchronization

## API and reporting semantics

`GET /api/v1/admin/dashboard?timeRange=today|7days|30days` requires an authenticated `ADMIN` or `SUPPORT` account, preserving the existing staff access rule. Other roles cannot gain access through an unrelated `USER.*` permission. Unknown filters are rejected. Responses use `{statusCode,message,data,timestamp,traceId}`. The endpoint performs only bounded reads in a repeatable-read, read-only transaction; no schema or historical records are modified.

Report boundaries are UTC: today starts at UTC midnight; seven/thirty days include the current partial day and the preceding six/twenty-nine days. The upper boundary is the database observation time and is exclusive. The previous comparison period has exactly the same elapsed duration immediately before the current period. Both periods are returned explicitly.

- GMV means the gross value of **completed orders**, not paid revenue, commission, profit, or the value of unpaid orders. Completion time is `COALESCE(completed_at,created_at)` for legacy orders. Cancelled/refunded orders are excluded because they are not `COMPLETED`. Amounts remain exact whole-VND strings.
- New orders use `orders.created_at`; new users use `users.created_at` and exclude soft-deleted accounts.
- Change is the computed percentage against the previous period. A zero previous value and positive current value returns `null` (no valid growth baseline); zero versus zero returns zero.
- Active auctions and top auctions are current snapshots, deliberately independent of the selected historical period. They require `ACTIVE`, a passed start time and an unexpired end time. Top auctions are ordered by valid bid count. They do not fabricate lifecycle updates.
- Daily chart rows are generated for every UTC date, filling missing values with zero. GMV, new orders and valid bids are independently aggregated. Order-status counts describe orders created in the selected period using their current state.
- Recent events use `COALESCE(occurred_at,created_at)` and exclude soft-deleted events. Missing timestamps never pass directly to `utcTimestamp`; no events are edited/deleted to repair presentation.
- PostgreSQL connectivity latency is measured by a real query. Component health comes only from the latest `system_health_checks` records and always includes its timestamp. An absent or old record is not reported as a fresh healthy measurement. Outbox pending/failed counts and oldest pending time come from the actual queue, without asserting worker uptime or zero lag.

The Admin overview no longer merges mock charts, alerts, auctions or infrastructure statuses. Unsupported commission, shill-bidding and KYC dashboards are not simulated.

## WebSocket protocol

Path: `/api/v1/admin/stream`. Upgrade requires the configured exact Origin. After upgrade, send the existing strict JSON subscribe frame with `accessToken` and allowed topics. Authentication must complete within eight seconds. Acknowledgment remains `admin_stream_connected`; invalidations remain `admin_data_updated`. Tokens are never put in URLs or returned in broadcasts. Payloads contain invalidation topics/version/time only, not dashboard data or internal database IDs.

Only staff roles can subscribe. Each socket receives messages matching its subscribed topics. Session/role/token validity is rechecked at most every fifteen seconds before later delivery; idle sessions are checked by the watcher. Ping/pong detects stale connections; slow consumers are disconnected rather than buffering unbounded messages.

The existing shared PostgreSQL watcher runs every 3.5 seconds **only while clients are subscribed**, with a guard against overlapping queries. It detects changes across users, orders, auction versions/status, bids, payments, event/audit logs, Outbox and health records. Service-published updates remain immediate. This is WebSocket delivery backed by database change detection, not PostgreSQL logical replication or a claim of subsecond detection for every writer.

The FE shares one socket across Admin consumers, coalesces updates, serializes overview requests and preserves the chosen range. Reconnect/auth acknowledgment triggers a refresh to cover missed changes. It reconnects with capped exponential backoff and reauthenticates after session refresh. It never polls dashboard HTTP while connected; a sixty-second visible-page refresh is a fallback while disconnected. Disconnect and failed refresh are shown explicitly; old data is labelled as stale. Unmount clears requests, callbacks, subscriptions and timers.

## Verification

- `tests/admin-dashboard.test.ts`: boundaries, exact amounts, null-safe timestamps, zero baselines, rollback, access control and real response envelope. `NEXUS_ADMIN_DASHBOARD_SQL_TEST=1` enables read-only DEV checks against both SQL and Drizzle Admin repositories.
- `tests/admin-websocket.test.ts`: real localhost WebSockets exercising staff authorization, Origin rejection, topic isolation, revoked sessions and database invalidations.
- `../fe/tests/admin-dashboard.test.ts`: API wiring, actual chart geometry, empty/error states and mocked transport reconnect/debounce cleanup. Mocks are test-only.

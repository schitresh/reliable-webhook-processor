# Webhook Processor

A small service that ingests webhook events, stores them durably, and processes them asynchronously with background workers.

## Quick start

From a clean clone:

```bash
docker compose up --build
```

This starts `postgres`, a one-shot `migrate` service (applies Prisma migrations), the API, two workers (`worker-1`, `worker-2`), and the Next.js web app.

- API: `http://localhost:3001` (health: `GET /health`)
- Web UI: `http://localhost:3000`

No additional setup is required beyond Docker.

To stop:

```bash
docker compose down
```

Add `-v` to also remove the Postgres volume.

## Architecture

1. **Ingest (`POST /webhooks`)** — The API validates the request, stores the event in PostgreSQL as `PENDING`, then returns `202 Accepted`. The event is saved before acknowledging.
2. **Queue in PostgreSQL** — Pending/due events live in `webhook_events`. There is no separate broker; Postgres is the source of truth for both queue state and business state.
3. **Worker claim** — Each worker polls for eligible work and claims one event atomically using `FOR UPDATE SKIP LOCKED`. Eligible means `PENDING` and due, or `PROCESSING` with an expired lease (stale/crashed worker).
4. **Processing** — The worker records a `RUNNING` attempt, applies the `simulate` behavior (for demo scenarios), and heartbeats the lease while working.
5. **Completion/failure** — On success, the worker writes `processed_orders` and marks the event `COMPLETED` in the same ownership-checked DB transaction. On failure, it records the failed attempt and either schedules a retry with backoff (`PENDING` + `next_attempt_at`) or marks the event `FAILED` when the retry budget is exhausted.
6. **Recovery/manual retry** — Expired leases can be reclaimed by another worker (old running attempt marked `INTERRUPTED`). Permanently failed events can be retried manually via `POST /events/:eventId/retry` (fresh budget, attempt count continues).

## Libraries

- **NestJS** — API structure (modules/controllers/services) and a shared codebase for both the HTTP API and worker process.
- **Prisma** — schema, migrations, and normal typed DB access.
- **PostgreSQL (`pg` driver via Prisma)** — durable storage and queue/locking primitives (`FOR UPDATE SKIP LOCKED`, transactions).
- **class-validator / class-transformer** — request validation for webhook payloads.
- **Next.js (React)** — single operations page.
- **Jest + ts-jest** — automated tests (including real-DB reliability tests).

## Correctness guarantees

- **Persist before ack:** the webhook row is inserted before `POST /webhooks` returns `202`.
- **Idempotent ingestion:** `webhook_events.event_id` is unique. Duplicate deliveries return `202` and do not overwrite the original payload.
- **Single business effect:** `processed_orders.event_id` is unique. Successful processing inserts the order row with `ON CONFLICT (event_id) DO NOTHING`.
- **Atomic completion:** the `processed_orders` insert and event `COMPLETED` update happen in the same DB transaction, guarded by worker ownership (`status=PROCESSING` and `locked_by=current worker`).
- **No double active processing:** workers claim events with `FOR UPDATE SKIP LOCKED`, so two workers cannot claim the same row at the same time.
- **Crash recovery:** a claimed event carries a lease (`lease_expires_at`). If a worker dies, the lease expires and another worker can reclaim it. The previous `RUNNING` attempt is marked `INTERRUPTED`.
- **No duplicate row after crash:** if a crash happens before the completion transaction commits, no completed state/order row is committed. If it happens after commit, the event is already completed and the unique order key prevents duplicates.
- **Retry limits:** failures retry with exponential backoff until `MAX_ATTEMPTS` is reached; then the event becomes `FAILED`.
- **Manual retry semantics:** manual retry is only allowed for `FAILED` events, resets the retry budget (`budget_attempts=0`), and keeps `attempt_count`/attempt history.

## Known limitations

- **Polling queue:** workers poll Postgres on an interval (`POLL_INTERVAL_MS`), so processing is not instant and there is extra DB load at high volume.
- **Lease tuning matters:** if `LEASE_MS` is too short, a live but slow worker can lose ownership and the event may be reclaimed (completion is still ownership-checked, but work is wasted). If it is too long, crash recovery is slower.
- **Local single-node Postgres:** the setup assumes one Postgres instance; there is no HA/failover configuration.
- **No delivery auth/signature verification:** webhook requests are accepted based on payload shape only.
- **In-process simulation:** `simulate` is handled by worker code for demo control; real side effects would need outbox/idempotent external calls.
- **No dead-letter/ops tooling beyond basics:** manual retry and the ops page exist, but there are no metrics, alerts, or bulk admin actions.
- **Coarse backoff:** backoff is exponential without jitter; many failed events can retry in waves.

## Decisions

- **Postgres-backed workers instead of Redis/BullMQ:** chosen because the core correctness requirements are DB transactional guarantees. Keeping queue state and business state in Postgres makes claim/complete/recovery easier to reason about and avoids dual-system coordination. Redis/BullMQ would be reasonable for larger throughput or richer queue features, but Postgres would still need to be the final authority for the business row.
- **Unique constraints as final guards:** `webhook_events.event_id` and `processed_orders.event_id` enforce idempotency even under races or retries.
- **Lease + heartbeat + ownership check:** heartbeat keeps long-running work alive (`slow:N`), while ownership checks prevent a stale worker from committing after reclaim.
- **Attempt counters split:** `attempt_count` is total (never resets), `budget_attempts` tracks the current retry budget (resets on manual retry), matching the required retry semantics.
- **Prisma + targeted raw SQL:** Prisma manages schema/migrations/normal queries; raw SQL is used for claim/reclaim/ownership-checked updates where lock/transaction behavior must be explicit.

## Future Development

1. **Add stronger integration tests for reclaim/race timing** — cover lease-expiry reclaim during slow processing and concurrent worker claims under load (highest risk area).
2. **Add metrics and health visibility** — queue depth, oldest pending age, claim/retry/failure counters, and worker heartbeats to make operations diagnosable.
3. **Improve queue efficiency** — add `LISTEN/NOTIFY` (or adaptive polling) to reduce idle polling while keeping the DB as source of truth.
4. **Harden operations** — auth/signature checks for ingestion, rate limits, bulk retry/DLQ controls, and audit metadata.
5. **Productionize runtime** — migration/bootstrapping guardrails, graceful shutdown/drain, structured log shipping, and HA Postgres configuration.

## Demo scripts

```bash
./scripts/duplicate-event.sh
./scripts/temporary-failure.sh
./scripts/permanent-failure.sh
./scripts/parallel-processing.sh
./scripts/worker-crash.sh
./scripts/burst.sh
```

## Tests

```bash
npm run test --workspace=@webhook-processor/api
```

The reliability tests expect a reachable Postgres `DATABASE_URL`.

# Webhook Processor

A small webhook processing service with reliable background workers.

## Stack

- TypeScript
- NestJS (API + worker)
- Next.js (operations page)
- PostgreSQL + Prisma

## Project layout

- `apps/api` — NestJS API and worker
- `apps/web` — Next.js operations page
- `scripts/` — demo scripts
- `artifacts/` — specs and plan

## Run with Docker

```bash
docker compose up --build
```

Services: `postgres`, `migrate`, `api`, `worker-1`, `worker-2`, `web`.

- API: http://localhost:3001/health
- Web: http://localhost:3000

## Local development

```bash
npm install
docker compose up -d postgres
nvm use
export DATABASE_URL="postgresql://postgres:postgres@localhost:5432/webhook_processor?schema=public"
npm run prisma:migrate:deploy --workspace=@webhook-processor/api
npm run dev:api
npm run dev:web
```

Run a worker locally:
```bash
export DATABASE_URL="postgresql://postgres:postgres@localhost:5432/webhook_processor?schema=public"
WORKER_ID=worker-local npm run start:worker:dev --workspace=@webhook-processor/api
```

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

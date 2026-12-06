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
- `artifacts/` — specs and plan

## Local development

Install dependencies:

```bash
npm install
```

Run API:

```bash
npm run dev:api
```

Run web:

```bash
npm run dev:web
```

- API: http://localhost:3001/health
- Web: http://localhost:3000

## Docker

```bash
docker compose up --build
```

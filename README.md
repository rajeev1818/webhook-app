# Webhook Platform

A production-grade webhook delivery platform built from scratch. Handles event ingestion, fan-out delivery to registered endpoints, automatic retries with exponential backoff, dead-letter queuing, idempotency, HMAC request signing, and a full management dashboard.

---

## Architecture

```
┌─────────────┐     POST /events      ┌──────────────────┐
│   Sender    │ ───────────────────►  │   NestJS API     │
│  (your app) │   API key auth        │   :3000          │
└─────────────┘                       └────────┬─────────┘
                                               │ enqueue
                                               ▼
                                      ┌──────────────────┐
                                      │  BullMQ / Redis  │
                                      │  (job queue)     │
                                      └────────┬─────────┘
                                               │ process
                                               ▼
                                      ┌──────────────────┐     HTTP POST     ┌──────────────┐
                                      │ Delivery Worker  │ ─────────────►   │   Customer   │
                                      │ (retry, backoff) │   HMAC signed     │   Endpoint   │
                                      └────────┬─────────┘                   └──────────────┘
                                               │ persist
                                               ▼
                                      ┌──────────────────┐
                                      │   PostgreSQL     │
                                      │ events/attempts  │
                                      └──────────────────┘

┌─────────────┐     JWT auth          ┌──────────────────┐
│  Dashboard  │ ───────────────────►  │   NestJS API     │
│  Next.js    │   manage projects,    │   :3000          │
│  :3001      │   endpoints, keys     └──────────────────┘
└─────────────┘
```

---

## Features

### Delivery engine
- **Fan-out delivery** — one event dispatched to all matching endpoints concurrently via BullMQ
- **Exponential backoff retries** — up to 6 attempts (1s → 2s → 4s → 8s → 16s → 32s)
- **Dead-letter queue** — failed-after-all-retries attempts are marked `DEAD_LETTERED` in Postgres, never silently dropped
- **Event replay** — re-dispatch any past event to all currently matching endpoints
- **Attempt retry** — re-queue a specific failed delivery attempt
- **Outbound rate limiting** — per-endpoint concurrency cap enforced atomically in Redis

### Security
- **HMAC-SHA256 request signing** — every delivery includes `X-Webhook-Signature: v1=<hmac>`, `X-Webhook-Timestamp`, and `X-Webhook-Id` headers
- **API key authentication** — bcrypt-hashed keys with prefix-based lookup; revocable
- **JWT + refresh tokens** — 15-minute access tokens, 7-day refresh tokens with rotation and revocation
- **Inbound rate limiting** — token-bucket algorithm in Redis Lua (atomic, no race conditions) per API key

### Reliability
- **Idempotency** — `Idempotency-Key` header (Stripe convention) or body field; 24-hour Redis cache returns the original response on replay, 409 on same key with different payload
- **Circuit breaker state** — endpoints track `CLOSED / OPEN / HALF_OPEN` state (stored, displayed in dashboard)
- **Non-retryable detection** — 4xx responses (except 408/429) fail immediately without consuming retry budget

### Observability
- **Structured JSON logging** — Pino in production, pretty-print in dev; every log line carries `traceId`, `projectId`, `eventId`, `endpointId` when relevant
- **Request ID propagation** — `x-request-id` header echoed on every response; auto-generated if absent
- **Delivery audit trail** — full request/response details (status code, body, duration, error) per attempt

### API
- **Cursor pagination** — `receivedAt + id` compound cursor on the events list; O(1) at scale regardless of dataset size
- **Wildcard event matching** — `order.*` matches one segment, `payment.**` matches any depth
- **Event filtering** — by event type, date range

---

## Tech Stack

| Layer | Technology |
|---|---|
| API | NestJS 11, TypeScript (ESM) |
| Database | PostgreSQL 16, Prisma ORM |
| Queue | BullMQ + Redis 7 |
| Auth | JWT (passport-jwt), bcrypt |
| Logging | nestjs-pino + pino-pretty |
| Dashboard | Next.js 14 App Router, TailwindCSS |
| UI components | Radix UI primitives, class-variance-authority |
| Data fetching | TanStack Query v5 |
| Forms | react-hook-form + zod |
| Charts | Recharts |
| Toasts | Sonner |

---

## Getting started

### Prerequisites

- Node.js 20+
- pnpm 10+
- Docker (for Postgres + Redis)

### 1. Start infrastructure

```bash
docker compose up -d
```

This starts PostgreSQL on `:5432` and Redis on `:6379`.

### 2. Set up the API

```bash
cd apps/api
pnpm install
```

Create `.env` (already present with defaults for local dev):

```env
DATABASE_URL="postgresql://webhook:webhook@localhost:5432/webhook"
JWT_SECRET="change-this-in-production"
```

Run database migrations and start:

```bash
pnpm prisma migrate dev
pnpm start:dev
```

API is available at `http://localhost:3000`.

### 3. Set up the dashboard

```bash
cd apps/web
pnpm install
pnpm dev
```

Dashboard is available at `http://localhost:3001`.

---

## Environment variables

### API (`apps/api/.env`)

| Variable | Default | Description |
|---|---|---|
| `DATABASE_URL` | — | PostgreSQL connection string |
| `JWT_SECRET` | — | Secret for signing JWT access tokens |
| `PORT` | `3000` | API server port |
| `LOG_LEVEL` | `info` | Pino log level |
| `CORS_ORIGIN` | `http://localhost:3001` | Allowed dashboard origin |
| `NODE_ENV` | — | Set to `production` for JSON logs |

### Dashboard (`apps/web/.env.local`)

| Variable | Default | Description |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:3000` | API base URL |

---

## API reference

All management endpoints use **JWT Bearer** authentication. Event/attempt endpoints use **API key** Bearer authentication.

### Auth

```
POST /auth/register   { orgName, email, password }
POST /auth/login      { email, password }  →  { accessToken, refreshToken }
POST /auth/refresh    { refreshToken }
GET  /auth/me
```

### Projects

```
GET  /projects
POST /projects        { name }
GET  /projects/:id
```

### Endpoints

```
GET   /projects/:id/endpoints
POST  /projects/:id/endpoints   { url, eventTypes, description?, enabled?, rateLimit? }
GET   /projects/:id/endpoints/:endpointId
PATCH /projects/:id/endpoints/:endpointId
```

**Event type patterns:** `order.created` (exact), `order.*` (single segment wildcard), `payment.**` (any depth wildcard).

### API Keys

```
GET    /api-keys?projectId=:id
POST   /api-keys    { projectId, name }   →  { key }   ← shown once
DELETE /api-keys/:id
```

### Events  *(API key auth)*

```
GET  /events?limit=&cursor=&eventType=&from=&to=   →  { data, nextCursor }
POST /events   { eventType, payload, idempotencyKey? }
GET  /events/:id
POST /events/:id/replay
```

### Attempts  *(API key auth)*

```
GET  /attempts/:id
POST /attempts/:id/retry
```

---

## Sending your first event

**1.** Register → create a project → create an endpoint (use [webhook.site](https://webhook.site) for the URL) → create an API key.

**2.** Send an event:

```bash
curl -X POST http://localhost:3000/events \
  -H "Authorization: Bearer whk_your_api_key" \
  -H "Content-Type: application/json" \
  -d '{
    "eventType": "order.created",
    "payload": { "orderId": "123", "amount": 99.99 }
  }'
```

**3.** Watch it appear in your webhook.site inbox and in the dashboard at `/projects/:id/events`.

### Idempotent delivery

```bash
curl -X POST http://localhost:3000/events \
  -H "Authorization: Bearer whk_your_api_key" \
  -H "Idempotency-Key: order-123-created" \
  -H "Content-Type: application/json" \
  -d '{"eventType":"order.created","payload":{"orderId":"123"}}'
```

Retrying with the same key within 24 hours returns the original response with `Idempotent-Replayed: true` header. Retrying with a different payload returns `409 Conflict`.

### Verifying the HMAC signature (receiver side)

```js
import crypto from 'crypto';

function verify(secret, headers, rawBody) {
  const timestamp = headers['x-webhook-timestamp'];
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
  return `v1=${expected}` === headers['x-webhook-signature'];
}
```

---

## Project structure

```
webhook-platform/
├── apps/
│   ├── api/                        # NestJS backend
│   │   ├── prisma/schema.prisma
│   │   └── src/
│   │       ├── auth/               # JWT + refresh tokens + API key guard
│   │       ├── projects/           # Project + org management
│   │       ├── endpoints/          # Endpoint CRUD
│   │       ├── events/             # Ingestion, queue, idempotency, cursor pagination
│   │       ├── delivery/           # BullMQ worker: HTTP dispatch, retries, DLQ
│   │       ├── api-keys/           # Key creation, hashing, revocation
│   │       ├── redis/              # Redis client + token-bucket rate limiter
│   │       └── logger/             # Pino interceptor (binds projectId to request logs)
│   └── web/                        # Next.js 14 dashboard
│       └── src/
│           ├── app/
│           │   ├── (auth)/         # /login  /register
│           │   └── (dashboard)/
│           │       └── projects/
│           │           ├── page.tsx                         # project list
│           │           └── [id]/
│           │               ├── page.tsx                     # overview + chart
│           │               ├── endpoints/                   # list + create + detail
│           │               ├── events/                      # log + filters + live tail
│           │               └── api-keys/                    # create + revoke
│           ├── components/
│           │   ├── ui/             # Radix-based components (button, dialog, etc.)
│           │   ├── layout/         # Sidebar
│           │   └── shared/         # StatusBadge, EmptyState, CodeSnippet, SkeletonTable
│           └── lib/
│               ├── api.ts          # Typed API client (JWT + API key planes)
│               └── auth.ts         # Token storage helpers
└── docker-compose.yml
```

---

## Delivery guarantees

| Scenario | Behaviour |
|---|---|
| Endpoint returns 2xx | Marked `SUCCESS`, done |
| Endpoint returns 4xx (not 408/429) | Marked `FAILED`, no retry — client bug, retrying won't help |
| Endpoint returns 5xx, 408, or 429 | Marked `RETRYING`, re-queued with exponential backoff |
| Network timeout (30s) | Marked `RETRYING`, re-queued |
| All 6 attempts exhausted | Final attempt marked `DEAD_LETTERED` |
| Endpoint over concurrency cap | Job delayed 1s and re-queued, slot released immediately |
| Duplicate event (idempotency key) | Original response returned, no re-delivery |

---

## Dashboard features

- **Overview** — endpoint count, recent events, 7-day event volume chart
- **Endpoints** — create/edit with wildcard event type patterns, circuit state badge, show/hide signing secret
- **Events** — live-tailing with 10-second polling, cursor pagination, filter by event type; empty state shows curl/Node/Python send examples
- **Event detail** — full JSON payload, per-attempt expand with response body + retry button, one-click replay to all current endpoints
- **API keys** — create (raw value shown once, auto-saved to browser), revoke

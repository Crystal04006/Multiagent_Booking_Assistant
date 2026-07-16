# Family Health Clinic — AI Booking Assistant

An AI-powered conversational assistant that lets patients book, reschedule, or cancel doctor
appointments over chat. It checks real-time availability, verifies insurance, joins patients to a
waitlist when a doctor is full, and escalates to a human staff member for anything outside its
safe scope (emergencies, explicit requests to talk to a person).

## Architecture

This is a **pnpm monorepo** with three runnable artifacts and a set of shared libraries. Each
artifact runs as its own workflow/process; in production they're deployed together behind a
single domain that routes by path.

```
artifacts/
  booking-assistant/   React + Vite frontend (chat UI) — served at "/"
  api-server/           Express + TypeScript backend (agent + REST API) — served at "/api"
  explainer-video/      Animated explainer video (motion graphics build), for reference only
  mockup-sandbox/        Internal design/canvas tooling, not part of the product
lib/
  db/                   Drizzle ORM schema + Postgres client, shared by api-server
  api-spec/             OpenAPI spec — source of truth for the REST contract
  api-zod/              Generated Zod schemas from the OpenAPI spec
  api-client-react/     Generated TanStack Query hooks/client from the OpenAPI spec
```

### Frontend (`artifacts/booking-assistant`)

React 19 + Vite, Tailwind CSS, Radix UI primitives, TanStack Query for data fetching, Wouter for
routing. A `ThreadProvider` (see `src/hooks/use-thread.tsx`) owns the current conversation: it
creates a "thread" (a chat session) on first load, persists its id in `localStorage`, and exposes
`sendMessage`, `escalate`, `confirmBookingStatus`, and `startNewChat` to the rest of the UI. All
API calls go through a generated, typed client (`@workspace/api-client-react`) rather than raw
`fetch` calls, so the frontend and backend can never drift out of sync on request/response shapes.

### Backend (`artifacts/api-server`)

Express 5 + TypeScript, built with esbuild. Exposes REST routes under `/api` for threads,
messages, escalation, and booking confirmation. The core of the backend is the **agent pipeline**:

1. **Safety classification** — every inbound user message is first classified by an LLM call
   (`classifySafety`) to detect medical emergencies or an explicit request to talk to a human,
   *before* the conversational agent ever sees it. This is a deterministic guardrail, not
   something the main agent can talk its way around.
2. **Orchestrator loop** — if the message passes the safety check, an orchestrator drives a
   tool-calling loop (bounded to a small number of iterations) where the LLM can call:
   `check_availability`, `reserve_slot`, `modify_booking`, `cancel_booking`, `insurance_lookup`,
   `join_waitlist`, `request_escalation`.
3. **State tracking** — each thread keeps a `bookingDetails` object (reason, specialty, doctor,
   date, time, email, insurance) where every field has a confidence level (`verified`,
   `inferred`, `unconfirmed`), plus a `safety` state (red-flag detection, escalation flags) and a
   running `toolLog`. This state is the single source of truth the agent reasons over on every
   turn — it's persisted on the `threads` table, not kept only in memory.
4. **Booking** — when the agent has enough verified information, it reserves a slot with an
   atomic conditional `UPDATE` (never insert-then-check, to avoid double-booking a slot under
   concurrent requests), then writes a row to `bookings` linking the thread, doctor, slot, and
   patient email.

LLM calls use the OpenAI SDK, pointed at either OpenAI or Groq's OpenAI-compatible endpoint
(configurable via environment variables — see below).

### Database (`lib/db`)

PostgreSQL via Drizzle ORM. Tables:

- `doctors` — id, name, specialty, accepted insurance plans.
- `slots` — a doctor's bookable time slots (`open`/`booked`), unique per doctor/date/time.
- `bookings` — links a thread + doctor + slot + patient email; tracks status and confirmation
  state.
- `waitlist` — a thread's request to be notified when a doctor/date opens up.
- `threads` — the chat session: message history, booking details, safety state, tool log.

Schema lives in `lib/db/src/schema/*.ts`; `drizzle-kit push` (via `pnpm --filter @workspace/db run
push`) syncs the dev database to match the schema. Production schema changes are applied through
Replit's Publish flow, which diffs dev → prod schema automatically — there are no hand-written
migration scripts.

### API contract & codegen

`lib/api-spec` holds the OpenAPI spec that defines every request/response shape. Running
`pnpm --filter @workspace/api-spec run codegen` regenerates `lib/api-zod` (runtime validation
schemas) and `lib/api-client-react` (typed React Query hooks) from that spec, so the frontend and
backend are always working from the same contract.

## Setup instructions

### Prerequisites

- Node.js 24+
- pnpm (workspace-managed; see `pnpm-workspace.yaml`)
- A PostgreSQL database (a `DATABASE_URL` connection string)

### Install

```bash
pnpm install
```

Dependencies for each package are declared in that package's own `package.json` (this is a
Node/TypeScript project, so there is no `requirements.txt`/`pyproject.toml` — `package.json` +
`pnpm-lock.yaml` are the dependency manifests, one per workspace package under `artifacts/*` and
`lib/*`, plus the root `package.json` for shared tooling).

### Environment variables

Set these as environment secrets (never commit real values — this repo has none checked in):

| Variable | Required by | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `lib/db`, `api-server` | Postgres connection string |
| `GROQ_API_KEY` | `api-server` | LLM calls via Groq's OpenAI-compatible endpoint |
| `OPENAI_API_KEY` | `api-server` | LLM calls via OpenAI (alternative/fallback to Groq) |
| `SESSION_SECRET` | `api-server` | Session signing |

All secrets are read from `process.env` at runtime; nothing is hardcoded in source.

### Run in development

Each artifact runs as its own process (a Replit "workflow"; outside Replit, just run each command
in its own terminal):

```bash
pnpm --filter @workspace/booking-assistant run dev   # frontend, http://localhost:<port>/
pnpm --filter @workspace/api-server run dev            # backend API, serves /api
```

Push the DB schema to your dev database before first run:

```bash
pnpm --filter @workspace/db run push
```

### Useful scripts (from repo root)

```bash
pnpm run typecheck                                     # typecheck every package
pnpm run build                                          # typecheck + build every package
pnpm --filter @workspace/api-spec run codegen           # regenerate API hooks/schemas from the OpenAPI spec
pnpm --filter @workspace/db run push                     # push DB schema changes (dev only)
```

## Security notes

- No API keys or secrets are committed to this repository; all are read from environment
  variables (see table above) and must be supplied via your own secrets manager / `.env` (not
  checked in — see `.gitignore`).
- LLM safety classification runs as a mandatory pre-step ahead of the conversational agent to
  gate emergencies and human-escalation requests.
- Slot reservation uses an atomic conditional update to prevent double-booking race conditions.

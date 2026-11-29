# StageCraft

> AI-assisted theatrical equipment, prop, and costume rental marketplace with hybrid semantic/full-text search, atomic PostgreSQL anti-double-booking reservations, and deterministic CI verification.

StageCraft focuses on the theatrical and creative production vertical while isolating core commerce, scheduling, retrieval, and AI orchestration logic into domain-decoupled TypeScript services and PostgreSQL RPCs.

---

## Architecture

```mermaid
flowchart TB
  Browser["Browser / saturnmade.tech iframe"] -->|"CSP frame-ancestors"| Proxy["stagecraft/proxy.ts (Next.js 16 Auth Guard)"]
  Proxy -->|"Protected & public App Router pages"| AppRouter["Next.js 16 App Router UI & Server Actions"]

  AppRouter -->|"POST /api/chat"| ChatHandler["lib/ai/chat-handler.ts (Zod + Rate Limiter + Telemetry)"]
  ChatHandler -->|"Max 3 tool iterations, gpt-4o"| Tools["lib/ai/tools.ts (Auth SSR Supabase Client)"]
  ChatHandler -->|"Re-hydrate prior turn IDs"| DB[(Supabase PostgreSQL)]

  Tools -->|"1. OpenAI text-embedding-3-small"| Hybrid["lib/search/hybrid.ts"]
  Hybrid -->|"HNSW Cosine + FTS GIN RRF (k=60)"| SearchRPC["search_products_hybrid RPC"]
  Hybrid -->|"Timeout / API error fallback"| Lexical["Lexical Fallback Query"]
  SearchRPC --> DB
  Lexical --> DB

  Tools -->|"2. PII-free date conflict check"| AvailRPC["check_product_availability RPC (SECURITY DEFINER)"]
  AvailRPC --> DB

  AppRouter -->|"Marketplace ?q=&category="| ProductsSvc["lib/products-service.ts (websearch FTS + ilike fallback)"]
  ProductsSvc --> DB

  AppRouter -->|"Submit Reservation Request"| ReserveSvc["lib/reservation-service.ts"]
  ReserveSvc -->|"Atomic checkout + cart clear"| ReserveRPC["submit_reservation_request RPC (SECURITY INVOKER)"]
  ReserveRPC -->|"btree_gist exclusion constraint (23P01)"| DB
```

---

## Retrieval & Quality Verification

Search quality is gated offline in CI (`npm run eval:search`) against 18 labeled theatrical queries (14 positive, 4 negative out-of-domain rejection cases) with zero external API calls:

| Mode | Recall@5 | MRR@5 | Category Precision | Negative Rejection | Offline Duration |
|---|---:|---:|---:|---:|---:|
| **Hybrid RRF (`k=60`)** *(CI Gate)* | **100.0%** | **0.964** | **100.0%** | **100.0%** | `3.49ms` |
| Semantic-only | 100.0% | 0.929 | 100.0% | 100.0% | `0.33ms` |
| Lexical-only | 89.3% | 0.964 | 100.0% | 100.0% | `1.96ms` |

> **Live Environment Note:** Live Supabase + OpenAI `--live` retrieval metrics (`npx tsx --env-file=.env.local scripts/eval-search.ts --live`) and the public Vercel deployment URL will be recorded here once the live cloud deployment is restored.

### Verified Checks (`stagecraft/`)

- `npm run typecheck`: `tsc --noEmit` (0 errors)
- `npm run lint`: `eslint` (0 errors)
- `npm test`: `32/32` unit & service tests passing via `tsx --test tests/*.test.ts`
- `npm run eval:search`: offline retrieval quality gate passing
- `npm run build`: `next build` (`Next.js 16.4.6` Turbopack, 13 routes + `Proxy`)
- `npm run test:e2e`: Playwright Desktop (`1280x800`) and Mobile (`390x844`) end-to-end smoke flow passing under `STAGECRAFT_DEMO_FIXTURES=true`

---

## Engineering Tradeoffs & Hardening

1. **Zero `service_role` in Request Paths + PII-Safe Availability Check:**
   - Removed `SUPABASE_SERVICE_ROLE_KEY` from `/api/chat`, AI tools, and server actions; all user mutations run under the caller's authenticated SSR Supabase client with Row Level Security (`orders`, `order_items`, `cart_items`, `rentals`, `gig_listings`, `profiles`).
   - Anonymous/authenticated catalog shoppers still need to know whether dates conflict without reading other renters' rows. Solved via a narrow `SECURITY DEFINER` RPC (`check_product_availability`, `set search_path = public, pg_temp`) that returns only `{ available, conflict_count, next_available_after }`.
2. **Database-Enforced Anti-Double-Booking (`btree_gist`):**
   - `submit_reservation_request` runs atomically as `SECURITY INVOKER` under `auth.uid()`: locks `cart_items`, recalculates prices and inclusive UTC rental days strictly server-side, creates `orders` / `order_items` / `pending` `rentals`, and clears the cart.
   - Concurrent date overlaps are rejected at the PostgreSQL layer by `rentals_no_overlapping_active_dates` (`exclude using gist (product_id with =, daterange(start_date, end_date, '[]') with &&) where (status in ('pending', 'confirmed', 'active'))`), mapped cleanly from `SQLSTATE 23P01` to structured conflict errors in `stagecraft/lib/reservation-service.ts`.
3. **Immutable Weighted FTS + Graceful Hybrid Search Degradation:**
   - Because `array_to_string(text[], text)` is `STABLE` in PostgreSQL, indexing `tags` in a generated `tsvector` column requires an `IMMUTABLE` SQL wrapper (`public.products_search_tsvector`) combining weighted `name` (`A`), `category` + `tags` (`B`), and `description` (`C`) with a GIN index alongside the `pgvector` HNSW cosine index (`vector_cosine_ops`).
   - Default semantic threshold is calibrated at `0.38`. If OpenAI embedding generation times out or fails, `executeHybridProductSearch` automatically degrades to `lexical_fallback` without exposing raw upstream errors.
4. **Bounded AI Tool Loop & Prompt Integrity:**
   - `stagecraft/lib/ai/chat-handler.ts` enforces `Zod` schema validation on payloads and tool arguments inside `try/catch`, rejects client-injected `system` messages, re-hydrates `recentProductIds` directly from Postgres (never emitting `{ id }` stubs or trusting client prices), and caps tool chaining at `MAX_TOOL_ITERATIONS = 3` and `MAX_TOOL_CALLS_PER_ITERATION = 6`.
5. **Single-Instance Rate Limiting Behind a Swappable Interface:**
   - `SlidingWindowRateLimiter` (`15 req/min` per `user:id:ip`, `64 KiB` max body) returns HTTP `429` with `Retry-After` and emits structured JSON logs (`requestId`, `searchMode`, `toolIterations`, `latencyMs`, `promptTokens`, `completionTokens`, `estimatedCostUsd`, `rateLimitRemaining`). It lives behind a minimal `RateLimiter` interface so multi-instance deployments can swap in Redis/Upstash without changing the handler.

---

## Local Setup & Database Migrations

All commands run from `stagecraft/`.

### Option A — Zero-Credential Demo & E2E Mode (Recommended for Local Evaluation)

Run the full Next.js production or dev server backed by the opt-in in-memory fixture store (used by Playwright and CI; disabled by default):

```bash
cd stagecraft
npm ci
STAGECRAFT_DEMO_FIXTURES=true npm run dev
```

Use **Try Demo Account** on `/login` or `/chat` to walk through marketplace filtering, AI search-to-cart, reservation submission, rental history in `/profile`, and casting inquiries in `/gigs`.

### Option B — Live Supabase + OpenAI Setup

1. Copy environment template and populate credentials:

   ```bash
   cd stagecraft
   cp .env.example .env.local
   ```

   Configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `OPENAI_API_KEY`, and optionally `DEMO_USER_EMAIL` / `DEMO_USER_PASSWORD` for 1-click live demo login. Keep `STAGECRAFT_DEMO_FIXTURES=false`. Keep `SUPABASE_SERVICE_ROLE_KEY` exclusively for offline seed scripts.

2. Apply database schema in Supabase SQL Editor:
   - **Fresh Supabase project:** run `stagecraft/supabase-schema.sql`.
   - **Existing instance upgrade:** run migrations in exact order:
     1. `stagecraft/supabase/migrations/202611290001_db_integrity_and_indexes.sql`
     2. `stagecraft/supabase/migrations/202611290002_hybrid_search_rpc.sql`
     3. `stagecraft/supabase/migrations/202611290003_reservation_request_rpc.sql`

3. Optionally seed a disposable development database:

   ```bash
   ALLOW_DEMO_SEED=true npm run seed
   ALLOW_DEMO_SEED=true npm run seed:gigs
   ```

4. Start the development server:

   ```bash
   npm run dev
   ```

---

## Verification & CI Commands

GitHub Actions (`.github/workflows/ci.yml`) runs the full verification pipeline on pushes and pull requests to `main`:

```bash
cd stagecraft
npm run typecheck      # tsc --noEmit
npm run lint           # eslint
npm test               # 32 deterministic unit/service tests
npm run eval:search    # Offline 18-query RRF retrieval quality gate
npm run build          # Next.js 16 production build
npx playwright install --with-deps chromium
npm run test:e2e       # Desktop + mobile E2E suite (STAGECRAFT_DEMO_FIXTURES=true)
```

Optional live retrieval evaluation (requires `.env.local` Supabase + OpenAI keys):

```bash
npx tsx --env-file=.env.local scripts/eval-search.ts --live
```

---

## Acknowledgments & License

StageCraft began as a 24-hour prototype at **SparkHacks 2026** (University of Illinois Chicago) created by Saturn Amarbat alongside hackathon teammates **[@BilguuteiTr](https://github.com/BilguuteiTr)** and **[@jjaison26](https://github.com/jjaison26)**. All post-hackathon architectural hardening, RLS/SQL integrity engineering, hybrid RRF search, reservation RPCs, observability, Playwright E2E coverage, and CI automation were independently engineered by Saturn Amarbat.

Released under the [MIT License](LICENSE).

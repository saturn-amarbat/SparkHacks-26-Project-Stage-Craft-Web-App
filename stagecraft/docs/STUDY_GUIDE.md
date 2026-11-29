# StageCraft — Engineering Study Guide & Interview Prep

Reference guide covering *why* StageCraft is designed the way it is, rejected alternatives, file-anchored answers for technical interviews, and the remaining cloud deployment checklist.

---

## 1. Key Architectural Decisions & Rejected Alternatives

### 1.1 Hybrid RRF Search (`pgvector` HNSW + Postgres FTS) vs. Naive Vector Search
- **Where:** `stagecraft/supabase-schema.sql`, `stagecraft/supabase/migrations/202611290001_db_integrity_and_indexes.sql`, `stagecraft/supabase/migrations/202611290002_hybrid_search_rpc.sql`, `stagecraft/lib/search/hybrid.ts`, `stagecraft/lib/products-service.ts`
- **Problem:** The original `match_products` RPC had three flaws: (1) high `0.7` cosine similarity threshold caused high miss rates on short/broad theatrical prompts, (2) no vector index (sequential table scan), and (3) category filtering happened in JavaScript *after* SQL `LIMIT`, silently truncating valid matches when the top-$N$ belonged to other categories.
- **Decision:**
  - Added a `pgvector` HNSW index (`vector_cosine_ops`) on `products.embedding`.
  - Added a stored `search_tsv` column weighted `A` (name), `B` (category + tags), `C` (description) with a GIN index. Because `array_to_string(text[], text)` is `STABLE` (not `IMMUTABLE`) in PostgreSQL, direct use inside a generated column fails DDL validation — wrapped it in an `IMMUTABLE` SQL function `public.products_search_tsvector(...)`.
  - Pushed `filter_category` directly into SQL inside both `match_products` and `search_products_hybrid`, calibrated `DEFAULT_SEMANTIC_THRESHOLD` to `0.58` for L2-normalized `gemini-embedding-001` (empirically separating negative out-of-domain ceiling `0.544` from positive floor `0.601`), and fused vector similarity ranks + `ts_rank_cd` lexical ranks via **Reciprocal Rank Fusion** ($\text{score} = \frac{1}{k + r_{\text{sem}}} + \frac{1}{k + r_{\text{lex}}}$, $k=60$).
  - Added `lexical_fallback` in `executeHybridProductSearch`: if Gemini embedding generation fails or time out (`DEFAULT_EMBEDDING_TIMEOUT_MS = 5000`), search still runs via Postgres FTS (or `match_products` / escaped `ilike` on un-migrated DBs) without crashing chat.
  - Embeddings use Gemini's native `:embedContent` REST endpoint (`gemini-embedding-001`, `outputDimensionality: 1536`) with asymmetric `taskType` (`RETRIEVAL_DOCUMENT` for indexing, `RETRIEVAL_QUERY` for search) and explicit **L2 normalization** (`normalizeL2Vector` in `stagecraft/lib/ai/embeddings.ts`), because truncated 1536-dim vectors from `gemini-embedding-001` are not unit-normalized by default.
- **Rejected alternative:** Weighted linear combination (`alpha * cosine + (1 - alpha) * ts_rank_cd`). Raw cosine similarity and `ts_rank_cd` have incompatible, non-stationary distributions across queries, making fixed linear weights brittle. RRF is scale-invariant and needs no cross-signal score calibration.

### 1.2 Least-Privilege Database Access (`SECURITY INVOKER` + Narrow `SECURITY DEFINER`)
- **Where:** `stagecraft/supabase-schema.sql`, `stagecraft/lib/ai/tools.ts`, `stagecraft/app/api/chat/route.ts`
- **Problem:** Using `SUPABASE_SERVICE_ROLE_KEY` inside `/api/chat` bypassed RLS completely, creating an over-privileged trust boundary inside user-triggered AI tool execution.
- **Decision:**
  - Eliminated `SUPABASE_SERVICE_ROLE_KEY` from all request paths (`app/` and `lib/ai/`). `createClient()` (`@/lib/supabase/server`) uses the caller's SSR session so PostgreSQL RLS policies enforce ownership on `cart_items`, `orders`, `order_items`, `rentals`, and `profiles`.
  - **Exception for date conflicts:** Renters checking availability on a product cannot `SELECT` other users' `rentals` rows under RLS (which contain `renter_id` / `owner_id` PII). Created `check_product_availability(p_product_id, p_start_date, p_end_date)` as a minimal `SECURITY DEFINER` RPC pinned with `set search_path = public, pg_temp`, `revoke all ... from public`, `grant execute ... to authenticated, anon`, returning only `(available, conflict_count, next_available_after)`.
  - Meanwhile, `match_products`, `search_products_hybrid`, and `submit_reservation_request` run explicitly as `SECURITY INVOKER` with `set search_path = public, pg_temp` (`submit_reservation_request` granted only to `authenticated`).
- **Rejected alternative:** Keeping `service_role` in Next.js API routes and re-implementing authorization checks in TypeScript. Any missing `.eq('user_id', user.id)` check becomes an IDOR vulnerability; pushing enforcement to RLS eliminates that failure class.

### 1.3 Atomic `submit_reservation_request` RPC + `btree_gist` Exclusion Constraint
- **Where:** `stagecraft/supabase/migrations/202611290001_db_integrity_and_indexes.sql`, `stagecraft/supabase/migrations/202611290003_reservation_request_rpc.sql`, `stagecraft/lib/reservation-service.ts`, `stagecraft/components/cart/cart-page-content.tsx`
- **Problem:** Checking availability in Node.js and then inserting `orders` + `order_items` + `rentals` + deleting `cart_items` across separate HTTP round-trips creates TOCTOU race conditions (two concurrent buyers booking the same costume for overlapping dates) and partial failure states (order created, cart not cleared, or price spoofed from client state).
- **Decision:**
  - `submit_reservation_request` executes in a single PostgreSQL transaction under `auth.uid()`: selects `cart_items` joined to `products` `for update of ci`, rejects missing auth / empty cart / unavailable items / reversed dates, computes inclusive rental days and totals strictly from catalog `rental_price_per_day`, inserts `orders`, `order_items`, and `pending` `rentals`, and clears `cart_items`.
  - Table constraint `rentals_no_overlapping_active_dates` uses `btree_gist` (`exclude using gist (product_id with =, daterange(start_date, end_date, '[]') with &&) where (status in ('pending', 'confirmed', 'active'))`) so overlapping bookings fail atomically with `SQLSTATE 23P01` (`exclusion_violation`), mapped to `{ conflict: true }` in `mapReservationRpcError`.
- **Rejected alternative:** Fake Stripe checkout or application-level advisory locks. Skipping unnecessary payment processor overhead keeps V1.0 focused on honest reservation/quote persistence while database constraints make double-booking mathematically impossible under concurrency.

### 1.4 Bounded AI Tool Loop & DB-Hydrated Turn Context
- **Where:** `stagecraft/lib/ai/chat-handler.ts`, `stagecraft/lib/validation.ts`
- **Problem:** Unbounded tool-calling loops risk runaway LLM spend; sending client-mutated product objects or `{ id }` stubs risks hallucinated prices or cross-turn reference failures ("add the second one to my cart").
- **Decision:**
  - Switched LLM calls to Google AI Studio Free Tier (`gemini-3-flash-preview` with `gemini-3.1-flash-lite-preview` fallback via Gemini's OpenAI-compatible endpoint `https://generativelanguage.googleapis.com/v1beta/openai/` and `reasoning_effort: "low"`), appending the unmodified assistant `responseMessage` back into conversation history so provider metadata (such as Gemini `thought_signature`) is preserved across tool turns. Notice live endpoint verification caught `gemini-2.5-flash` returning HTTP `404` for new API keys and `gemini-3.8-flash` timing out, whereas `gemini-3-flash-preview` completed 2-turn tool roundtrips in `~1.6s`.
  - Capped iterations (`MAX_TOOL_ITERATIONS = 3`, `MAX_TOOL_CALLS_PER_ITERATION = 6`).
  - Stripped/rejected non-`user|assistant` roles on incoming messages (`ChatMessageSchema`).
  - Validated all model-supplied tool JSON inside `try/catch` with strict `Zod` schemas (`SearchInventoryArgsSchema`, `CheckAvailabilityArgsSchema`, `CreateCartBundleArgsSchema`).
  - Passed `recentProductIds` (UUIDs only) across turns and re-hydrated authoritative product rows from Supabase (`hydrateCatalogProducts`), using `resolveCartProductIds` so `create_cart_bundle` only adds verified catalog items shown in the conversation and never falls back to adding all shown products on an invalid ID.
- **Rejected alternative:** Accepting full product JSON objects back from the browser or trusting raw LLM JSON arguments without Zod validation. Both expose pricing tampering or runtime crashes on malformed LLM JSON.

### 1.5 UTC Inclusive Date Math & Currency Normalization
- **Where:** `stagecraft/lib/pricing.ts`, `stagecraft/lib/validation.ts`, `stagecraft/lib/cart-service.ts`, `stagecraft/lib/rentals-service.ts`
- **Decision:** ISO calendar dates (`YYYY-MM-DD`) are validated via `Date.parse(\`\${value}T00:00:00.000Z\`)` round-trip checks (catching impossible dates like `2026-02-30`), formatted in `UTC`, and billed inclusively (`May 1` to `May 1` = `1` day; `May 1` to `May 2` = `2` days) matching PostgreSQL `daterange(start_date, end_date, '[]')`. Totals use `roundCurrency` (`Number.EPSILON` rounding) in TS and `numeric(10, 2)` in SQL.
- **Rejected alternative:** Local `new Date('YYYY-MM-DD')` formatting or client-supplied `total_price`. Local timezone conversion shifts UTC midnight backward by 1 day in negative-UTC US timezones.

### 1.6 Rate Limiting, Telemetry, `proxy.ts`, & Opt-In Fixture Adapter
- **Where:** `stagecraft/lib/ai/rate-limit.ts`, `stagecraft/lib/ai/telemetry.ts`, `stagecraft/proxy.ts`, `stagecraft/lib/demo/config.ts`, `stagecraft/lib/demo/fixtures.ts`, `stagecraft/next.config.ts`
- **Decision:**
  - `SlidingWindowRateLimiter` (`15 req/min` per `user:id:ip`, `MAX_CHAT_BODY_BYTES = 65_536`) implements `RateLimiter`, returning `429` + `Retry-After` and emitting structured single-line JSON telemetry (`stagecraft.chat.request`) with latency, token counts, and approximate reference cost for Gemini Flash (Free Tier incurs `$0` actual billing).
  - Migrated `middleware.ts` to Next.js 16 `proxy.ts` (`export async function proxy`).
  - Isolated `STAGECRAFT_DEMO_FIXTURES=true` behind explicit helpers (`lib/demo/config.ts`, `lib/demo/fixtures.ts`, using Web `crypto.randomUUID()` so Edge/Proxy bundling stays Node-free) so Playwright E2E tests and CI verify the real compiled Next.js server without live API keys or loosening production RLS.
  - Configured `Content-Security-Policy: frame-ancestors 'self' https://saturnmade.tech https://www.saturnmade.tech;` in `next.config.ts` with zero conflicting `X-Frame-Options` headers.

---

## 2. Likely Technical Interview Questions & Anchored Answers

1. **Q: Why did you switch from pure `pgvector` search to Hybrid RRF, and how did you evaluate it?**
   - **A:** Pure vector search (`match_products` with `0.7` threshold) missed exact theatrical prop/brand terms and dropped matching category rows when filtering happened post-limit in JS. I added an HNSW cosine index + immutable weighted `tsvector` GIN column (`202611290001`), pushed `category` predicates into SQL (`202611290002`), calibrated the cosine threshold to `0.58` for L2-normalized 1536-dim `gemini-embedding-001` (separating negative ceiling `0.544` from positive floor `0.601`), and fused vector + `ts_rank_cd` rankings with RRF (`k=60`) in `search_products_hybrid` and `lib/search/hybrid.ts`. Using `scripts/eval-search.ts` across 18 labeled queries, Hybrid RRF raised offline Recall@5 from `89.3%` (lexical-only) and MRR@5 from `0.929` (semantic-only) to **100.0% Recall@5** and **0.964 MRR@5**, while `executeHybridProductSearch` falls back automatically to lexical search if Gemini embeddings fail.

2. **Q: How do you prevent double-booking rentals if two users check out the same item at the same time?**
   - **A:** Application-level "check then insert" has a TOCTOU race condition. Instead, `submit_reservation_request` (`202611290003_reservation_request_rpc.sql`) runs as a single atomic Postgres transaction and inserts into `rentals`, which carries a `btree_gist` exclusion constraint (`rentals_no_overlapping_active_dates`) over `product_id` and inclusive `daterange(start_date, end_date, '[]')` filtered to `('pending', 'confirmed', 'active')`. Concurrent conflicting inserts raise PostgreSQL `SQLSTATE 23P01` (`exclusion_violation`), which `mapReservationRpcError` in `lib/reservation-service.ts` surfaces to the UI as a structured conflict without leaving orphan orders or cleared carts.

3. **Q: Why eliminate `SUPABASE_SERVICE_ROLE_KEY` from `/api/chat`, and how do you still check rental conflicts safely?**
   - **A:** Running AI tool handlers with `service_role` bypasses RLS, turning any logic bug in user-driven tool arguments into a cross-tenant data breach. In `app/api/chat/route.ts` and `lib/ai/tools.ts`, all DB reads/writes use the caller's SSR Supabase client so PostgreSQL enforces RLS. Because renters must not query other renters' `rentals` rows (`renter_id` PII), `check_product_availability` (`supabase-schema.sql`) is a narrow `SECURITY DEFINER` function with `set search_path = public, pg_temp` that returns only availability booleans, conflict counts, and `next_available_after`.

4. **Q: How do you harden an LLM tool-calling endpoint against prompt injection, invalid tool output, and cost blowups?**
   - **A:** `lib/ai/chat-handler.ts` validates request payloads with Zod (`ChatRequestSchema` allows only `user|assistant` roles and caps body size at 64 KiB), enforces per-user/IP sliding-window rate limiting (`lib/ai/rate-limit.ts`), caps tool loops at 3 iterations and 6 calls/iteration, parses and validates tool JSON arguments with Zod inside `try/catch`, and re-hydrates prior product IDs directly from Postgres (`hydrateCatalogProducts`) instead of trusting client prices or emitting `{ id }` stubs. Every request emits structured token/latency/cost telemetry via `lib/ai/telemetry.ts`.

5. **Q: What calendar/timezone bug can break rental systems, and how did you prevent it?**
   - **A:** Parsing `YYYY-MM-DD` strings in local server/browser timezones shifts dates back a day in negative-UTC offsets (e.g., US Central) and causes boundary mismatches between exclusive vs. inclusive end dates. `lib/validation.ts` (`isValidIsoDate`) and `lib/pricing.ts` (`parseIsoDateUtc`, `calculateRentalDays`) enforce strict `YYYY-MM-DD` UTC calendar math with inclusive bounds (`(end - start) + 1`), aligning frontend totals, `lib/reservation-service.ts`, and PostgreSQL `daterange(..., '[]')`.

6. **Q: How did you structure testing so CI verifies full-stack behavior without paid API keys or flaky mocks?**
   - **A:** Domain services accept injected Supabase/LLM interfaces (`tests/chat-handler.test.ts`, `tests/tools-and-services.test.ts`, `tests/search-and-marketplace.test.ts`, `tests/reservations-rate-telemetry-gigs.test.ts`, `tests/validation.test.ts` — 33 unit tests) plus the deterministic retrieval harness (`npm run eval:search`). For browser coverage without bypassing `proxy.ts` or rendering fake pages, `STAGECRAFT_DEMO_FIXTURES=true` swaps the storage/AI adapter at the boundary (`lib/demo/fixtures.ts`), letting `playwright.config.ts` boot the real `next start` production server and run Desktop + Mobile E2E tests (`e2e/smoke.spec.ts`) in `.github/workflows/ci.yml`.

7. **Q: What changes if StageCraft moves from a single-instance portfolio demo to multi-region serverless traffic?**
   - **A:** The main single-instance limit is `SlidingWindowRateLimiter` storing request timestamps in an in-memory `Map` (`lib/ai/rate-limit.ts`) — across cold starts or multiple serverless workers, limits are per-isolate rather than global. Because `handleChatRequest` depends on the `RateLimiter` interface, migrating to Upstash/Redis requires only a new adapter implementing `consume(key)`. Secondarily, adding background webhook/email fulfillment or Stripe `PaymentIntent` capture would extend `orders.status` transitions with idempotency keys rather than changing the `btree_gist` reservation invariant.

---

## 3. Remaining Live Deployment Checklist

1. **Apply Database Schema / Migrations in Supabase:**
   - Fresh project: execute `stagecraft/supabase-schema.sql`.
   - Existing project: apply in order:
     - `stagecraft/supabase/migrations/202611290001_db_integrity_and_indexes.sql`
     - `stagecraft/supabase/migrations/202611290002_hybrid_search_rpc.sql`
     - `stagecraft/supabase/migrations/202611290003_reservation_request_rpc.sql`
2. **Verify Production Environment Variables (Vercel Project Settings, Root Directory `stagecraft`):**
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `GEMINI_API_KEY`
   - `DEMO_USER_EMAIL` & `DEMO_USER_PASSWORD` (dedicated non-admin demo user in Supabase Auth for the 1-click "Try Demo Account" button)
   - `STAGECRAFT_DEMO_FIXTURES=false` (ensure fixture mode stays off in production)
   - Keep `SUPABASE_SERVICE_ROLE_KEY` out of production runtime env vars (use locally only when running `ALLOW_DEMO_SEED=true npm run seed` / `npm run seed:gigs`).
3. **Seed & Run Live Retrieval Eval:**
   - Populate sample catalog + embeddings on a disposable/demo DB if needed (`ALLOW_DEMO_SEED=true npm run seed`).
   - Run `npx tsx --env-file=.env.local scripts/eval-search.ts --live` and paste observed live metrics into `README.md`.
4. **Restore Public Hosting & `saturnmade.tech` Embed:**
   - Disable Vercel Authentication / SSO protection on the production preview if previously locked down.
   - Trigger production deploy after merging to `main` (and CI `.github/workflows/ci.yml` passes).
   - Verify `https://saturnmade.tech` embeds the live URL cleanly (`Content-Security-Policy: frame-ancestors 'self' https://saturnmade.tech https://www.saturnmade.tech;`), then add the live URL to root `README.md`.

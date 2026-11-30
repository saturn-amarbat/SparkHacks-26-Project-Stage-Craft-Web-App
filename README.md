# StageCraft

[![CI](https://github.com/saturn-amarbat/SparkHacks-26-Project-Stage-Craft-Web-App/actions/workflows/ci.yml/badge.svg)](https://github.com/saturn-amarbat/SparkHacks-26-Project-Stage-Craft-Web-App/actions/workflows/ci.yml)

**Live Demo:** https://spark-hacks-26-project-stage-craft.vercel.app

A full-stack theatrical costume, prop, and stage equipment rental marketplace featuring hybrid semantic/full-text search, scene-based assistant tooling, and database-enforced reservation scheduling.

---

## Product Preview

| Desktop Catalog (`/marketplace`) | Scene Assistant (`/chat`) | Mobile Catalog (`390x844`) |
| :---: | :---: | :---: |
| ![Desktop Marketplace](docs/screenshots/desktop-marketplace.png) | ![Desktop AI Assistant](docs/screenshots/desktop-chat.png) | ![Mobile Marketplace](docs/screenshots/mobile-marketplace.png) |

---

## High-Level System Architecture

```mermaid
flowchart TB
  Client["Web Client (Desktop & Mobile)"] -->|"Next.js 16 Auth Guard"| Proxy["App Router + proxy.ts"]
  Proxy -->|"Server Components & Actions"| App["Marketplace, Cart, Gigs & Profile"]
  Proxy -->|"POST /api/chat"| Orchestrator["Bounded AI Tool Orchestrator (Zod + Rate Limiter)"]

  App -->|"Catalog FTS + Filters"| DB[(Supabase PostgreSQL + pgvector HNSW + btree_gist)]
  App -->|"Atomic Checkout RPC"| DB
  Orchestrator -->|"Hybrid Search + Availability RPCs"| DB
  Orchestrator -->|"Model & Embedding APIs"| AI["Google Gemini API"]
```

---

## Verified Benchmarks & Testing

| Suite / Benchmark | Scope | Recall@5 | MRR@5 | Category Precision | Negative Rejection |
|---|---|---:|---:|---:|---:|
| **Live Catalog Hybrid RRF** | 45 Supabase products | **96.4%** | **0.929** | **100.0%** | **100.0%** |
| **Offline CI Gate (Hybrid RRF)** | 18 labeled queries | **100.0%** | **0.964** | **100.0%** | **100.0%** |

- **Typecheck & Lint:** `tsc --noEmit` and `eslint` pass with zero errors.
- **Unit & Integration Tests:** `38/38` passing via `tsx --test tests/*.test.ts`.
- **End-to-End Browser Suite:** `14/14` Playwright checks passing across Desktop (`1280x800`) and Mobile (`390x844`) viewports under `STAGECRAFT_DEMO_FIXTURES=true`.

---

## Engineering Highlights

- **Hybrid Retrieval with Automatic Fallback:** Combines `pgvector` HNSW cosine similarity with weighted PostgreSQL full-text search (`tsvector` + GIN) using Reciprocal Rank Fusion (`k=60`), degrading cleanly to lexical search if embedding requests fail or time out.
- **Zero-`service_role` RLS Boundaries:** Runtime routes and AI tools execute under the caller's SSR Supabase session with Row Level Security; date availability checks run through a narrow `SECURITY DEFINER` RPC returning conflict metadata without exposing renter PII.
- **Database-Enforced Anti-Double-Booking:** Active rentals (`pending`, `confirmed`, `active`) are protected by a PostgreSQL `btree_gist` exclusion constraint over inclusive `daterange` intervals, mapping concurrent overlap conflicts (`SQLSTATE 23P01`) cleanly to user-facing responses.
- **Atomic Server-Authoritative Reservations:** `submit_reservation_request` locks cart items in a single transaction, recalculates inclusive UTC daily totals strictly from catalog prices, records `orders`, `order_items`, and `rentals`, and clears the cart.
- **SSR Auth Synchronization:** Server-resolved layout state (`initialUser`), layout cache revalidation, and guarded auth-state listeners keep navigation chrome and protected pages synchronized without client hydration flashes.
- **Reproducible Zero-Secret CI:** Opt-in `STAGECRAFT_DEMO_FIXTURES=true` isolates storage and AI boundaries so GitHub Actions builds the production bundle and runs Playwright E2E flows without external credentials.

---

## Local Setup & Verification

All application commands run from `stagecraft/`.

### 1. Zero-Credential Demo Mode (Local Evaluation)

```bash
cd stagecraft
npm ci
STAGECRAFT_DEMO_FIXTURES=true npm run dev
```

Use **Try Demo Account** on `/login` or `/chat` to test marketplace filtering, assistant search-to-cart, reservation submission, rental history in `/profile`, and gig inquiries.

### 2. Live Supabase + Gemini Setup

1. Copy the environment template and configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `GEMINI_API_KEY`, and optional `DEMO_USER_EMAIL` / `DEMO_USER_PASSWORD` (keep `STAGECRAFT_DEMO_FIXTURES=false`):

   ```bash
   cd stagecraft
   cp .env.example .env.local
   ```

2. Apply database schema in the Supabase SQL Editor:
   - **Fresh project:** run `stagecraft/supabase-schema.sql`.
   - **Existing instance upgrade:** apply migrations in order:
     1. `stagecraft/supabase/migrations/202611290001_db_integrity_and_indexes.sql`
     2. `stagecraft/supabase/migrations/202611290002_hybrid_search_rpc.sql`
     3. `stagecraft/supabase/migrations/202611290003_reservation_request_rpc.sql`

3. Run verification checks:

   ```bash
   cd stagecraft
   npm run typecheck
   npm run lint
   npm test
   npm run eval:search
   npm run build
   npm run test:e2e
   ```

---

## Ownership & License

Architected, rebuilt, and maintained by Saturn Amarbat. Originally prototyped during SparkHacks 2026. All rights reserved — see [LICENSE](LICENSE).

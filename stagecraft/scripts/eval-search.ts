/**
 * Offline & Live Search Retrieval Evaluation Harness
 *
 * Offline fixture mode (default, zero API calls):
 *   npm run eval:search
 *
 * Optional live mode (requires NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY,
 * and GEMINI_API_KEY in .env.local):
 *   npx tsx --env-file=.env.local scripts/eval-search.ts --live
 */
import { createClient } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "../lib/ai/tools";
import { generateEmbedding } from "../lib/ai/embeddings";
import {
  DEFAULT_SEMANTIC_THRESHOLD,
  executeHybridProductSearch,
} from "../lib/search/hybrid";
import {
  EVAL_QUERIES,
  FIXTURE_CATALOG,
  runOfflineSearchEval,
} from "../lib/search/eval";

function formatPct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

async function generateLiveQueryEmbedding(text: string): Promise<number[]> {
  for (let attempt = 0; attempt <= 2; attempt++) {
    try {
      return await generateEmbedding(text, { taskType: "RETRIEVAL_QUERY" });
    } catch (error) {
      const isRateLimit =
        error instanceof Error && error.message.includes("HTTP 429");
      if (!isRateLimit || attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
    }
  }
  throw new Error("Exhausted live embedding retries");
}

async function runLiveEvaluation() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;

  if (!supabaseUrl || !supabaseAnonKey || !geminiKey) {
    console.error(
      "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, or GEMINI_API_KEY for --live evaluation.",
    );
    process.exitCode = 1;
    return;
  }

  const supabase = createClient(
    supabaseUrl,
    supabaseAnonKey,
  ) as unknown as Pick<AppSupabaseClient, "from" | "rpc">;

  console.log(
    `=== StageCraft Live Search Evaluation (threshold=${DEFAULT_SEMANTIC_THRESHOLD}) ===`,
  );
  let categoryChecked = 0;
  let categoryMatches = 0;
  let positiveTotal = 0;
  let reciprocalRankSum = 0;
  let negativeTotal = 0;
  let negativeRejected = 0;

  const LIVE_CATALOG_NAME_ALIASES: Record<string, string> = {
    "Victorian Gothic Gown": "Victorian Gothic Dress",
    "Royal Golden Crown": "Golden Crown (Royal)",
    "LED Stage Par Can Light": "LED Stage Light (Par Can)",
  };

  const fixtureNameById = new Map(
    FIXTURE_CATALOG.map((p) => [
      p.id,
      LIVE_CATALOG_NAME_ALIASES[p.name] ?? p.name,
    ]),
  );

  let recallSum = 0;

  for (const q of EVAL_QUERIES) {
    const expectedNames = q.expectedIds
      .map((id) => fixtureNameById.get(id))
      .filter((name): name is string => Boolean(name));

    const start = performance.now();
    const res = await executeHybridProductSearch(
      { supabase, generateQueryEmbedding: generateLiveQueryEmbedding },
      {
        query: q.query,
        category: q.category,
        matchThreshold: DEFAULT_SEMANTIC_THRESHOLD,
        limit: 5,
      },
    );
    const ms = Math.round(performance.now() - start);
    if (q.category && res.products.length > 0) {
      categoryChecked += res.products.length;
      categoryMatches += res.products.filter(
        (p) => p.category === q.category,
      ).length;
    }

    const topSim = res.products[0]?.similarity;
    const simStr =
      typeof topSim === "number" ? `, topSim=${topSim.toFixed(3)}` : "";

    if (expectedNames.length === 0) {
      negativeTotal += 1;
      if (res.products.length === 0) negativeRejected += 1;
    } else {
      positiveTotal += 1;
      const expectedSet = new Set(expectedNames);
      const foundNames = res.products.map((p) => p.name);
      const hits = foundNames.filter((name) => expectedSet.has(name)).length;
      recallSum += hits / expectedSet.size;
      const firstRank = foundNames.findIndex((n) => expectedSet.has(n));
      if (firstRank >= 0) reciprocalRankSum += 1 / (firstRank + 1);
    }

    console.log(
      `[${q.bucket}] ${q.id} (${ms}ms, mode=${res.searchMode}${simStr}) -> ${res.count} result(s): ${res.products
        .map((p) => p.name)
        .join(", ")}`,
    );

    await new Promise((resolve) => setTimeout(resolve, 350));
  }

  const recall = positiveTotal > 0 ? recallSum / positiveTotal : 0;
  const mrr = positiveTotal > 0 ? reciprocalRankSum / positiveTotal : 0;
  const catPrec = categoryChecked > 0 ? categoryMatches / categoryChecked : 1;
  const negReject = negativeTotal > 0 ? negativeRejected / negativeTotal : 1;

  console.log("");
  console.log(
    `Live Summary | Recall@5: ${formatPct(recall)} | MRR@5: ${mrr.toFixed(3)} | Cat Prec: ${formatPct(catPrec)} | Neg Reject: ${formatPct(negReject)}`,
  );
}

function runOfflineEvaluation() {
  const { hybrid, semanticOnly, lexicalOnly } = runOfflineSearchEval();

  console.log("=== StageCraft Offline Search Evaluation (18 labeled queries) ===");
  console.log(
    `Positive queries: ${hybrid.positiveQueries} | Negative queries: ${hybrid.negativeQueries}`,
  );
  console.log("");

  for (const m of [hybrid, semanticOnly, lexicalOnly]) {
    console.log(
      `${m.mode.padEnd(14)} | Recall@5: ${formatPct(m.recallAt5).padEnd(6)} | MRR@5: ${m.mrrAt5.toFixed(3)} | Cat Prec: ${formatPct(m.categoryPrecision).padEnd(6)} | Neg Reject: ${formatPct(m.negativeRejectionRate)} | ${m.durationMs}ms`,
    );
  }

  const passed =
    hybrid.recallAt5 >= 0.9 &&
    hybrid.mrrAt5 >= 0.9 &&
    hybrid.categoryPrecision === 1 &&
    hybrid.negativeRejectionRate === 1;

  if (!passed) {
    console.error("\nOffline hybrid search quality gate failed.");
    process.exitCode = 1;
    return;
  }

  console.log("\nOffline hybrid search quality gate PASSED.");
}

async function main() {
  if (process.argv.includes("--live")) {
    await runLiveEvaluation();
    return;
  }
  runOfflineEvaluation();
}

void main();

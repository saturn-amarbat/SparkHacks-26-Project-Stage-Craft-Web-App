/**
 * Offline & Live Search Retrieval Evaluation Harness
 *
 * Offline fixture mode (default, zero API calls):
 *   npm run eval:search
 *
 * Optional live mode (requires NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY,
 * and OPENAI_API_KEY in .env.local):
 *   npx tsx --env-file=.env.local scripts/eval-search.ts --live
 */
import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "../lib/ai/tools";
import {
  DEFAULT_SEMANTIC_THRESHOLD,
  executeHybridProductSearch,
} from "../lib/search/hybrid";
import { EVAL_QUERIES, runOfflineSearchEval } from "../lib/search/eval";

function formatPct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

async function runLiveEvaluation() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;

  if (!supabaseUrl || !supabaseAnonKey || !openaiKey) {
    console.error(
      "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, or OPENAI_API_KEY for --live evaluation.",
    );
    process.exitCode = 1;
    return;
  }

  const supabase = createClient(
    supabaseUrl,
    supabaseAnonKey,
  ) as unknown as Pick<AppSupabaseClient, "from" | "rpc">;
  const openai = new OpenAI({ apiKey: openaiKey });

  const generateEmbedding = async (text: string) => {
    const res = await openai.embeddings.create({
      model: "text-embedding-3-small",
      input: text,
    });
    return res.data[0].embedding;
  };

  console.log("=== StageCraft Live Search Evaluation ===");
  let categoryChecked = 0;
  let categoryMatches = 0;

  for (const q of EVAL_QUERIES) {
    const start = performance.now();
    const res = await executeHybridProductSearch(
      { supabase, generateQueryEmbedding: generateEmbedding },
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
    console.log(
      `[${q.bucket}] ${q.id} (${ms}ms, mode=${res.searchMode}) -> ${res.count} result(s): ${res.products
        .map((p) => p.name)
        .join(", ")}`,
    );
  }

  if (categoryChecked > 0) {
    console.log(
      `Live Category Precision: ${formatPct(categoryMatches / categoryChecked)}`,
    );
  }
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

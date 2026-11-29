import { z } from "zod";
import type { AppSupabaseClient, CatalogProduct } from "@/lib/ai/tools";

// Calibrated against L2-normalized 1536-dim gemini-embedding-001 scores
// (live benchmark separation: negative ceiling 0.544 vs. positive floor 0.601).
export const DEFAULT_SEMANTIC_THRESHOLD = 0.58;
export const DEFAULT_RRF_K = 60;
export const DEFAULT_SEARCH_LIMIT = 5;
export const MAX_SEARCH_LIMIT = 20;
export const DEFAULT_EMBEDDING_TIMEOUT_MS = 5000;

export type SearchMode = "hybrid" | "lexical_fallback";
export type ProductCategoryName = "Costume" | "Prop" | "Equipment";

const CATEGORY_ALIASES: Record<string, ProductCategoryName> = {
  costume: "Costume",
  costumes: "Costume",
  prop: "Prop",
  props: "Prop",
  equipment: "Equipment",
};

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "for",
  "from",
  "i",
  "in",
  "is",
  "it",
  "me",
  "my",
  "need",
  "of",
  "on",
  "or",
  "playing",
  "looking",
  "find",
  "want",
  "the",
  "to",
  "with",
]);

export function normalizeCategoryFilter(
  value?: string | null,
): ProductCategoryName | undefined {
  if (!value) return undefined;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed || trimmed === "all") return undefined;
  return CATEGORY_ALIASES[trimmed];
}

const HybridSearchInputSchema = z.object({
  query: z.string().trim().min(1, "Search query cannot be empty").max(500),
  category: z.string().optional().nullable(),
  matchThreshold: z.number().min(0).max(1).default(DEFAULT_SEMANTIC_THRESHOLD),
  limit: z.number().int().min(1).max(MAX_SEARCH_LIMIT).default(DEFAULT_SEARCH_LIMIT),
  rrfK: z.number().int().min(1).max(200).default(DEFAULT_RRF_K),
});

export interface NormalizedHybridSearchParams {
  query: string;
  category?: ProductCategoryName;
  matchThreshold: number;
  limit: number;
  rrfK: number;
}

export function normalizeHybridSearchInput(input: {
  query: string;
  category?: string | null;
  matchThreshold?: number;
  limit?: number;
  rrfK?: number;
}): { ok: true; data: NormalizedHybridSearchParams } | { ok: false; error: string } {
  const parsed = HybridSearchInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message || "Invalid search parameters",
    };
  }

  let normalizedCategory: ProductCategoryName | undefined;
  if (parsed.data.category && parsed.data.category.trim().toLowerCase() !== "all") {
    normalizedCategory = normalizeCategoryFilter(parsed.data.category);
    if (!normalizedCategory) {
      return {
        ok: false,
        error: "Category must be Costume, Prop, or Equipment",
      };
    }
  }

  return {
    ok: true,
    data: {
      query: parsed.data.query,
      category: normalizedCategory,
      matchThreshold: parsed.data.matchThreshold,
      limit: parsed.data.limit,
      rrfK: parsed.data.rrfK,
    },
  };
}

function normalizeToken(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.length > 4 && lower.endsWith("ies")) {
    return `${lower.slice(0, -3)}y`;
  }
  if (lower.length > 3 && lower.endsWith("s") && !lower.endsWith("ss")) {
    return lower.slice(0, -1);
  }
  return lower;
}

export function tokenizeSearchTerms(text: string): string[] {
  const rawTokens = text.toLowerCase().match(/[a-z0-9]+/g) || [];
  const tokens: string[] = [];
  for (const token of rawTokens) {
    if (STOP_WORDS.has(token)) continue;
    tokens.push(normalizeToken(token));
  }
  return [...new Set(tokens)];
}

export interface SearchableCatalogItem extends CatalogProduct {
  tags?: string[];
  embedding?: number[];
}

export interface ScoredProduct extends SearchableCatalogItem {
  similarity?: number;
  lexicalScore?: number;
  fts_rank?: number;
  rrfScore?: number;
  rrf_score?: number;
}

export function computeCosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function scoreLexicalMatch(
  product: SearchableCatalogItem,
  query: string,
): number {
  const terms = tokenizeSearchTerms(query);
  if (terms.length === 0) return 0;

  const nameTokens = new Set(tokenizeSearchTerms(product.name || ""));
  const categoryTokens = new Set(tokenizeSearchTerms(product.category || ""));
  const tagTokens = new Set(
    tokenizeSearchTerms((product.tags || []).join(" ")),
  );
  const descTokens = new Set(tokenizeSearchTerms(product.description || ""));

  let score = 0;
  for (const term of terms) {
    if (nameTokens.has(term)) score += 3.0;
    if (categoryTokens.has(term)) score += 2.0;
    if (tagTokens.has(term)) score += 2.0;
    if (descTokens.has(term)) score += 1.0;
  }

  const trimmedLower = query.trim().toLowerCase();
  if (
    trimmedLower.length >= 3 &&
    (product.name || "").toLowerCase().includes(trimmedLower)
  ) {
    score += 4.0;
  }

  return Math.round(score * 1000) / 1000;
}

export function fuseRankedResults(
  semanticHits: Array<SearchableCatalogItem & { similarity: number }>,
  lexicalHits: Array<SearchableCatalogItem & { lexicalScore: number }>,
  options: { rrfK?: number; limit?: number } = {},
): ScoredProduct[] {
  const rrfK = options.rrfK ?? DEFAULT_RRF_K;
  const limit = options.limit ?? DEFAULT_SEARCH_LIMIT;

  const byId = new Map<
    string,
    {
      item: SearchableCatalogItem;
      semRank?: number;
      lexRank?: number;
      similarity: number;
      lexicalScore: number;
    }
  >();

  semanticHits.forEach((hit, index) => {
    byId.set(hit.id, {
      item: hit,
      semRank: index + 1,
      similarity: hit.similarity,
      lexicalScore: 0,
    });
  });

  lexicalHits.forEach((hit, index) => {
    const existing = byId.get(hit.id);
    if (existing) {
      existing.lexRank = index + 1;
      existing.lexicalScore = hit.lexicalScore;
    } else {
      byId.set(hit.id, {
        item: hit,
        lexRank: index + 1,
        similarity: 0,
        lexicalScore: hit.lexicalScore,
      });
    }
  });

  const fused: ScoredProduct[] = [];
  for (const entry of byId.values()) {
    const semContrib = entry.semRank ? 1 / (rrfK + entry.semRank) : 0;
    const lexContrib = entry.lexRank ? 1 / (rrfK + entry.lexRank) : 0;
    const rrfScore = Math.round((semContrib + lexContrib) * 1e6) / 1e6;

    fused.push({
      ...entry.item,
      similarity: entry.similarity,
      lexicalScore: entry.lexicalScore,
      rrfScore,
      rrf_score: rrfScore,
    });
  }

  fused.sort((a, b) => {
    const rrfDiff = (b.rrfScore ?? 0) - (a.rrfScore ?? 0);
    if (rrfDiff !== 0) return rrfDiff;
    const simDiff = (b.similarity ?? 0) - (a.similarity ?? 0);
    if (simDiff !== 0) return simDiff;
    const lexDiff = (b.lexicalScore ?? 0) - (a.lexicalScore ?? 0);
    if (lexDiff !== 0) return lexDiff;
    const nameDiff = (a.name || "").localeCompare(b.name || "");
    if (nameDiff !== 0) return nameDiff;
    return a.id.localeCompare(b.id);
  });

  return fused.slice(0, limit);
}

export interface HybridSearchDeps {
  supabase: Pick<AppSupabaseClient, "from" | "rpc">;
  generateQueryEmbedding: (text: string) => Promise<number[]>;
  embeddingTimeoutMs?: number;
}

export interface HybridSearchResult {
  success: boolean;
  products: ScoredProduct[];
  count: number;
  query?: string;
  category?: ProductCategoryName;
  searchMode: SearchMode;
  error?: string;
}

async function generateEmbeddingWithTimeout(
  generateQueryEmbedding: (text: string) => Promise<number[]>,
  query: string,
  timeoutMs: number,
): Promise<number[] | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const embeddingPromise = generateQueryEmbedding(query);
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Embedding timed out")), timeoutMs);
    });
    const vector = await Promise.race([embeddingPromise, timeoutPromise]);
    if (!Array.isArray(vector) || vector.length === 0) {
      return null;
    }
    return vector;
  } catch (error) {
    console.warn(
      "Semantic embedding unavailable; falling back to lexical search:",
      error instanceof Error ? error.name : "Error",
    );
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function executeHybridProductSearch(
  deps: HybridSearchDeps,
  input: {
    query: string;
    category?: string | null;
    matchThreshold?: number;
    limit?: number;
    rrfK?: number;
  },
): Promise<HybridSearchResult> {
  const normalized = normalizeHybridSearchInput(input);
  if (!normalized.ok) {
    return {
      success: false,
      products: [],
      count: 0,
      searchMode: "lexical_fallback",
      error: normalized.error,
    };
  }

  const params = normalized.data;
  const timeoutMs = deps.embeddingTimeoutMs ?? DEFAULT_EMBEDDING_TIMEOUT_MS;
  const queryEmbedding = await generateEmbeddingWithTimeout(
    deps.generateQueryEmbedding,
    params.query,
    timeoutMs,
  );
  const searchMode: SearchMode = queryEmbedding ? "hybrid" : "lexical_fallback";

  const { data: rpcData, error: rpcError } = await deps.supabase.rpc(
    "search_products_hybrid",
    {
      query_text: params.query,
      query_embedding: queryEmbedding,
      filter_category: params.category ?? null,
      match_threshold: params.matchThreshold,
      match_count: params.limit,
      rrf_k: params.rrfK,
    },
  );

  if (!rpcError) {
    const products = Array.isArray(rpcData)
      ? (rpcData as ScoredProduct[]).slice(0, params.limit)
      : [];
    return {
      success: true,
      products,
      count: products.length,
      query: params.query,
      category: params.category,
      searchMode,
    };
  }

  const rpcMissing =
    rpcError.code === "PGRST202" ||
    rpcError.code === "42883" ||
    rpcError.message?.includes("search_products_hybrid");

  if (!rpcMissing) {
    console.error("Error executing search_products_hybrid:", rpcError);
    return {
      success: false,
      products: [],
      count: 0,
      query: params.query,
      category: params.category,
      searchMode,
      error: "Failed to search inventory",
    };
  }

  // Graceful fallback for databases where 202611290002 migration has not been applied yet.
  let semanticHits: Array<SearchableCatalogItem & { similarity: number }> = [];
  if (queryEmbedding) {
    const { data: legacyData, error: legacyErr } = await deps.supabase.rpc(
      "match_products",
      {
        query_embedding: queryEmbedding,
        match_threshold: params.matchThreshold,
        match_count: params.category ? params.limit * 3 : params.limit,
      },
    );
    if (!legacyErr && Array.isArray(legacyData)) {
      semanticHits = (legacyData as Array<SearchableCatalogItem & { similarity: number }>)
        .filter((p) => !params.category || p.category === params.category)
        .slice(0, params.limit * 2);
    }
  }

  let catalogQuery = deps.supabase
    .from("products")
    .select("id, name, description, category, tags, rental_price_per_day, purchase_price, image_url, available")
    .eq("available", true);

  if (params.category) {
    catalogQuery = catalogQuery.eq("category", params.category);
  }

  const { data: catalogRows, error: catalogError } = await catalogQuery.limit(100);
  if (catalogError) {
    console.error("Error in lexical fallback query:", catalogError);
    if (semanticHits.length > 0) {
      return {
        success: true,
        products: semanticHits.slice(0, params.limit),
        count: Math.min(semanticHits.length, params.limit),
        query: params.query,
        category: params.category,
        searchMode,
      };
    }
    return {
      success: false,
      products: [],
      count: 0,
      query: params.query,
      category: params.category,
      searchMode,
      error: "Failed to search inventory",
    };
  }

  const lexicalHits = (Array.isArray(catalogRows)
    ? (catalogRows as SearchableCatalogItem[])
    : []
  )
    .map((item) => ({
      ...item,
      lexicalScore: scoreLexicalMatch(item, params.query),
    }))
    .filter((item) => item.lexicalScore > 0)
    .sort((a, b) => b.lexicalScore - a.lexicalScore)
    .slice(0, params.limit * 2);

  const fused = fuseRankedResults(semanticHits, lexicalHits, {
    rrfK: params.rrfK,
    limit: params.limit,
  });

  return {
    success: true,
    products: fused,
    count: fused.length,
    query: params.query,
    category: params.category,
    searchMode,
  };
}

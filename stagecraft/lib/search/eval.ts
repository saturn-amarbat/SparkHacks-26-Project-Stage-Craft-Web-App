import {
  DEFAULT_RRF_K,
  DEFAULT_SEMANTIC_THRESHOLD,
  computeCosineSimilarity,
  fuseRankedResults,
  scoreLexicalMatch,
  type ProductCategoryName,
  type ScoredProduct,
  type SearchableCatalogItem,
} from "@/lib/search/hybrid";

// 12-dim deterministic theatrical concept basis for offline retrieval evaluation:
// [1920s_jazz, shakespeare_hamlet, victorian_gothic, medieval_fantasy, combat_weapon,
//  royalty, wearable_attire, tabletop_or_hand_prop, lighting_dmx, audio_sound, atmosphere_fx, 1950s_retro]
type ConceptVector = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

function normalizeVec(v: ConceptVector): number[] {
  const norm = Math.sqrt(v.reduce((sum, x) => sum + x * x, 0));
  if (norm === 0) return v.map(() => 0);
  return v.map((x) => Math.round((x / norm) * 1e6) / 1e6);
}

export interface FixtureCatalogItem extends SearchableCatalogItem {
  embedding: number[];
}

export const FIXTURE_CATALOG: FixtureCatalogItem[] = [
  {
    id: "10000000-0000-4000-8000-000000000001",
    name: "1920s Black Tuxedo",
    description:
      "Authentic Jazz Age formal tuxedo with satin lapels. Ideal for a modern-dress Hamlet in a Gatsby-era production.",
    category: "Costume",
    tags: ["1920s", "tuxedo", "menswear", "formal", "jazz age", "hamlet"],
    rental_price_per_day: 45,
    image_url: "https://images.unsplash.com/photo-1507679799987-c73779587ccf?w=800",
    available: true,
    embedding: normalizeVec([1.0, 0.7, 0, 0, 0, 0, 0.9, 0, 0, 0, 0, 0]),
  },
  {
    id: "10000000-0000-4000-8000-000000000002",
    name: "Replica Human Skull (Yorick)",
    description:
      "Museum-quality aged resin skull prop for the iconic graveyard monologue in Hamlet.",
    category: "Prop",
    tags: ["skull", "yorick", "hamlet", "shakespeare", "graveyard", "prop"],
    rental_price_per_day: 15,
    image_url: "/catalog/replica-human-skull-yorick.jpg",
    available: true,
    embedding: normalizeVec([0.2, 1.0, 0.3, 0, 0, 0, 0, 0.9, 0, 0, 0, 0]),
  },
  {
    id: "10000000-0000-4000-8000-000000000003",
    name: "Art Deco Cufflinks Set",
    description:
      "Silver-plated Art Deco geometric cufflinks for 1920s formal menswear.",
    category: "Costume",
    tags: ["art deco", "1920s", "cufflinks", "accessories", "menswear"],
    rental_price_per_day: 8,
    image_url: "/catalog/art-deco-cufflinks.jpg",
    available: true,
    embedding: normalizeVec([0.95, 0.2, 0, 0, 0, 0, 0.75, 0.2, 0, 0, 0, 0]),
  },
  {
    id: "10000000-0000-4000-8000-000000000004",
    name: "Flapper Dress (Gold Sequins)",
    description:
      "Beaded 1920s Jazz Age fringed cocktail dress for Gatsby speakeasy scenes.",
    category: "Costume",
    tags: ["1920s", "flapper", "dress", "sequins", "jazz age", "gatsby"],
    rental_price_per_day: 48,
    image_url: "/catalog/flapper-dress-gold-sequins.jpg",
    available: true,
    embedding: normalizeVec([1.0, 0, 0, 0, 0, 0, 0.9, 0, 0, 0, 0, 0]),
  },
  {
    id: "10000000-0000-4000-8000-000000000005",
    name: "Victorian Gothic Gown",
    description:
      "Dark velvet mourning gown with lace bodice for 19th-century drama and haunted manor productions.",
    category: "Costume",
    tags: ["victorian", "gothic", "dress", "mourning", "period"],
    rental_price_per_day: 55,
    image_url: "/catalog/victorian-gothic-dress.jpg",
    available: true,
    embedding: normalizeVec([0, 0.2, 1.0, 0, 0, 0, 0.9, 0, 0, 0, 0, 0]),
  },
  {
    id: "10000000-0000-4000-8000-000000000006",
    name: "Ornate Silver Candelabra",
    description:
      "Five-arm gothic silver candle holder for eerie castle dining tables and Victorian parlors.",
    category: "Prop",
    tags: ["candelabra", "gothic", "victorian", "candles", "dining"],
    rental_price_per_day: 28,
    image_url: "/catalog/ornate-silver-candelabra.jpg",
    available: true,
    embedding: normalizeVec([0, 0.2, 1.0, 0.2, 0, 0.2, 0, 0.95, 0, 0, 0, 0]),
  },
  {
    id: "10000000-0000-4000-8000-000000000007",
    name: "Victorian Tea Set",
    description:
      "Porcelain parlor tea service for period Victorian drawing room scenes.",
    category: "Prop",
    tags: ["tea set", "victorian", "porcelain", "dining", "period"],
    rental_price_per_day: 32,
    image_url: "https://images.unsplash.com/photo-1564890369478-c89ca6d9cde9?w=800",
    available: true,
    embedding: normalizeVec([0, 0, 0.95, 0, 0, 0, 0, 0.95, 0, 0, 0, 0]),
  },
  {
    id: "10000000-0000-4000-8000-000000000008",
    name: "Medieval Knight Armor Set",
    description:
      "Articulated steel-finish plate armor with breastplate and helm for medieval battles and jousts.",
    category: "Costume",
    tags: ["medieval", "armor", "knight", "fantasy", "shakespeare"],
    rental_price_per_day: 85,
    image_url: "/catalog/medieval-knight-armor.jpg",
    available: true,
    embedding: normalizeVec([0, 0.3, 0, 1.0, 0.7, 0.2, 0.9, 0, 0, 0, 0, 0]),
  },
  {
    id: "10000000-0000-4000-8000-000000000009",
    name: "Theatrical Sword (Rapier)",
    description:
      "Balanced stage-combat blunted rapier for Shakespearean and Renaissance duel choreography.",
    category: "Prop",
    tags: ["sword", "rapier", "stage combat", "duel", "shakespeare"],
    rental_price_per_day: 20,
    image_url: "/catalog/theatrical-sword-rapier.jpg",
    available: true,
    embedding: normalizeVec([0, 0.6, 0, 0.5, 1.0, 0, 0, 0.85, 0, 0, 0, 0]),
  },
  {
    id: "10000000-0000-4000-8000-000000000010",
    name: "Royal Golden Crown",
    description:
      "Jeweled theatrical monarch crown prop for kings, queens, and Macbeth or Hamlet royalty.",
    category: "Prop",
    tags: ["crown", "royalty", "king", "queen", "shakespeare", "golden"],
    rental_price_per_day: 22,
    image_url: "/catalog/golden-crown-royal.jpg",
    available: true,
    embedding: normalizeVec([0, 0.5, 0, 0.5, 0, 1.0, 0, 0.9, 0, 0, 0, 0]),
  },
  {
    id: "10000000-0000-4000-8000-000000000011",
    name: "Elizabethan Court Gown",
    description:
      "Embroidered brocade royal court gown for Shakespearean queens and Renaissance nobility.",
    category: "Costume",
    tags: ["elizabethan", "gown", "royalty", "renaissance", "shakespeare"],
    rental_price_per_day: 95,
    image_url: "/catalog/elizabethan-court-gown.jpg",
    available: true,
    embedding: normalizeVec([0, 0.5, 0, 0.4, 0, 0.95, 0.95, 0, 0, 0, 0, 0]),
  },
  {
    id: "10000000-0000-4000-8000-000000000012",
    name: "1950s Housewife Dress",
    description:
      "Mid-century A-line floral swing dress with apron for 1950s suburban kitchen scenes.",
    category: "Costume",
    tags: ["1950s", "housewife", "dress", "retro", "vintage"],
    rental_price_per_day: 35,
    image_url: "/catalog/1950s-housewife-dress.jpg",
    available: true,
    embedding: normalizeVec([0, 0, 0, 0, 0, 0, 0.9, 0, 0, 0, 0, 1.0]),
  },
  {
    id: "10000000-0000-4000-8000-000000000013",
    name: "Vintage Rotary Telephone",
    description:
      "1950s black Bakelite desk rotary phone prop for mid-century living room and office sets.",
    category: "Prop",
    tags: ["telephone", "rotary", "1950s", "vintage", "prop"],
    rental_price_per_day: 15,
    image_url: "/catalog/vintage-rotary-telephone.jpg",
    available: true,
    embedding: normalizeVec([0, 0, 0, 0, 0, 0, 0, 0.9, 0, 0, 0, 0.95]),
  },
  {
    id: "10000000-0000-4000-8000-000000000014",
    name: "LED Stage Par Can Light",
    description:
      "DMX-controllable RGBW stage wash lighting fixture for theatrical rigs.",
    category: "Equipment",
    tags: ["lighting", "led", "par can", "dmx", "stage light"],
    rental_price_per_day: 45,
    image_url: "/catalog/led-stage-light-par-can.jpg",
    available: true,
    embedding: normalizeVec([0, 0, 0, 0, 0, 0, 0, 0, 1.0, 0, 0.1, 0]),
  },
  {
    id: "10000000-0000-4000-8000-000000000015",
    name: "Moving Head Light",
    description:
      "Intelligent DMX moving-head spotlight for concerts, musicals, and dramatic cues.",
    category: "Equipment",
    tags: ["moving head", "dmx", "lighting", "spotlight", "stage light"],
    rental_price_per_day: 115,
    image_url: "/catalog/moving-head-light.jpg",
    available: true,
    embedding: normalizeVec([0, 0, 0, 0, 0, 0, 0, 0, 1.0, 0, 0, 0]),
  },
  {
    id: "10000000-0000-4000-8000-000000000016",
    name: "Fog Machine (Professional)",
    description:
      "High-output theatrical haze and atmospheric smoke generator for eerie haunted scenes.",
    category: "Equipment",
    tags: ["fog machine", "smoke", "haze", "atmosphere", "effects"],
    rental_price_per_day: 65,
    image_url: "/catalog/fog-machine-professional.jpg",
    available: true,
    embedding: normalizeVec([0, 0, 0.4, 0, 0, 0, 0, 0, 0.2, 0, 1.0, 0]),
  },
  {
    id: "10000000-0000-4000-8000-000000000017",
    name: "Wireless Lavalier Microphone",
    description:
      "Discreet theatrical bodypack wireless lapel mic system for actors and vocalists.",
    category: "Equipment",
    tags: ["microphone", "wireless", "lavalier", "audio", "sound"],
    rental_price_per_day: 55,
    image_url: "/catalog/wireless-lavalier-microphone.jpg",
    available: true,
    embedding: normalizeVec([0, 0, 0, 0, 0, 0, 0, 0, 0, 1.0, 0, 0]),
  },
  {
    id: "10000000-0000-4000-8000-000000000018",
    name: "Portable Sound Mixer",
    description:
      "16-channel compact digital mixing console for live theater sound reinforcement.",
    category: "Equipment",
    tags: ["mixer", "audio", "sound", "console", "digital"],
    rental_price_per_day: 95,
    image_url: "https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?w=800",
    available: true,
    embedding: normalizeVec([0, 0, 0, 0, 0, 0, 0, 0, 0, 1.0, 0, 0]),
  },
];

export interface EvalQueryCase {
  id: string;
  bucket: "scene_mood" | "exact_lookup" | "category_filtered" | "negative";
  query: string;
  category?: ProductCategoryName;
  expectedIds: string[];
  queryEmbedding: number[];
}

export const EVAL_QUERIES: EvalQueryCase[] = [
  // Scene-mood / creative character prompts
  {
    id: "q_hamlet_1920s",
    bucket: "scene_mood",
    query: "melancholy prince in a 1920s New York production",
    expectedIds: [
      "10000000-0000-4000-8000-000000000001",
      "10000000-0000-4000-8000-000000000002",
    ],
    queryEmbedding: normalizeVec([0.95, 0.9, 0, 0, 0, 0, 0.5, 0.4, 0, 0, 0, 0]),
  },
  {
    id: "q_gothic_manor",
    bucket: "scene_mood",
    query: "haunted 19th century manor parlor mourning scene",
    expectedIds: [
      "10000000-0000-4000-8000-000000000005",
      "10000000-0000-4000-8000-000000000006",
    ],
    queryEmbedding: normalizeVec([0, 0, 1.0, 0, 0, 0, 0.4, 0.5, 0, 0, 0.2, 0]),
  },
  {
    id: "q_jousting_tournament",
    bucket: "scene_mood",
    query: "castle tournament jousting duel attire and blade",
    expectedIds: [
      "10000000-0000-4000-8000-000000000008",
      "10000000-0000-4000-8000-000000000009",
    ],
    queryEmbedding: normalizeVec([0, 0.2, 0, 0.9, 0.9, 0, 0.4, 0.4, 0, 0, 0, 0]),
  },
  {
    id: "q_suburban_fifties",
    bucket: "scene_mood",
    query: "mid-century suburban kitchen and living room set",
    expectedIds: [
      "10000000-0000-4000-8000-000000000012",
      "10000000-0000-4000-8000-000000000013",
    ],
    queryEmbedding: normalizeVec([0, 0, 0, 0, 0, 0, 0.4, 0.4, 0, 0, 0, 1.0]),
  },
  {
    id: "q_eerie_mist",
    bucket: "scene_mood",
    query: "eerie atmospheric haze for haunted graveyard entrance",
    expectedIds: ["10000000-0000-4000-8000-000000000016"],
    queryEmbedding: normalizeVec([0, 0, 0.4, 0, 0, 0, 0, 0, 0.1, 0, 1.0, 0]),
  },

  // Exact / near-exact item lookups
  {
    id: "q_exact_yorick",
    bucket: "exact_lookup",
    query: "Yorick skull",
    expectedIds: ["10000000-0000-4000-8000-000000000002"],
    queryEmbedding: normalizeVec([0, 1.0, 0, 0, 0, 0, 0, 0.9, 0, 0, 0, 0]),
  },
  {
    id: "q_exact_cufflinks",
    bucket: "exact_lookup",
    query: "Art Deco cufflinks",
    expectedIds: ["10000000-0000-4000-8000-000000000003"],
    queryEmbedding: normalizeVec([0.9, 0, 0, 0, 0, 0, 0.7, 0.2, 0, 0, 0, 0]),
  },
  {
    id: "q_exact_lavalier",
    bucket: "exact_lookup",
    query: "wireless lavalier microphone",
    expectedIds: ["10000000-0000-4000-8000-000000000017"],
    queryEmbedding: normalizeVec([0, 0, 0, 0, 0, 0, 0, 0, 0, 1.0, 0, 0]),
  },
  {
    id: "q_exact_mixer",
    bucket: "exact_lookup",
    query: "portable digital sound mixer",
    expectedIds: ["10000000-0000-4000-8000-000000000018"],
    queryEmbedding: normalizeVec([0, 0, 0, 0, 0, 0, 0, 0, 0, 1.0, 0, 0]),
  },
  {
    id: "q_exact_rapier",
    bucket: "exact_lookup",
    query: "stage combat rapier sword",
    expectedIds: ["10000000-0000-4000-8000-000000000009"],
    queryEmbedding: normalizeVec([0, 0.4, 0, 0.3, 1.0, 0, 0, 0.7, 0, 0, 0, 0]),
  },

  // Category-filtered queries
  {
    id: "q_cat_royal_prop",
    bucket: "category_filtered",
    query: "royal monarch shakespeare",
    category: "Prop",
    expectedIds: ["10000000-0000-4000-8000-000000000010"],
    queryEmbedding: normalizeVec([0, 0.5, 0, 0.3, 0, 1.0, 0.4, 0.4, 0, 0, 0, 0]),
  },
  {
    id: "q_cat_royal_costume",
    bucket: "category_filtered",
    query: "royal monarch shakespeare",
    category: "Costume",
    expectedIds: ["10000000-0000-4000-8000-000000000011"],
    queryEmbedding: normalizeVec([0, 0.5, 0, 0.3, 0, 1.0, 0.4, 0.4, 0, 0, 0, 0]),
  },
  {
    id: "q_cat_dmx_equipment",
    bucket: "category_filtered",
    query: "DMX stage lighting fixture",
    category: "Equipment",
    expectedIds: [
      "10000000-0000-4000-8000-000000000014",
      "10000000-0000-4000-8000-000000000015",
    ],
    queryEmbedding: normalizeVec([0, 0, 0, 0, 0, 0, 0, 0, 1.0, 0, 0, 0]),
  },
  {
    id: "q_cat_jazz_costume",
    bucket: "category_filtered",
    query: "jazz age 1920s attire",
    category: "Costume",
    expectedIds: [
      "10000000-0000-4000-8000-000000000001",
      "10000000-0000-4000-8000-000000000004",
    ],
    queryEmbedding: normalizeVec([1.0, 0, 0, 0, 0, 0, 0.9, 0, 0, 0, 0, 0]),
  },

  // Negative / out-of-domain queries (expected 0 results)
  {
    id: "q_neg_moonwalk",
    bucket: "negative",
    query: "inflatable bouncy moonwalk",
    expectedIds: [],
    queryEmbedding: normalizeVec([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  },
  {
    id: "q_neg_espresso",
    bucket: "negative",
    query: "commercial espresso brewer",
    expectedIds: [],
    queryEmbedding: normalizeVec([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  },
  {
    id: "q_neg_forklift",
    bucket: "negative",
    query: "hydraulic forklift pallet",
    expectedIds: [],
    queryEmbedding: normalizeVec([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  },
  {
    id: "q_neg_scuba",
    bucket: "negative",
    query: "neoprene scuba wetsuit",
    expectedIds: [],
    queryEmbedding: normalizeVec([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  },
];

export type OfflineRetrievalMode = "hybrid" | "semantic_only" | "lexical_only";

export function searchFixtureCatalog(
  queryCase: EvalQueryCase,
  mode: OfflineRetrievalMode,
  options: {
    catalog?: FixtureCatalogItem[];
    matchThreshold?: number;
    limit?: number;
    rrfK?: number;
  } = {},
): ScoredProduct[] {
  const catalog = options.catalog ?? FIXTURE_CATALOG;
  const threshold = options.matchThreshold ?? DEFAULT_SEMANTIC_THRESHOLD;
  const limit = options.limit ?? 5;
  const rrfK = options.rrfK ?? DEFAULT_RRF_K;

  const eligible = catalog.filter(
    (item) =>
      item.available !== false &&
      (!queryCase.category || item.category === queryCase.category),
  );

  const semanticHits =
    mode === "lexical_only"
      ? []
      : eligible
          .map((item) => ({
            ...item,
            similarity: computeCosineSimilarity(
              item.embedding,
              queryCase.queryEmbedding,
            ),
          }))
          .filter((item) => item.similarity >= threshold)
          .sort((a, b) => b.similarity - a.similarity)
          .slice(0, limit * 4);

  const lexicalHits =
    mode === "semantic_only"
      ? []
      : eligible
          .map((item) => ({
            ...item,
            lexicalScore: scoreLexicalMatch(item, queryCase.query),
          }))
          .filter((item) => item.lexicalScore > 0)
          .sort((a, b) => b.lexicalScore - a.lexicalScore)
          .slice(0, limit * 4);

  return fuseRankedResults(semanticHits, lexicalHits, { rrfK, limit });
}

export interface EvalSummaryMetrics {
  mode: OfflineRetrievalMode;
  totalQueries: number;
  positiveQueries: number;
  negativeQueries: number;
  recallAt5: number;
  mrrAt5: number;
  categoryPrecision: number;
  negativeRejectionRate: number;
  durationMs: number;
}

export function evaluateOfflineMode(
  mode: OfflineRetrievalMode,
  queries: EvalQueryCase[] = EVAL_QUERIES,
): EvalSummaryMetrics {
  const start = performance.now();
  const positiveCases = queries.filter((q) => q.expectedIds.length > 0);
  const negativeCases = queries.filter((q) => q.expectedIds.length === 0);
  const categoryCases = positiveCases.filter((q) => Boolean(q.category));

  let recallSum = 0;
  let mrrSum = 0;

  for (const q of positiveCases) {
    const results = searchFixtureCatalog(q, mode, { limit: 5 });
    const returnedIds = results.map((r) => r.id);
    const expectedSet = new Set(q.expectedIds);

    const hits = returnedIds.filter((id) => expectedSet.has(id)).length;
    recallSum += hits / expectedSet.size;

    const firstHitIndex = returnedIds.findIndex((id) => expectedSet.has(id));
    if (firstHitIndex !== -1) {
      mrrSum += 1 / (firstHitIndex + 1);
    }
  }

  let catTotalReturned = 0;
  let catCorrect = 0;
  for (const q of categoryCases) {
    const results = searchFixtureCatalog(q, mode, { limit: 5 });
    catTotalReturned += results.length;
    catCorrect += results.filter((r) => r.category === q.category).length;
  }

  let negativesRejected = 0;
  for (const q of negativeCases) {
    const results = searchFixtureCatalog(q, mode, { limit: 5 });
    if (results.length === 0) {
      negativesRejected += 1;
    }
  }

  const durationMs = Math.round((performance.now() - start) * 100) / 100;

  return {
    mode,
    totalQueries: queries.length,
    positiveQueries: positiveCases.length,
    negativeQueries: negativeCases.length,
    recallAt5:
      positiveCases.length > 0
        ? Math.round((recallSum / positiveCases.length) * 1000) / 1000
        : 1,
    mrrAt5:
      positiveCases.length > 0
        ? Math.round((mrrSum / positiveCases.length) * 1000) / 1000
        : 1,
    categoryPrecision:
      catTotalReturned > 0
        ? Math.round((catCorrect / catTotalReturned) * 1000) / 1000
        : 1,
    negativeRejectionRate:
      negativeCases.length > 0
        ? Math.round((negativesRejected / negativeCases.length) * 1000) / 1000
        : 1,
    durationMs,
  };
}

export function runOfflineSearchEval() {
  const hybrid = evaluateOfflineMode("hybrid");
  const semanticOnly = evaluateOfflineMode("semantic_only");
  const lexicalOnly = evaluateOfflineMode("lexical_only");

  return {
    hybrid,
    semanticOnly,
    lexicalOnly,
  };
}

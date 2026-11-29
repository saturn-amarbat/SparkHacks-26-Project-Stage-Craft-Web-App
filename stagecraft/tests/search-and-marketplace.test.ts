import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AppSupabaseClient } from '../lib/ai/tools';
import {
  DEFAULT_SEMANTIC_THRESHOLD,
  executeHybridProductSearch,
  fuseRankedResults,
  normalizeHybridSearchInput,
  scoreLexicalMatch,
  type SearchableCatalogItem,
} from '../lib/search/hybrid';
import { runOfflineSearchEval } from '../lib/search/eval';
import {
  buildMarketplaceHref,
  parseMarketplaceSearchParams,
  matchesMarketplaceEra,
  sortMarketplaceProducts,
} from '../lib/search/marketplace-params';
import { queryCatalogProducts } from '../lib/products-service';

const TUXEDO: SearchableCatalogItem = {
  id: '10000000-0000-4000-8000-000000000001',
  name: '1920s Black Tuxedo',
  description: 'Jazz Age formal tuxedo for modern-dress Hamlet',
  category: 'Costume',
  tags: ['1920s', 'tuxedo', 'hamlet'],
  rental_price_per_day: 45,
  available: true,
};

const SKULL: SearchableCatalogItem = {
  id: '10000000-0000-4000-8000-000000000002',
  name: 'Replica Human Skull (Yorick)',
  description: 'Aged resin skull prop for Hamlet graveyard scene',
  category: 'Prop',
  tags: ['skull', 'yorick', 'hamlet'],
  rental_price_per_day: 15,
  available: true,
};

const FOG: SearchableCatalogItem = {
  id: '10000000-0000-4000-8000-000000000016',
  name: 'Fog Machine (Professional)',
  description: 'Atmospheric smoke and haze effect machine',
  category: 'Equipment',
  tags: ['fog', 'smoke', 'equipment'],
  rental_price_per_day: 65,
  available: true,
};

test('normalizeHybridSearchInput normalizes category aliases and rejects invalid inputs', () => {
  const valid = normalizeHybridSearchInput({
    query: '  victorian gown  ',
    category: 'costumes',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.query, 'victorian gown');
    assert.equal(valid.data.category, 'Costume');
    assert.equal(valid.data.matchThreshold, DEFAULT_SEMANTIC_THRESHOLD);
  }

  const allCat = normalizeHybridSearchInput({
    query: 'crown',
    category: 'all',
  });
  assert.equal(allCat.ok, true);
  if (allCat.ok) {
    assert.equal(allCat.data.category, undefined);
  }

  const badCat = normalizeHybridSearchInput({
    query: 'crown',
    category: 'Vehicles',
  });
  assert.equal(badCat.ok, false);

  const emptyQuery = normalizeHybridSearchInput({ query: '   ' });
  assert.equal(emptyQuery.ok, false);
});

test('fuseRankedResults boosts items matched by both semantic and lexical signals via RRF', () => {
  const fused = fuseRankedResults(
    [
      { ...FOG, similarity: 0.85 },
      { ...TUXEDO, similarity: 0.8 },
    ],
    [
      { ...TUXEDO, lexicalScore: 9.0 },
      { ...SKULL, lexicalScore: 3.0 },
    ],
    { rrfK: 60, limit: 3 },
  );

  assert.equal(fused[0].id, TUXEDO.id);
  assert.ok((fused[0].rrfScore ?? 0) > (fused[1].rrfScore ?? 0));
  assert.equal(fused.length, 3);
});

test('executeHybridProductSearch passes SQL category filter and degrades gracefully on embedding failure without leaking raw errors', async () => {
  const rpcCalls: Array<{ fn: string; params: Record<string, unknown> }> = [];

  const mockSupabase = {
    async rpc(fn: string, params: Record<string, unknown>) {
      rpcCalls.push({ fn, params });
      return {
        data: [{ ...TUXEDO, similarity: 0.72, fts_rank: 0.4, rrf_score: 0.032 }],
        error: null,
      };
    },
    from() {
      throw new Error('Should not query table directly when hybrid RPC succeeds');
    },
  } as unknown as Pick<AppSupabaseClient, 'from' | 'rpc'>;

  const hybridRes = await executeHybridProductSearch(
    {
      supabase: mockSupabase,
      generateQueryEmbedding: async () => [0.1, 0.2, 0.3],
    },
    { query: '1920s Hamlet', category: 'Costume', limit: 5 },
  );

  assert.equal(hybridRes.success, true);
  assert.equal(hybridRes.searchMode, 'hybrid');
  assert.equal(hybridRes.count, 1);
  assert.equal(rpcCalls[0].fn, 'search_products_hybrid');
  assert.equal(rpcCalls[0].params.filter_category, 'Costume');
  assert.equal(rpcCalls[0].params.match_threshold, DEFAULT_SEMANTIC_THRESHOLD);

  // Embedding failure -> lexical_fallback with query_embedding: null
  const fallbackRes = await executeHybridProductSearch(
    {
      supabase: mockSupabase,
      generateQueryEmbedding: async () => {
        throw new Error('Gemini AIza-secret-internal-failure 429');
      },
    },
    { query: 'tuxedo', category: 'Costume', limit: 5 },
  );

  assert.equal(fallbackRes.success, true);
  assert.equal(fallbackRes.searchMode, 'lexical_fallback');
  assert.equal(fallbackRes.error, undefined);
  assert.equal(rpcCalls[1].params.query_embedding, null);
});

test('executeHybridProductSearch degrades cleanly when search_products_hybrid RPC is not installed', async () => {
  const mockSupabase = {
    async rpc(fn: string) {
      if (fn === 'search_products_hybrid') {
        return {
          data: null,
          error: {
            code: 'PGRST202',
            message: 'Could not find the function search_products_hybrid',
          },
        };
      }
      return { data: [], error: null };
    },
    from() {
      const builder = {
        select() {
          return builder;
        },
        eq() {
          return builder;
        },
        limit: async () => ({ data: [TUXEDO, SKULL], error: null }),
      };
      return builder;
    },
  } as unknown as Pick<AppSupabaseClient, 'from' | 'rpc'>;

  const res = await executeHybridProductSearch(
    {
      supabase: mockSupabase,
      generateQueryEmbedding: async () => {
        throw new Error('offline');
      },
    },
    { query: 'Yorick skull', limit: 5 },
  );

  assert.equal(res.success, true);
  assert.equal(res.searchMode, 'lexical_fallback');
  assert.equal(res.products[0].id, SKULL.id);
  assert.ok(scoreLexicalMatch(SKULL, 'Yorick skull') > 0);
});

test('marketplace search params parser and href builder normalize URL filters cleanly', () => {
  assert.deepEqual(
    parseMarketplaceSearchParams({
      q: ['  1920s tuxedo  ', 'ignored'],
      category: 'costumes',
      era: '1920s',
      sort: 'price_asc',
    }),
    {
      q: '1920s tuxedo',
      category: 'Costume',
      era: '1920s',
      sort: 'price_asc',
      hasActiveFilters: true,
    },
  );

  assert.deepEqual(
    parseMarketplaceSearchParams({
      q: '   ',
      category: 'invalid-cat',
      era: 'future-sci-fi',
      sort: 'random',
    }),
    {
      q: '',
      category: undefined,
      era: undefined,
      sort: 'featured',
      hasActiveFilters: false,
    },
  );

  assert.equal(
    buildMarketplaceHref({
      q: 'tuxedo',
      category: 'Costume',
      era: '1920s',
      sort: 'price_desc',
    }),
    '/marketplace?q=tuxedo&category=Costume&era=1920s&sort=price_desc',
  );
  assert.equal(
    buildMarketplaceHref({ q: 'tuxedo', sort: 'featured' }),
    '/marketplace?q=tuxedo',
  );
  assert.equal(buildMarketplaceHref({}), '/marketplace');

  assert.equal(matchesMarketplaceEra(TUXEDO, '1920s'), true);
  assert.equal(matchesMarketplaceEra(TUXEDO, 'stage_tech'), false);
  assert.equal(matchesMarketplaceEra(SKULL, 'medieval'), true);

  const sortedAsc = sortMarketplaceProducts([TUXEDO, SKULL], 'price_asc');
  assert.equal(sortedAsc[0].id, SKULL.id);
  const sortedDesc = sortMarketplaceProducts([SKULL, TUXEDO], 'price_desc');
  assert.equal(sortedDesc[0].id, TUXEDO.id);
});

test('queryCatalogProducts applies FTS and falls back to escaped ilike when search_tsv is missing', async () => {
  const textSearchCalls: Array<{ col: string; query: string }> = [];
  const orCalls: string[] = [];

  const ftsSupabase = {
    from() {
      const builder = {
        select() {
          return builder;
        },
        eq() {
          return builder;
        },
        textSearch(col: string, query: string) {
          textSearchCalls.push({ col, query });
          return builder;
        },
        order() {
          return builder;
        },
        limit: async () => ({ data: [TUXEDO], error: null }),
      };
      return builder;
    },
  } as unknown as Pick<AppSupabaseClient, 'from'>;

  const ftsRes = await queryCatalogProducts(ftsSupabase, {
    category: 'Costume',
    searchQuery: 'tuxedo',
  });
  assert.equal(ftsRes.error, null);
  assert.equal(ftsRes.data?.length, 1);
  assert.deepEqual(textSearchCalls, [{ col: 'search_tsv', query: 'tuxedo' }]);

  let firstAttempt = true;
  const legacySupabase = {
    from() {
      const builder = {
        select() {
          return builder;
        },
        eq() {
          return builder;
        },
        textSearch() {
          return builder;
        },
        or(expr: string) {
          orCalls.push(expr);
          return builder;
        },
        order() {
          return builder;
        },
        limit: async () => {
          if (firstAttempt) {
            firstAttempt = false;
            return {
              data: null,
              error: { code: '42703', message: 'column products.search_tsv does not exist' },
            };
          }
          return { data: [SKULL], error: null };
        },
      };
      return builder;
    },
  } as unknown as Pick<AppSupabaseClient, 'from'>;

  const fallbackRes = await queryCatalogProducts(legacySupabase, {
    searchQuery: '100% skull, (prop)',
  });
  assert.equal(fallbackRes.error, null);
  assert.equal(fallbackRes.data?.length, 1);
  assert.match(orCalls[0], /100\\% skull/);
});

test('offline search evaluation suite meets Recall@5, MRR, category precision, and negative rejection gates', () => {
  const { hybrid, lexicalOnly } = runOfflineSearchEval();
  assert.ok(hybrid.recallAt5 >= 0.9, `Expected Recall@5 >= 0.9, got ${hybrid.recallAt5}`);
  assert.ok(hybrid.mrrAt5 >= 0.9, `Expected MRR@5 >= 0.9, got ${hybrid.mrrAt5}`);
  assert.equal(hybrid.categoryPrecision, 1);
  assert.equal(hybrid.negativeRejectionRate, 1);
  assert.ok(
    hybrid.recallAt5 >= lexicalOnly.recallAt5,
    'Hybrid RRF should match or outperform lexical-only recall',
  );
});

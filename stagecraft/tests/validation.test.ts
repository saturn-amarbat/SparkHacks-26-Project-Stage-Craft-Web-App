import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidIsoDate,
  isValidUuid,
  rentalOverlapFilters,
  resolveCartProductIds,
  safeRedirect,
} from '../lib/validation';
import {
  GEMINI_EMBEDDING_DIMENSIONS,
  createProductEmbeddingText,
  generateEmbedding,
  generateEmbeddingsBatch,
  normalizeL2Vector,
} from '../lib/ai/embeddings';
import {
  calculateCartTotals,
  calculateLineItemTotal,
  calculateRentalDays,
  formatRentalDate,
} from '../lib/pricing';
import { ProductSchema, isSafeImageSrc } from '../lib/types';

test('redirects retain local destinations and reject executable or external URLs', () => {
  assert.equal(safeRedirect('/cart?review=1'), '/cart?review=1');
  for (const value of [
    null,
    'javascript:alert(1)',
    'https://evil.test',
    '//evil.test',
    '/\\evil.test',
    '/\tevil.test',
  ]) {
    assert.equal(safeRedirect(value), '/marketplace');
  }
});

test('UUID and ISO date validators reject malformed inputs and impossible calendar dates', () => {
  assert.equal(isValidUuid('11111111-1111-4111-8111-111111111111'), true);
  assert.equal(isValidUuid('not-a-uuid'), false);
  assert.equal(isValidIsoDate('2027-01-10'), true);
  assert.equal(isValidIsoDate('2027-02-29'), false);
  assert.equal(isValidIsoDate('2027-13-01'), false);
});

test('rental overlap uses inclusive upper and lower bounds', () => {
  assert.deepEqual(rentalOverlapFilters('2027-01-10', '2027-01-12'), {
    startOnOrBefore: '2027-01-12',
    endOnOrAfter: '2027-01-10',
  });
  assert.doesNotThrow(() => rentalOverlapFilters('2027-01-10', '2027-01-10'));
});

test('invalid or reversed dates are rejected before querying', () => {
  for (const [start, end] of [
    ['2027-02-30', '2027-03-02'],
    ['bad', '2027-01-01'],
    ['2027-01-03', '2027-01-01'],
  ]) {
    assert.throws(() => rentalOverlapFilters(start, end));
  }
});

test('cart tool never substitutes the entire search result for invalid selection', () => {
  assert.deepEqual(resolveCartProductIds(['b', 'b', 'other'], ['a', 'b']), [
    'b',
  ]);
  assert.deepEqual(resolveCartProductIds(['other'], ['a', 'b']), []);
  assert.deepEqual(resolveCartProductIds(null, ['a']), []);
});

test('product embedding input preserves searchable fields and handles empty tags', () => {
  assert.equal(
    createProductEmbeddingText({
      name: 'Crown',
      category: 'Prop',
      description: 'Gold',
      tags: ['royal', 'metal'],
    }),
    'Crown | Prop | Gold | royal, metal',
  );
  assert.equal(
    createProductEmbeddingText({
      name: 'Crown',
      category: 'Prop',
      description: 'Gold',
      tags: [],
    }),
    'Crown | Prop | Gold | ',
  );
});

test('embedding batch handles empty input and rejects oversized requests without credentials', async () => {
  assert.deepEqual(await generateEmbeddingsBatch([]), []);
  await assert.rejects(
    generateEmbeddingsBatch(Array(101).fill('x')),
    /100/,
  );
});

test('normalizeL2Vector enforces 1536 dimensions and produces unit-norm vectors', async () => {
  assert.throws(() => normalizeL2Vector([1, 2, 3]), /1536/);
  assert.throws(
    () => normalizeL2Vector(new Array(GEMINI_EMBEDDING_DIMENSIONS).fill(0)),
    /zero-magnitude/,
  );

  const raw = Array.from({ length: GEMINI_EMBEDDING_DIMENSIONS }, (_, i) =>
    i === 0 ? 3 : i === 1 ? 4 : 0,
  );
  const normalized = normalizeL2Vector(raw);
  assert.equal(normalized.length, GEMINI_EMBEDDING_DIMENSIONS);
  const norm = Math.sqrt(normalized.reduce((acc, v) => acc + v * v, 0));
  assert.ok(Math.abs(norm - 1) < 1e-9);
  assert.ok(Math.abs(normalized[0] - 0.6) < 1e-9);
  assert.ok(Math.abs(normalized[1] - 0.8) < 1e-9);

  let capturedUrl = '';
  let capturedBody: Record<string, unknown> = {};
  const mockFetch: typeof fetch = async (input, init) => {
    capturedUrl = String(input);
    capturedBody = JSON.parse(String(init?.body ?? '{}'));
    return Response.json({ embedding: { values: raw } });
  };

  const vec = await generateEmbedding('1920s Black Tuxedo', {
    apiKey: 'test-gemini-key',
    taskType: 'RETRIEVAL_QUERY',
    fetchFn: mockFetch,
  });
  assert.ok(capturedUrl.includes('gemini-embedding-001:embedContent'));
  assert.equal(capturedBody.taskType, 'RETRIEVAL_QUERY');
  assert.equal(capturedBody.outputDimensionality, 1536);
  assert.equal(vec.length, 1536);
  const vecNorm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0));
  assert.ok(Math.abs(vecNorm - 1) < 1e-9);
});

test('isSafeImageSrc and ProductSchema accept local placeholder paths and http(s) URLs only', () => {
  assert.equal(isSafeImageSrc('/product-placeholder.svg'), true);
  assert.equal(isSafeImageSrc('https://images.unsplash.com/photo-1'), true);
  assert.equal(isSafeImageSrc('//evil.test/img.png'), false);
  assert.equal(isSafeImageSrc('javascript:alert(1)'), false);
  assert.equal(isSafeImageSrc('relative/path.png'), false);

  const validProduct = {
    id: '11111111-1111-4111-8111-111111111111',
    name: '1920s Tuxedo',
    description: 'Formal menswear',
    category: 'Costume',
    tags: ['1920s'],
    rental_price_per_day: 45,
    image_url: '/product-placeholder.svg',
    owner_id: '22222222-2222-4222-8222-222222222222',
    created_at: '2026-11-29T00:00:00.000Z',
    updated_at: '2026-11-29T00:00:00.000Z',
  };
  assert.equal(ProductSchema.safeParse(validProduct).success, true);
  assert.equal(
    ProductSchema.safeParse({
      ...validProduct,
      image_url: 'javascript:alert(1)',
    }).success,
    false,
  );
});

test('UTC rental date formatting and inclusive pricing prevent timezone shift and float drift', () => {
  assert.equal(formatRentalDate('2026-05-01'), '5/1/2026');
  assert.equal(calculateRentalDays('2026-05-01', '2026-05-01'), 1);
  assert.equal(calculateRentalDays('2026-05-01', '2026-05-03'), 3);
  assert.equal(calculateRentalDays(undefined, undefined), 1);

  assert.equal(
    calculateLineItemTotal(45.1, 1, '2026-05-01', '2026-05-03'),
    135.3,
  );
  assert.deepEqual(
    calculateCartTotals([
      {
        quantity: 2,
        rental_start_date: '2026-05-01',
        rental_end_date: '2026-05-02',
        products: { rental_price_per_day: 25 },
      },
    ]),
    {
      subtotal: 100,
      estimatedTax: 8,
      estimatedTotal: 108,
    },
  );
});

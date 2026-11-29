import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeRedirect, rentalOverlapFilters, resolveCartProductIds } from '../lib/validation';
import { createProductEmbeddingText, generateEmbeddingsBatch } from '../lib/ai/embeddings';

test('redirects retain local destinations and reject executable or external URLs', () => {
  assert.equal(safeRedirect('/cart?review=1'), '/cart?review=1');
  for (const value of [null, 'javascript:alert(1)', 'https://evil.test', '//evil.test', '/\\evil.test', '/	evil.test']) assert.equal(safeRedirect(value), '/marketplace');
});
test('rental overlap uses inclusive upper and lower bounds', () => {
  assert.deepEqual(rentalOverlapFilters('2027-01-10','2027-01-12'), {startOnOrBefore:'2027-01-12',endOnOrAfter:'2027-01-10'});
  assert.doesNotThrow(()=>rentalOverlapFilters('2027-01-10','2027-01-10'));
});
test('invalid or reversed dates are rejected before querying', () => {
  for (const [start,end] of [['2027-02-30','2027-03-02'],['bad','2027-01-01'],['2027-01-03','2027-01-01']]) assert.throws(()=>rentalOverlapFilters(start,end));
});
test('cart tool never substitutes the entire search result for invalid selection', () => {
  assert.deepEqual(resolveCartProductIds(['b','b','other'],['a','b']),['b']);
  assert.deepEqual(resolveCartProductIds(['other'],['a','b']),[]);
  assert.deepEqual(resolveCartProductIds(null,['a']),[]);
});
test('product embedding input preserves searchable fields and handles empty tags', () => {
  assert.equal(createProductEmbeddingText({name:'Crown',category:'Prop',description:'Gold',tags:['royal','metal']}),'Crown | Prop | Gold | royal, metal');
  assert.equal(createProductEmbeddingText({name:'Crown',category:'Prop',description:'Gold',tags:[]}),'Crown | Prop | Gold | ');
});
test('embedding batch handles empty input and rejects oversized requests without credentials', async () => {
  assert.deepEqual(await generateEmbeddingsBatch([]), []);
  await assert.rejects(generateEmbeddingsBatch(Array(101).fill('x')), /100/);
});

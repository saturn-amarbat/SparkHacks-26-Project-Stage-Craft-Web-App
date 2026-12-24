import { EmbeddingHttpError, generateEmbedding, generateEmbeddingsBatch } from '../lib/ai/embeddings';
import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultChatRateLimiter, extractClientIp } from '../lib/ai/rate-limit';
import { fixtureCreateRental, resetDemoFixtureState } from '../lib/demo/fixtures';
import { FIXTURE_CATALOG } from '../lib/search/eval';

test('prefer ingress IP and enforce distributed window', async t => {
  const headers = { 'x-real-ip': '192.0.2.1', 'x-forwarded-for': '192.0.2.2' };
  assert.equal(extractClientIp(new Request('https://example.org', { headers })), '192.0.2.1');
  assert.equal(extractClientIp(new Request('https://example.org', {
    headers: { ...headers, 'x-vercel-forwarded-for': '192.0.2.3' },
  })), '192.0.2.3');
  const env = process.env;
  t.after(() => { process.env = env; });
  process.env = { ...env, UPSTASH_REDIS_REST_URL: 'https://example.org', UPSTASH_REDIS_REST_TOKEN: 'test' };
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    assert.equal(JSON.parse(String(init.body))[0], 'EVAL');
    return Response.json({ result: [15, 1200] });
  });
  const result = await defaultChatRateLimiter.consume('test');
  assert.equal(result.allowed, false);
  assert.equal(result.retryAfterSeconds, 2);
});

test('demo rental persists locally and rejects overlapping dates', () => {
  resetDemoFixtureState();
  const id = FIXTURE_CATALOG[0].id;
  assert.ok(fixtureCreateRental(id, '2030-01-01', '2030-01-02').success);
  assert.ok(fixtureCreateRental(id, '2030-01-02', '2030-01-03').conflict);
  resetDemoFixtureState();
});

test('embedding requests distinguish credentials from temporary provider failures', async () => {
  for (const status of [401, 403, 429, 503]) {
    const options = { apiKey: 'fixture', fetchFn: async () => new Response(null, { status }) };
    const verify = (error: unknown) => error instanceof EmbeddingHttpError &&
      error.kind === (status === 401 || status === 403 ? 'authentication' : 'transient');
    await assert.rejects(generateEmbedding('hat', options), verify);
    await assert.rejects(generateEmbeddingsBatch(['hat'], options), verify);
  }
});

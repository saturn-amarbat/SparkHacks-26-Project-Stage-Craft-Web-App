import assert from 'node:assert/strict';
import test from 'node:test';
import { NextRequest } from 'next/server';
import { proxy } from '../proxy';

test('protected routes fail closed without Supabase outside fixture mode', async () => {
  const env = process.env;
  try {
    process.env = { ...env, STAGECRAFT_DEMO_FIXTURES: 'false' };
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    for (const path of ['/profile', '/cart', '/checkout', '/profile/settings']) {
      assert.equal((await proxy(new NextRequest('https://example.org' + path))).status, 503);
    }
    assert.equal((await proxy(new NextRequest('https://example.org/marketplace'))).status, 200);
  } finally {
    process.env = env;
  }
});

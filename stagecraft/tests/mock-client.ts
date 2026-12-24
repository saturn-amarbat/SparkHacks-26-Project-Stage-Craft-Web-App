import { createClient } from '@supabase/supabase-js';
import type { Database } from '../lib/supabase/database.types';

// Keep real client signatures at call sites and replace only the methods used in a test.
export function mockClient(overrides: { from?: CallableFunction; rpc?: CallableFunction; auth?: object }) {
  const client = createClient<Database>('https://test.invalid', 'fixture', {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: async () => { throw new Error('Unexpected database request in test'); } },
  });
  return Object.assign(client, overrides);
}

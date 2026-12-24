import type { Database } from './database.types';
import { supabaseConfig } from './config';
import { createBrowserClient } from '@supabase/ssr';

export function createClient() {
  const { url, key } = supabaseConfig();
  return createBrowserClient<Database>(url, key);
}

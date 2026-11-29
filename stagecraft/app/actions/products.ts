'use server';

import { createClient } from '@/lib/supabase/server';
import {
  fixtureGetCatalogCount,
  fixtureGetProductById,
  fixtureQueryProducts,
  isDemoFixturesEnabled,
} from '@/lib/demo/fixtures';
import { queryCatalogProducts } from '@/lib/products-service';
import type {
  MarketplaceEraKey,
  MarketplaceSort,
} from '@/lib/search/marketplace-params';

export async function getProducts(filters?: {
  category?: 'Costume' | 'Prop' | 'Equipment';
  era?: MarketplaceEraKey;
  sort?: MarketplaceSort;
  limit?: number;
  searchQuery?: string;
}) {
  if (isDemoFixturesEnabled()) {
    return fixtureQueryProducts(filters);
  }
  const supabase = await createClient();
  return queryCatalogProducts(supabase, filters);
}

export async function getCatalogTotalCount(): Promise<number> {
  if (isDemoFixturesEnabled()) {
    return fixtureGetCatalogCount();
  }
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return 0;
  }
  try {
    const supabase = await createClient();
    const { count, error } = await supabase
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('available', true);
    if (error || typeof count !== 'number') {
      return 0;
    }
    return count;
  } catch {
    return 0;
  }
}

export async function getProductById(id: string) {
  if (isDemoFixturesEnabled()) {
    return fixtureGetProductById(id);
  }

  try {
    const supabase = await createClient();

    const { data, error } = await supabase
      .from('products')
      .select('*, profiles(full_name, avatar_url)')
      .eq('id', id)
      .single();

    if (error) {
      console.error('Error fetching product:', error);
      return { data: null, error: error.message };
    }

    return { data, error: null };
  } catch (error) {
    console.error('Unexpected error fetching product:', error);
    return { data: null, error: 'Failed to fetch product' };
  }
}

export async function getFeaturedProducts(limit: number = 6) {
  if (isDemoFixturesEnabled()) {
    return fixtureQueryProducts({ limit });
  }

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return { data: [], error: null };
  }

  try {
    const supabase = await createClient();

    const { data, error } = await supabase
      .from('products')
      .select('*, profiles(full_name, avatar_url)')
      .eq('available', true)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('Error fetching featured products:', error);
      return { data: null, error: error.message };
    }

    return { data, error: null };
  } catch (error) {
    console.error('Unexpected error fetching featured products:', error);
    return { data: null, error: 'Failed to fetch featured products' };
  }
}

export async function getProductsByCategory(
  category: 'Costume' | 'Prop' | 'Equipment',
  limit: number = 12
) {
  return getProducts({ category, limit });
}

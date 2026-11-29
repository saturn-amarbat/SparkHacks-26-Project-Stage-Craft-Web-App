'use server';

import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import {
  DEMO_SESSION_COOKIE,
  fixtureGetUserProfile,
  fixtureGetUserRentals,
  isDemoFixturesEnabled,
} from '@/lib/demo/fixtures';

export async function getUserProfile() {
  if (isDemoFixturesEnabled()) {
    const cookieStore = await cookies();
    if (cookieStore.get(DEMO_SESSION_COOKIE)?.value !== '1') {
      return { data: null, error: 'Not authenticated' };
    }
    return fixtureGetUserProfile();
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { data: null, error: 'Not authenticated' };

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (data) {
    return { data, error: null };
  }

  // Fallback safely using Auth user metadata so authenticated users never enter a /profile -> /login redirect loop
  return {
    data: {
      id: user.id,
      email: user.email || '',
      full_name: (user.user_metadata?.full_name as string | undefined) || null,
      avatar_url:
        (user.user_metadata?.avatar_url as string | undefined) || null,
      bio: null,
      role: 'buyer',
      created_at: user.created_at,
    },
    error: error?.message ?? null,
  };
}

export async function getUserRentals() {
  if (isDemoFixturesEnabled()) {
    const cookieStore = await cookies();
    if (cookieStore.get(DEMO_SESSION_COOKIE)?.value !== '1') {
      return { data: null, error: 'Not authenticated' };
    }
    return fixtureGetUserRentals();
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { data: null, error: 'Not authenticated' };

  const { data, error } = await supabase
    .from('rentals')
    .select(`
      *,
      products (
        name,
        image_url,
        category
      )
    `)
    .or(`renter_id.eq.${user.id},owner_id.eq.${user.id}`)
    .order('created_at', { ascending: false });

  return { data, error: error?.message };
}

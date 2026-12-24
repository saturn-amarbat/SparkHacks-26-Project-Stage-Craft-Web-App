'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import {
  DEMO_SESSION_COOKIE,
  fixtureCreateGig,
  fixtureGetGigs,
  isDemoFixturesEnabled,
} from '@/lib/demo/fixtures';
import {
  createGigForUser,
  validateCreateGigFormData,
} from '@/lib/gigs-service';

export async function getGigs() {
  if (isDemoFixturesEnabled()) {
    return fixtureGetGigs();
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('gig_listings')
      .select(`
        *,
        profiles:public_profiles (
          full_name,
          avatar_url
        )
      `)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching gigs:', error);
      return { data: null, error: 'Failed to fetch gigs' };
    }

    return { data, error: null };
  } catch (error) {
    console.error('Unexpected error fetching gigs:', error);
    return { data: null, error: 'Failed to fetch gigs' };
  }
}

export async function createGig(formData: FormData) {
  if (isDemoFixturesEnabled()) {
    const cookieStore = await cookies();
    if (cookieStore.get(DEMO_SESSION_COOKIE)?.value !== '1') {
      return { success: false, error: 'Please sign in to post a gig' };
    }
    const validated = validateCreateGigFormData(formData);
    if (!validated.ok) {
      return { success: false, error: validated.error };
    }
    const result = fixtureCreateGig(validated.data);
    if (result.success) {
      revalidatePath('/gigs');
    }
    return result;
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const authUser = user?.id
    ? {
        id: user.id,
        email: user.email || null,
        full_name: (user.user_metadata?.full_name as string | undefined) || null,
        avatar_url:
          (user.user_metadata?.avatar_url as string | undefined) || null,
      }
    : null;

  const result = await createGigForUser(supabase, authUser, formData);
  if (result.success) {
    revalidatePath('/gigs');
  }
  return result;
}

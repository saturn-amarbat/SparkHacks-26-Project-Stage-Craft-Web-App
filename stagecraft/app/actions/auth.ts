'use server';

import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import {
  DEMO_SESSION_COOKIE,
  isDemoFixturesEnabled,
} from '@/lib/demo/fixtures';

export async function signInAsDemoUser(): Promise<{
  success: boolean;
  mode?: 'fixtures' | 'supabase';
  error?: string;
}> {
  if (isDemoFixturesEnabled()) {
    const cookieStore = await cookies();
    cookieStore.set(DEMO_SESSION_COOKIE, '1', {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 4,
    });
    return { success: true, mode: 'fixtures' };
  }

  const demoEmail = process.env.DEMO_USER_EMAIL?.trim();
  const demoPassword = process.env.DEMO_USER_PASSWORD;

  if (!demoEmail || !demoPassword) {
    return {
      success: false,
      error: 'Demo account is not configured in this environment.',
    };
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: demoEmail,
      password: demoPassword,
    });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, mode: 'supabase' };
  } catch (error) {
    console.error('Demo sign-in error:', error);
    return { success: false, error: 'Failed to sign in to demo account.' };
  }
}

export async function signOutCurrentUser(): Promise<{ success: boolean }> {
  if (isDemoFixturesEnabled()) {
    const cookieStore = await cookies();
    cookieStore.delete(DEMO_SESSION_COOKIE);
    return { success: true };
  }

  try {
    const supabase = await createClient();
    await supabase.auth.signOut();
  } catch (error) {
    console.error('Sign out error:', error);
  }
  return { success: true };
}

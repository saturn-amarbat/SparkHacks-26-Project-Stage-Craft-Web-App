'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import {
  DEMO_PROFILE,
  DEMO_SESSION_COOKIE,
  isDemoFixturesEnabled,
} from '@/lib/demo/fixtures';

export interface HeaderAuthStatus {
  authenticated: boolean;
  initials: string;
  label: string;
}

function buildInitials(nameOrEmail?: string | null): string {
  const clean = (nameOrEmail || '').trim();
  if (!clean) return 'SC';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  const base = clean.includes('@') ? clean.split('@')[0] : clean;
  return base.slice(0, 2).toUpperCase() || 'SC';
}

export async function getHeaderAuthStatus(): Promise<HeaderAuthStatus> {
  if (isDemoFixturesEnabled()) {
    const cookieStore = await cookies();
    if (cookieStore.get(DEMO_SESSION_COOKIE)?.value === '1') {
      return {
        authenticated: true,
        initials: buildInitials(DEMO_PROFILE.full_name || DEMO_PROFILE.email),
        label: DEMO_PROFILE.full_name || 'Demo Producer',
      };
    }
    return { authenticated: false, initials: '', label: '' };
  }

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return { authenticated: false, initials: '', label: '' };
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user?.id) {
      return { authenticated: false, initials: '', label: '' };
    }

    const fullName =
      (user.user_metadata?.full_name as string | undefined) || null;
    const label = fullName || user.email?.split('@')[0] || 'Account';

    return {
      authenticated: true,
      initials: buildInitials(fullName || user.email),
      label,
    };
  } catch {
    return { authenticated: false, initials: '', label: '' };
  }
}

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
    revalidatePath('/', 'layout');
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
      return { success: false, error: 'Failed to sign in to demo account.' };
    }

    revalidatePath('/', 'layout');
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
    revalidatePath('/', 'layout');
    return { success: true };
  }

  try {
    const supabase = await createClient();
    await supabase.auth.signOut();
  } catch (error) {
    console.error('Sign out error:', error);
  }
  revalidatePath('/', 'layout');
  return { success: true };
}

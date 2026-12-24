import 'server-only';
import type { AppSupabaseClient } from './ai/tools';
import type { AuthenticatedCartUser } from './cart-service';

export async function ensureUserProfile(
  supabase: Pick<AppSupabaseClient, 'from'>,
  user: AuthenticatedCartUser,
): Promise<string | null> {
  const lookup = () => supabase.from('profiles').select('id').eq('id', user.id).maybeSingle();
  const { data, error } = await lookup();
  if (error) return 'Unable to load profile';
  if (data) return null;
  if (!user.email) return 'User profile is missing an email address';
  const { error: failed } = await supabase.from('profiles').insert({
    id: user.id, email: user.email, full_name: user.full_name || null,
    avatar_url: user.avatar_url || null,
  });
  if (!failed) return null;
  // A concurrent sign-in may have created this user's row.
  if (failed.code === '23505' && (await lookup()).data) return null;
  return 'Unable to create profile';
}

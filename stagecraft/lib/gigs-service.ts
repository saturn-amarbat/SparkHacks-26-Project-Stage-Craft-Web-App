import { z } from 'zod';
import type { AppSupabaseClient } from '@/lib/ai/tools';
import { isValidIsoDate, isValidUuid } from '@/lib/validation';

const CreateGigInputSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters').max(150),
  description: z
    .string()
    .trim()
    .min(5, 'Description must be at least 5 characters')
    .max(2000),
  production_type: z
    .string()
    .trim()
    .min(2, 'Production type is required')
    .max(80),
  location: z.string().trim().min(2, 'Location is required').max(120),
  role_name: z.string().trim().max(120).optional(),
  audition_date: z.string().trim().optional(),
  performance_dates: z.string().trim().max(120).optional(),
});

export interface ParsedGigPayload {
  title: string;
  description: string;
  production_type: string;
  location: string;
  role_name?: string;
  audition_date: string | null;
  performance_dates: string | null;
}

export function validateCreateGigFormData(
  formData: FormData,
): { ok: true; data: ParsedGigPayload } | { ok: false; error: string } {
  const raw = {
    title: String(formData.get('title') ?? ''),
    description: String(formData.get('description') ?? ''),
    production_type: String(formData.get('production_type') ?? ''),
    location: String(formData.get('location') ?? ''),
    role_name: String(formData.get('role_name') ?? '').trim() || undefined,
    audition_date:
      String(formData.get('audition_date') ?? '').trim() || undefined,
    performance_dates:
      String(formData.get('performance_dates') ?? '').trim() || undefined,
  };

  const parsed = CreateGigInputSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message || 'Invalid gig details',
    };
  }

  let auditionDate: string | null = null;
  if (parsed.data.audition_date) {
    if (!isValidIsoDate(parsed.data.audition_date)) {
      return {
        ok: false,
        error: 'Audition date must be a valid YYYY-MM-DD calendar date',
      };
    }
    auditionDate = parsed.data.audition_date;
  }

  return {
    ok: true,
    data: {
      title: parsed.data.title,
      description: parsed.data.description,
      production_type: parsed.data.production_type,
      location: parsed.data.location,
      role_name: parsed.data.role_name,
      audition_date: auditionDate,
      performance_dates: parsed.data.performance_dates || null,
    },
  };
}

export async function createGigForUser(
  supabase: Pick<AppSupabaseClient, 'from'>,
  user: {
    id: string;
    email?: string | null;
    full_name?: string | null;
    avatar_url?: string | null;
  } | null,
  formData: FormData,
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!user?.id || !isValidUuid(user.id)) {
      return { success: false, error: 'Please sign in to post a gig' };
    }

    const validated = validateCreateGigFormData(formData);
    if (!validated.ok) {
      return { success: false, error: validated.error };
    }

    const { data: existingProfile, error: profileError } = await supabase
      .from('profiles')
      .select('id')
      .eq('id', user.id)
      .maybeSingle();

    if (profileError) {
      return { success: false, error: profileError.message };
    }

    if (!existingProfile) {
      if (!user.email) {
        return {
          success: false,
          error: 'User profile is missing an email address',
        };
      }
      const { error: insertProfileError } = await supabase
        .from('profiles')
        .insert({
          id: user.id,
          email: user.email,
          full_name: user.full_name || null,
          avatar_url: user.avatar_url || null,
        });

      if (insertProfileError) {
        return { success: false, error: insertProfileError.message };
      }
    }

    const { error } = await supabase.from('gig_listings').insert({
      title: validated.data.title,
      description: validated.data.description,
      production_type: validated.data.production_type,
      location: validated.data.location,
      role_name: validated.data.role_name || null,
      audition_date: validated.data.audition_date,
      performance_dates: validated.data.performance_dates,
      posted_by: user.id,
    });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (error) {
    console.error('Error creating gig:', error);
    return { success: false, error: 'Failed to create gig' };
  }
}

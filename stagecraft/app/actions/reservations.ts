'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import {
  DEMO_SESSION_COOKIE,
  fixtureGetReservationById,
  fixtureSubmitReservation,
  isDemoFixturesEnabled,
} from '@/lib/demo/fixtures';
import {
  getReservationByIdForUser,
  submitReservationRequestForUser,
} from '@/lib/reservation-service';

async function hasDemoFixtureSession(): Promise<boolean> {
  if (!isDemoFixturesEnabled()) return false;
  const cookieStore = await cookies();
  return cookieStore.get(DEMO_SESSION_COOKIE)?.value === '1';
}

export async function submitReservationRequest(defaultDates?: {
  start: string;
  end: string;
}) {
  if (isDemoFixturesEnabled()) {
    if (!(await hasDemoFixtureSession())) {
      return {
        success: false,
        needsAuth: true,
        error: 'Please sign in to submit a reservation request.',
      };
    }
    const result = fixtureSubmitReservation(defaultDates);
    if (result.success) {
      revalidatePath('/cart');
      revalidatePath('/profile');
    }
    return result;
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const result = await submitReservationRequestForUser(
    supabase,
    user?.id,
    defaultDates,
  );

  if (result.success) {
    revalidatePath('/cart');
    revalidatePath('/profile');
  }

  return result;
}

export async function getReservationById(orderId?: string | null) {
  if (isDemoFixturesEnabled()) {
    if (!(await hasDemoFixtureSession())) {
      return {
        data: null,
        needsAuth: true,
        error: 'Please sign in to view your reservation.',
      };
    }
    return fixtureGetReservationById(orderId);
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return getReservationByIdForUser(supabase, user?.id, orderId);
}

'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import {
  getReservationByIdForUser,
  submitReservationRequestForUser,
} from '@/lib/reservation-service';

export async function submitReservationRequest(defaultDates?: {
  start: string;
  end: string;
}) {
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
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return getReservationByIdForUser(supabase, user?.id, orderId);
}

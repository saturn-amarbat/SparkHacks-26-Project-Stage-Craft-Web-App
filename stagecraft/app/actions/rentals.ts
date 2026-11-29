"use server";

import { createClient } from "@/lib/supabase/server";
import {
  checkAvailabilityForProduct,
  createRentalForUser,
  getUserRentalsForUser,
} from "@/lib/rentals-service";

export async function checkAvailability(
  productId: string,
  startDate: string,
  endDate: string,
) {
  const supabase = await createClient();
  return checkAvailabilityForProduct(supabase, productId, startDate, endDate);
}

export async function getUserRentals() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return getUserRentalsForUser(supabase, user?.id);
}

export async function createRental(
  productId: string,
  startDate: string,
  endDate: string,
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return createRentalForUser(supabase, user?.id, productId, startDate, endDate);
}

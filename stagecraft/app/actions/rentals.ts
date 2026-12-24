"use server";

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import {
  DEMO_SESSION_COOKIE,
  fixtureCheckAvailability,
  fixtureCreateRental,
  fixtureGetUserRentals,
  isDemoFixturesEnabled,
} from "@/lib/demo/fixtures";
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
  if (isDemoFixturesEnabled()) {
    return fixtureCheckAvailability(productId, startDate, endDate);
  }
  const supabase = await createClient();
  return checkAvailabilityForProduct(supabase, productId, startDate, endDate);
}

export async function getUserRentals() {
  if (isDemoFixturesEnabled()) {
    const cookieStore = await cookies();
    if (cookieStore.get(DEMO_SESSION_COOKIE)?.value !== "1") {
      return { data: null, error: "Not authenticated" };
    }
    return fixtureGetUserRentals();
  }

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
  if (isDemoFixturesEnabled()) {
    if ((await cookies()).get(DEMO_SESSION_COOKIE)?.value !== "1") {
      return { success: false, error: "Not authenticated" };
    }
    return fixtureCreateRental(productId, startDate, endDate);
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return createRentalForUser(supabase, user?.id, productId, startDate, endDate);
}

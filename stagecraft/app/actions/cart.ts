"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  addToCartForUser,
  clearCartForUser,
  getCartItemsForUser,
  removeFromCartForUser,
  updateCartItemQuantityForUser,
  type AuthenticatedCartUser,
} from "@/lib/cart-service";

async function getAuthenticatedUserContext() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const authUser: AuthenticatedCartUser | null = user?.id
    ? {
        id: user.id,
        email: user.email || null,
        full_name: (user.user_metadata?.full_name as string | undefined) || null,
        avatar_url:
          (user.user_metadata?.avatar_url as string | undefined) || null,
      }
    : null;

  return { supabase, authUser };
}

export async function addToCart(
  productId: string,
  dates?: { start: string; end: string },
) {
  const { supabase, authUser } = await getAuthenticatedUserContext();
  const result = await addToCartForUser(supabase, authUser, productId, dates);
  if (result.success) {
    revalidatePath("/cart");
  }
  return result;
}

export async function getCartItems() {
  const { supabase, authUser } = await getAuthenticatedUserContext();
  return getCartItemsForUser(supabase, authUser);
}

export async function removeFromCart(cartItemId: string) {
  const { supabase, authUser } = await getAuthenticatedUserContext();
  const result = await removeFromCartForUser(supabase, authUser, cartItemId);
  if (result.success) {
    revalidatePath("/cart");
  }
  return result;
}

export async function updateCartItemQuantity(
  cartItemId: string,
  quantity: number,
) {
  const { supabase, authUser } = await getAuthenticatedUserContext();
  const result = await updateCartItemQuantityForUser(
    supabase,
    authUser,
    cartItemId,
    quantity,
  );
  if (result.success) {
    revalidatePath("/cart");
  }
  return result;
}

export async function clearCart() {
  const { supabase, authUser } = await getAuthenticatedUserContext();
  const result = await clearCartForUser(supabase, authUser);
  if (result.success) {
    revalidatePath("/cart");
  }
  return result;
}

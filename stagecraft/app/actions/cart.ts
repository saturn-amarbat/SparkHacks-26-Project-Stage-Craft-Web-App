"use server";

import { cookies } from "next/headers";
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
import {
  DEMO_SESSION_COOKIE,
  fixtureAddToCart,
  fixtureClearCart,
  fixtureGetCartItems,
  fixtureRemoveFromCart,
  fixtureUpdateCartQuantity,
  isDemoFixturesEnabled,
} from "@/lib/demo/fixtures";

async function hasDemoFixtureSession(): Promise<boolean> {
  if (!isDemoFixturesEnabled()) return false;
  const cookieStore = await cookies();
  return cookieStore.get(DEMO_SESSION_COOKIE)?.value === "1";
}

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
  if (isDemoFixturesEnabled()) {
    if (!(await hasDemoFixtureSession())) {
      return {
        success: false,
        error: "Please sign in to continue",
        needsAuth: true,
      };
    }
    const result = fixtureAddToCart(productId, dates);
    if (result.success) revalidatePath("/cart");
    return result;
  }

  const { supabase, authUser } = await getAuthenticatedUserContext();
  const result = await addToCartForUser(supabase, authUser, productId, dates);
  if (result.success) {
    revalidatePath("/cart");
  }
  return result;
}

export async function getCartItems() {
  if (isDemoFixturesEnabled()) {
    if (!(await hasDemoFixtureSession())) {
      return {
        data: [],
        error: "Please sign in to view your cart",
        needsAuth: true,
      };
    }
    return fixtureGetCartItems();
  }

  const { supabase, authUser } = await getAuthenticatedUserContext();
  return getCartItemsForUser(supabase, authUser);
}

export async function removeFromCart(cartItemId: string) {
  if (isDemoFixturesEnabled()) {
    if (!(await hasDemoFixtureSession())) {
      return { success: false, error: "Please sign in to continue", needsAuth: true };
    }
    const result = fixtureRemoveFromCart(cartItemId);
    if (result.success) revalidatePath("/cart");
    return result;
  }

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
  if (isDemoFixturesEnabled()) {
    if (!(await hasDemoFixtureSession())) {
      return { success: false, error: "Please sign in to continue", needsAuth: true };
    }
    const result = fixtureUpdateCartQuantity(cartItemId, quantity);
    if (result.success) revalidatePath("/cart");
    return result;
  }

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
  if (isDemoFixturesEnabled()) {
    if (!(await hasDemoFixtureSession())) {
      return { success: false, error: "Please sign in to continue", needsAuth: true };
    }
    const result = fixtureClearCart();
    if (result.success) revalidatePath("/cart");
    return result;
  }

  const { supabase, authUser } = await getAuthenticatedUserContext();
  const result = await clearCartForUser(supabase, authUser);
  if (result.success) {
    revalidatePath("/cart");
  }
  return result;
}

import 'server-only';
import { ensureUserProfile } from '@/lib/ensure-user-profile';
import type { AppSupabaseClient } from '@/lib/ai/tools';
import { isValidUuid, rentalOverlapFilters } from '@/lib/validation';

export const MAX_CART_ITEM_QUANTITY = 50;

export interface AuthenticatedCartUser {
  id: string;
  email?: string | null;
  full_name?: string | null;
  avatar_url?: string | null;
}

export interface CartActionResult {
  success: boolean;
  error?: string;
  needsAuth?: boolean;
}

export async function addToCartForUser(
  supabase: Pick<AppSupabaseClient, 'from'>,
  user: AuthenticatedCartUser | null,
  productId: string,
  dates?: { start: string; end: string },
): Promise<CartActionResult> {
  try {
    if (!user?.id || !isValidUuid(user.id)) {
      return {
        success: false,
        error: 'Please sign in to continue',
        needsAuth: true,
      };
    }

    if (!isValidUuid(productId)) {
      return { success: false, error: 'Invalid product ID' };
    }

    if (dates) {
      try {
        rentalOverlapFilters(dates.start, dates.end);
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Invalid rental date range',
        };
      }
    }

    const { data: product, error: productError } = await supabase
      .from('products')
      .select('id, available')
      .eq('id', productId)
      .maybeSingle();

    if (productError) {
      return { success: false, error: 'Unable to access cart' };
    }

    if (!product) {
      return { success: false, error: 'Product not found' };
    }

    if (product.available === false) {
      return { success: false, error: 'This item is currently unavailable' };
    }

    const profileError = await ensureUserProfile(supabase, user);
    if (profileError) return { success: false, error: profileError };

    const { data: existingRows, error: lookupError } = await supabase
      .from('cart_items')
      .select('id, quantity')
      .eq('user_id', user.id)
      .eq('product_id', productId)
      .order('created_at', { ascending: true })
      .limit(1);

    if (lookupError) {
      return { success: false, error: 'Unable to access cart' };
    }

    const existing = existingRows?.[0];

    if (existing) {
      if ((existing.quantity ?? 1) >= MAX_CART_ITEM_QUANTITY) {
        return {
          success: false,
          error: `Maximum quantity of ${MAX_CART_ITEM_QUANTITY} reached for this item`,
        };
      }

      const { error } = await supabase
        .from('cart_items')
        .update({
          quantity: (existing.quantity ?? 1) + 1,
          ...(dates && {
            rental_start_date: dates.start,
            rental_end_date: dates.end,
          }),
        })
        .eq('id', existing.id)
        .eq('user_id', user.id);

      if (error) {
        return { success: false, error: 'Unable to access cart' };
      }
    } else {
      const { error } = await supabase.from('cart_items').insert({
        user_id: user.id,
        product_id: productId,
        quantity: 1,
        ...(dates && {
          rental_start_date: dates.start,
          rental_end_date: dates.end,
        }),
      });

      if (error) {
        return { success: false, error: 'Unable to access cart' };
      }
    }

    return { success: true };
  } catch (error) {
    console.error('Error adding to cart:', error);
    return { success: false, error: 'Failed to add to cart' };
  }
}

export async function getCartItemsForUser(
  supabase: Pick<AppSupabaseClient, 'from'>,
  user: AuthenticatedCartUser | null,
) {
  try {
    if (!user?.id || !isValidUuid(user.id)) {
      return {
        data: [],
        error: 'Please sign in to view your cart',
        needsAuth: true,
      };
    }

    const { data, error } = await supabase
      .from('cart_items')
      .select(
        `
        *,
        products (
          id,
          name,
          description,
          category,
          rental_price_per_day,
          purchase_price,
          image_url,
          available
        )
      `,
      )
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching cart items:', error);
      return { data: null, error: 'Unable to access cart' };
    }

    return {
      data: data.map(row => ({
        ...row,
        quantity: row.quantity ?? 1,
        rental_start_date: row.rental_start_date ?? undefined,
        rental_end_date: row.rental_end_date ?? undefined,
        products: row.products ? {
          ...row.products,
          purchase_price: row.products.purchase_price ?? undefined,
          available: row.products.available === true,
        } : undefined,
      })),
      error: null,
    };
  } catch (error) {
    console.error('Unexpected error fetching cart items:', error);
    return { data: null, error: 'Failed to fetch cart items' };
  }
}

export async function removeFromCartForUser(
  supabase: Pick<AppSupabaseClient, 'from'>,
  user: AuthenticatedCartUser | null,
  cartItemId: string,
): Promise<CartActionResult> {
  try {
    if (!user?.id || !isValidUuid(user.id)) {
      return { success: false, error: 'Please sign in to continue', needsAuth: true };
    }

    if (!isValidUuid(cartItemId)) {
      return { success: false, error: 'Invalid cart item ID' };
    }

    const { error } = await supabase
      .from('cart_items')
      .delete()
      .eq('id', cartItemId)
      .eq('user_id', user.id);

    if (error) {
      console.error('Error removing from cart:', error);
      return { success: false, error: 'Unable to access cart' };
    }

    return { success: true };
  } catch (error) {
    console.error('Unexpected error removing from cart:', error);
    return { success: false, error: 'Failed to remove from cart' };
  }
}

export async function updateCartItemQuantityForUser(
  supabase: Pick<AppSupabaseClient, 'from'>,
  user: AuthenticatedCartUser | null,
  cartItemId: string,
  quantity: number,
): Promise<CartActionResult> {
  try {
    if (!user?.id || !isValidUuid(user.id)) {
      return { success: false, error: 'Please sign in to continue', needsAuth: true };
    }

    if (!isValidUuid(cartItemId)) {
      return { success: false, error: 'Invalid cart item ID' };
    }

    if (!Number.isInteger(quantity)) {
      return { success: false, error: 'Quantity must be a whole number' };
    }

    if (quantity < 1) {
      return removeFromCartForUser(supabase, user, cartItemId);
    }

    if (quantity > MAX_CART_ITEM_QUANTITY) {
      return {
        success: false,
        error: `Quantity cannot exceed ${MAX_CART_ITEM_QUANTITY}`,
      };
    }

    const { error } = await supabase
      .from('cart_items')
      .update({ quantity })
      .eq('id', cartItemId)
      .eq('user_id', user.id);

    if (error) {
      console.error('Error updating cart item:', error);
      return { success: false, error: 'Unable to access cart' };
    }

    return { success: true };
  } catch (error) {
    console.error('Unexpected error updating cart item:', error);
    return { success: false, error: 'Failed to update cart item' };
  }
}

export async function clearCartForUser(
  supabase: Pick<AppSupabaseClient, 'from'>,
  user: AuthenticatedCartUser | null,
): Promise<CartActionResult> {
  try {
    if (!user?.id || !isValidUuid(user.id)) {
      return { success: false, error: 'Please sign in to continue', needsAuth: true };
    }

    const { error } = await supabase
      .from('cart_items')
      .delete()
      .eq('user_id', user.id);

    if (error) {
      console.error('Error clearing cart:', error);
      return { success: false, error: 'Unable to access cart' };
    }

    return { success: true };
  } catch (error) {
    console.error('Unexpected error clearing cart:', error);
    return { success: false, error: 'Failed to clear cart' };
  }
}

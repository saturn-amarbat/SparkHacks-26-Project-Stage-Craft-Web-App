import {
  checkProductAvailability,
  type AppSupabaseClient,
} from '@/lib/ai/tools';
import { calculateLineItemTotal } from '@/lib/pricing';
import { isValidUuid, rentalOverlapFilters } from '@/lib/validation';

export async function checkAvailabilityForProduct(
  supabase: Pick<AppSupabaseClient, 'from' | 'rpc'>,
  productId: string,
  startDate: string,
  endDate: string,
) {
  const result = await checkProductAvailability(
    supabase,
    productId,
    startDate,
    endDate,
  );
  return {
    available: result.available,
    conflictCount: result.conflictCount,
    ...(result.nextAvailableAfter !== undefined && {
      nextAvailableAfter: result.nextAvailableAfter,
    }),
    ...(result.message && { message: result.message }),
    ...(result.error && { error: result.error }),
  };
}

export async function getUserRentalsForUser(
  supabase: Pick<AppSupabaseClient, 'from'>,
  userId: string | null | undefined,
) {
  try {
    if (!userId || !isValidUuid(userId)) {
      return { data: null, error: 'Not authenticated' };
    }

    const { data, error } = await supabase
      .from('rentals')
      .select(
        `
        *,
        products (
          id,
          name,
          image_url,
          category
        )
      `,
      )
      .or(`renter_id.eq.${userId},owner_id.eq.${userId}`)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching user rentals:', error);
      return { data: null, error: 'Failed to fetch rentals' };
    }

    return { data: data.map(row => ({ ...row, status: row.status ?? 'unknown' })), error: null };
  } catch (error) {
    console.error('Unexpected error fetching user rentals:', error);
    return { data: null, error: 'Failed to fetch rentals' };
  }
}

/**
 * Create a rental request with server-calculated pricing (never trusting client totals).
 */
export async function createRentalForUser(
  supabase: Pick<AppSupabaseClient, 'from' | 'rpc'>,
  userId: string | null | undefined,
  productId: string,
  startDate: string,
  endDate: string,
) {
  try {
    if (!userId || !isValidUuid(userId)) {
      return { success: false, error: 'Not authenticated' };
    }

    if (!isValidUuid(productId)) {
      return { success: false, error: 'Invalid product ID' };
    }

    try {
      rentalOverlapFilters(startDate, endDate);
    } catch (error) {
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Invalid rental date range',
      };
    }

    const { data: product, error: productError } = await supabase
      .from('products')
      .select('owner_id, rental_price_per_day, available')
      .eq('id', productId)
      .maybeSingle();

    if (productError) {
      return { success: false, error: 'Unable to load product' };
    }

    if (!product) {
      return { success: false, error: 'Product not found' };
    }

    if (product.available === false) {
      return { success: false, error: 'Product is currently unavailable' };
    }

    if (
      typeof product.rental_price_per_day !== 'number' ||
      product.rental_price_per_day <= 0
    ) {
      return { success: false, error: 'Product has invalid rental pricing' };
    }

    const availability = await checkAvailabilityForProduct(
      supabase,
      productId,
      startDate,
      endDate,
    );
    if (availability.error) {
      return { success: false, error: availability.error };
    }
    if (!availability.available) {
      return {
        success: false,
        error: 'Product not available for these dates',
      };
    }

    const totalPrice = calculateLineItemTotal(
      product.rental_price_per_day,
      1,
      startDate,
      endDate,
    );

    const { error } = await supabase.from('rentals').insert({
      product_id: productId,
      renter_id: userId,
      owner_id: product.owner_id,
      start_date: startDate,
      end_date: endDate,
      total_price: totalPrice,
      status: 'pending',
    });

    if (error) {
      console.error('Error creating rental:', error);
      return error.code === '23P01'
        ? { success: false, conflict: true, error: 'Product not available for these dates' }
        : { success: false, error: 'Failed to create rental' };
    }

    return { success: true, totalPrice };
  } catch (error) {
    console.error('Unexpected error creating rental:', error);
    return { success: false, error: 'Failed to create rental' };
  }
}

import type { AppSupabaseClient } from '@/lib/ai/tools';
import { roundCurrency } from '@/lib/pricing';
import { isValidUuid, rentalOverlapFilters } from '@/lib/validation';

export interface ReservationOrderItem {
  id: string;
  order_id: string;
  product_id: string;
  quantity: number;
  price_per_item: number;
  is_rental: boolean;
  rental_start_date: string | null;
  rental_end_date: string | null;
  products?: {
    id: string;
    name: string;
    category: string;
    image_url: string;
    rental_price_per_day: number;
  } | null;
}

export interface ReservationSummary {
  id: string;
  buyer_id: string;
  total_amount: number;
  status: string;
  created_at: string;
  order_items: ReservationOrderItem[];
}

export interface SubmitReservationResult {
  success: boolean;
  orderId?: string;
  subtotal?: number;
  estimatedTax?: number;
  totalAmount?: number;
  itemCount?: number;
  status?: string;
  conflict?: boolean;
  needsAuth?: boolean;
  error?: string;
}

export function mapReservationRpcError(rpcError: {
  code?: string;
  message?: string;
}): SubmitReservationResult {
  const message = rpcError.message || 'Failed to submit reservation request';
  const code = rpcError.code || '';

  if (code === '23P01' || message.includes('RESERVATION_CONFLICT')) {
    return {
      success: false,
      conflict: true,
      error: message.replace(/^RESERVATION_CONFLICT:\s*/i, ''),
    };
  }

  if (code === 'P0002' || message.includes('EMPTY_CART')) {
    return {
      success: false,
      error: 'Your cart is empty.',
    };
  }

  if (code === '42501' || message.includes('AUTHENTICATION_REQUIRED')) {
    return {
      success: false,
      needsAuth: true,
      error: 'Please sign in to submit a reservation request.',
    };
  }

  if (
    code === '22023' ||
    message.includes('INVALID_DATE_RANGE') ||
    message.includes('UNAVAILABLE_PRODUCT')
  ) {
    return {
      success: false,
      error: message
        .replace(/^INVALID_DATE_RANGE:\s*/i, '')
        .replace(/^UNAVAILABLE_PRODUCT:\s*/i, ''),
    };
  }

  if (code === 'PGRST202' || code === '42883') {
    return {
      success: false,
      error:
        'Reservation RPC (submit_reservation_request) is not configured in database.',
    };
  }

  return {
    success: false,
    error: 'Unable to submit reservation request',
  };
}

export async function submitReservationRequestForUser(
  supabase: Pick<AppSupabaseClient, 'rpc'>,
  userId: string | null | undefined,
  defaultDates?: { start: string; end: string },
): Promise<SubmitReservationResult> {
  try {
    if (!userId || !isValidUuid(userId)) {
      return {
        success: false,
        needsAuth: true,
        error: 'Please sign in to submit a reservation request.',
      };
    }

    const todayUtc = new Date().toISOString().slice(0, 10);
    const startDate = defaultDates?.start ?? todayUtc;
    const endDate = defaultDates?.end ?? todayUtc;

    try {
      rentalOverlapFilters(startDate, endDate);
    } catch (error) {
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Invalid rental date range',
      };
    }

    const { data, error } = await supabase.rpc('submit_reservation_request', {
      p_default_start_date: startDate,
      p_default_end_date: endDate,
    });

    if (error) {
      return mapReservationRpcError(error);
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row.order_id !== 'string') {
      return {
        success: false,
        error: 'Unexpected response from reservation submission.',
      };
    }

    return {
      success: true,
      orderId: row.order_id,
      subtotal: roundCurrency(Number(row.subtotal ?? 0)),
      estimatedTax: roundCurrency(Number(row.estimated_tax ?? 0)),
      totalAmount: roundCurrency(Number(row.total_amount ?? 0)),
      itemCount: Number(row.item_count ?? 0),
      status: typeof row.status === 'string' ? row.status : 'pending',
    };
  } catch (error) {
    console.error('Error submitting reservation request:', error);
    return {
      success: false,
      error: 'Failed to submit reservation request.',
    };
  }
}

export async function getReservationByIdForUser(
  supabase: Pick<AppSupabaseClient, 'from'>,
  userId: string | null | undefined,
  orderId?: string | null,
): Promise<{
  data: ReservationSummary | null;
  error?: string;
  needsAuth?: boolean;
}> {
  try {
    if (!userId || !isValidUuid(userId)) {
      return {
        data: null,
        needsAuth: true,
        error: 'Please sign in to view your reservation.',
      };
    }

    if (orderId && !isValidUuid(orderId)) {
      return { data: null, error: 'Invalid reservation ID.' };
    }

    let query = supabase
      .from('orders')
      .select(
        `
        id,
        buyer_id,
        total_amount,
        status,
        created_at,
        order_items (
          id,
          order_id,
          product_id,
          quantity,
          price_per_item,
          is_rental,
          rental_start_date,
          rental_end_date,
          products (
            id,
            name,
            category,
            image_url,
            rental_price_per_day
          )
        )
      `,
      )
      .eq('buyer_id', userId);

    if (orderId) {
      query = query.eq('id', orderId);
    } else {
      query = query.order('created_at', { ascending: false }).limit(1);
    }

    const { data, error } = await query.maybeSingle();

    if (error) {
      return { data: null, error: 'Unable to load reservation' };
    }

    if (!data) {
      return { data: null, error: 'Reservation not found.' };
    }

    return { data: {
      ...data,
      status: data.status ?? 'unknown',
      order_items: data.order_items.map(item => ({
        ...item, quantity: item.quantity ?? 1, is_rental: item.is_rental ?? false,
      })),
    } };
  } catch (error) {
    console.error('Error fetching reservation summary:', error);
    return { data: null, error: 'Failed to load reservation details.' };
  }
}

import { isValidIsoDate } from '@/lib/validation';

const MS_PER_DAY = 1000 * 60 * 60 * 24;
export const DEFAULT_ESTIMATED_TAX_RATE = 0.08;

export function parseIsoDateUtc(value: string): Date {
  if (!isValidIsoDate(value)) {
    throw new Error(`Invalid ISO date: ${value}`);
  }
  return new Date(`${value}T00:00:00.000Z`);
}

/**
 * Format an ISO date (YYYY-MM-DD) or ISO timestamp in UTC so calendar dates
 * never shift backward by one day in negative-UTC local timezones.
 */
export function formatRentalDate(value: string): string {
  if (isValidIsoDate(value)) {
    return parseIsoDateUtc(value).toLocaleDateString('en-US', {
      timeZone: 'UTC',
    });
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleDateString('en-US', { timeZone: 'UTC' });
}

/**
 * Calculate inclusive rental days for YYYY-MM-DD bounds (e.g. May 1 to May 1 = 1 day,
 * May 1 to May 2 = 2 days), matching inclusive rental overlap semantics.
 * Defaults to 1 day when dates are omitted or incomplete.
 */
export function calculateRentalDays(
  startDate?: string | null,
  endDate?: string | null,
): number {
  if (!startDate || !endDate) {
    return 1;
  }
  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate) || startDate > endDate) {
    return 1;
  }
  const startMs = parseIsoDateUtc(startDate).getTime();
  const endMs = parseIsoDateUtc(endDate).getTime();
  return Math.round((endMs - startMs) / MS_PER_DAY) + 1;
}

export function roundCurrency(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function calculateLineItemTotal(
  dailyRate: number,
  quantity: number,
  startDate?: string | null,
  endDate?: string | null,
): number {
  if (!Number.isFinite(dailyRate) || dailyRate < 0 || !Number.isFinite(quantity) || quantity <= 0) {
    return 0;
  }
  const days = calculateRentalDays(startDate, endDate);
  return roundCurrency(dailyRate * days * quantity);
}

export interface PricedCartItem {
  quantity: number;
  rental_start_date?: string | null;
  rental_end_date?: string | null;
  products?: {
    rental_price_per_day: number;
  } | null;
}

export function calculateCartTotals(
  items: PricedCartItem[],
  taxRate: number = DEFAULT_ESTIMATED_TAX_RATE,
): {
  subtotal: number;
  estimatedTax: number;
  estimatedTotal: number;
} {
  const subtotal = roundCurrency(
    items.reduce((sum, item) => {
      if (!item.products) return sum;
      return (
        sum +
        calculateLineItemTotal(
          item.products.rental_price_per_day,
          item.quantity,
          item.rental_start_date,
          item.rental_end_date,
        )
      );
    }, 0),
  );
  const estimatedTax = roundCurrency(subtotal * taxRate);
  const estimatedTotal = roundCurrency(subtotal + estimatedTax);
  return { subtotal, estimatedTax, estimatedTotal };
}

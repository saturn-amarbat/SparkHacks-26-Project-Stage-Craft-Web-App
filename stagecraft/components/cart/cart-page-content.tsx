'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { removeFromCart, updateCartItemQuantity } from '@/app/actions/cart';
import { submitReservationRequest } from '@/app/actions/reservations';
import { useRouter } from 'next/navigation';
import { useCartStore, type CartItem } from '@/lib/store/cart-store';
import {
  calculateCartTotals,
  calculateLineItemTotal,
  calculateRentalDays,
  formatRentalDate,
} from '@/lib/pricing';
import { toast } from 'sonner';

interface CartPageContentProps {
  items: CartItem[];
}

export function CartPageContent({ items: initialItems }: CartPageContentProps) {
  const [isUpdating, setIsUpdating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const router = useRouter();
  const {
    items: storeItems,
    hasHydrated,
    setItems: syncStoreItems,
    refreshCart,
  } = useCartStore();

  useEffect(() => {
    syncStoreItems(initialItems);
  }, [initialItems, syncStoreItems]);

  const items = hasHydrated ? storeItems : initialItems;

  const handleRemove = async (cartItemId: string) => {
    setIsUpdating(true);
    setSubmitError(null);
    try {
      const result = await removeFromCart(cartItemId);
      if (result.success) {
        await refreshCart();
        router.refresh();
      } else {
        toast.error(result.error || 'Failed to remove item');
      }
    } finally {
      setIsUpdating(false);
    }
  };

  const handleQuantityChange = async (
    cartItemId: string,
    newQuantity: number,
  ) => {
    if (newQuantity < 1) return;
    setIsUpdating(true);
    setSubmitError(null);
    try {
      const result = await updateCartItemQuantity(cartItemId, newQuantity);
      if (result.success) {
        await refreshCart();
        router.refresh();
      } else {
        toast.error(result.error || 'Failed to update quantity');
      }
    } finally {
      setIsUpdating(false);
    }
  };

  const handleSubmitReservation = async () => {
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const result = await submitReservationRequest();
      if (!result.success || !result.orderId) {
        const message =
          result.error || 'Unable to submit reservation request.';
        setSubmitError(message);
        toast.error(result.conflict ? 'Schedule conflict' : 'Request failed', {
          description: message,
        });
        return;
      }

      await refreshCart();
      toast.success('Reservation request submitted', {
        description: `Reference #${result.orderId.slice(0, 8)}`,
      });
      router.push(
        `/checkout/success?orderId=${encodeURIComponent(result.orderId)}`,
      );
      router.refresh();
    } catch {
      const message = 'Unexpected error submitting reservation request.';
      setSubmitError(message);
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (items.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground text-lg mb-4">Your cart is empty</p>
        <Link href="/marketplace">
          <Button>Browse Marketplace</Button>
        </Link>
      </div>
    );
  }

  const { subtotal, estimatedTax, estimatedTotal } = calculateCartTotals(items);
  const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="grid md:grid-cols-3 gap-8">
      {/* Cart Items */}
      <div className="md:col-span-2 space-y-4">
        {items.map((item) => {
          if (!item.products) return null;

          const days = calculateRentalDays(
            item.rental_start_date,
            item.rental_end_date,
          );
          const itemTotal = calculateLineItemTotal(
            item.products.rental_price_per_day,
            item.quantity,
            item.rental_start_date,
            item.rental_end_date,
          );

          return (
            <div
              key={item.id}
              className="flex gap-4 border rounded-lg p-4 hover:shadow-md transition-shadow"
            >
              <div className="relative w-32 h-32 rounded overflow-hidden flex-shrink-0">
                <Image
                  src={item.products.image_url}
                  alt={item.products.name}
                  fill
                  className="object-cover"
                />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex justify-between items-start gap-2">
                  <div className="flex-1">
                    <Link href={`/marketplace/${item.products.id}`}>
                      <h3 className="font-semibold text-lg hover:underline">
                        {item.products.name}
                      </h3>
                    </Link>
                    <Badge variant="outline" className="mt-1">
                      {item.products.category}
                    </Badge>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleRemove(item.id)}
                    disabled={isUpdating || isSubmitting}
                    aria-label={`Remove ${item.products.name}`}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>

                <div className="mt-3 space-y-2">
                  <div className="flex items-center gap-3">
                    <span className="text-sm text-muted-foreground">
                      Quantity:
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          handleQuantityChange(item.id, item.quantity - 1)
                        }
                        disabled={
                          isUpdating || isSubmitting || item.quantity <= 1
                        }
                      >
                        -
                      </Button>
                      <span className="w-8 text-center">{item.quantity}</span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          handleQuantityChange(item.id, item.quantity + 1)
                        }
                        disabled={isUpdating || isSubmitting}
                      >
                        +
                      </Button>
                    </div>
                  </div>

                  {item.rental_start_date && item.rental_end_date && (
                    <p className="text-sm text-muted-foreground">
                      Rental: {formatRentalDate(item.rental_start_date)} -{' '}
                      {formatRentalDate(item.rental_end_date)} ({days}{' '}
                      {days === 1 ? 'day' : 'days'})
                    </p>
                  )}

                  <div className="flex justify-between items-center pt-2">
                    <span className="text-sm text-muted-foreground tabular-nums">
                      ${item.products.rental_price_per_day} / day × {days}{' '}
                      {days === 1 ? 'day' : 'days'} × {item.quantity}
                    </span>
                    <span className="font-semibold text-lg tabular-nums">
                      ${itemTotal.toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Quote & Reservation Summary */}
      <div className="md:col-span-1">
        <div className="border rounded-lg p-6 sticky top-24">
          <h2 className="text-2xl font-bold mb-2">Reservation Request</h2>
          <p className="text-sm text-muted-foreground mb-4">
            Submits a pending rental reservation and quote request. No payment
            is charged.
          </p>

          <div className="space-y-3 mb-6">
            <div className="flex justify-between">
              <span className="text-muted-foreground">
                Items ({totalQuantity})
              </span>
              <span>${subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Estimated Tax (8%)</span>
              <span>${estimatedTax.toFixed(2)}</span>
            </div>
            <div className="border-t pt-3 flex justify-between text-xl font-bold">
              <span>Quote Total</span>
              <span>${estimatedTotal.toFixed(2)}</span>
            </div>
          </div>

          {submitError && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
            >
              {submitError}
            </div>
          )}

          <Button
            onClick={handleSubmitReservation}
            className="w-full"
            size="lg"
            disabled={isUpdating || isSubmitting}
          >
            {isSubmitting
              ? 'Submitting Request...'
              : 'Submit Reservation Request'}
          </Button>

          <Link href="/marketplace">
            <Button variant="outline" className="w-full mt-3">
              Continue Shopping
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

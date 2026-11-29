import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getReservationById } from '@/app/actions/reservations';
import { formatRentalDate, roundCurrency } from '@/lib/pricing';

export const dynamic = 'force-dynamic';

interface CheckoutSuccessPageProps {
  searchParams: Promise<{ orderId?: string }>;
}

export default async function CheckoutSuccessPage({
  searchParams,
}: CheckoutSuccessPageProps) {
  const { orderId } = await searchParams;
  const { data: reservation, error } = await getReservationById(orderId);

  if (!reservation) {
    return (
      <main className="container mx-auto px-4 pb-16 pt-24 max-w-2xl">
        <div className="border rounded-2xl p-8 text-center space-y-4">
          <h1 className="text-3xl font-bold">Reservation Not Found</h1>
          <p className="text-muted-foreground">
            {error ||
              'We could not locate that reservation request under your account.'}
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <Link href="/cart">
              <Button>Return to Cart</Button>
            </Link>
            <Link href="/profile">
              <Button variant="outline">View Rental History</Button>
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const subtotal = roundCurrency(
    reservation.order_items.reduce(
      (sum, item) => sum + Number(item.price_per_item) * item.quantity,
      0,
    ),
  );
  const totalAmount = roundCurrency(Number(reservation.total_amount));
  const estimatedTax = roundCurrency(Math.max(0, totalAmount - subtotal));

  return (
    <main className="container mx-auto px-4 pb-16 pt-24 max-w-3xl">
      <div className="border rounded-2xl p-6 md:p-8 space-y-6 bg-card">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b pb-6">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-8 w-8 text-emerald-500 mt-0.5 flex-shrink-0" />
            <div>
              <h1 className="text-3xl font-bold">
                Reservation Request Submitted
              </h1>
              <p className="text-sm text-muted-foreground mt-1">
                Reference ID:{' '}
                <span className="font-mono text-foreground">
                  {reservation.id}
                </span>
              </p>
            </div>
          </div>
          <Badge variant="secondary" className="capitalize w-fit text-sm px-3 py-1">
            {reservation.status}
          </Badge>
        </div>

        <p className="text-sm text-muted-foreground">
          Your rental items have been recorded as a pending reservation and
          quote request. No payment has been processed.
        </p>

        <div className="space-y-3">
          <h2 className="text-lg font-semibold">Requested Items</h2>
          <div className="divide-y border rounded-xl">
            {reservation.order_items.map((item) => {
              const lineTotal = roundCurrency(
                Number(item.price_per_item) * item.quantity,
              );
              return (
                <div
                  key={item.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-medium">
                      {item.products?.name || 'Catalog Item'}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground mt-1">
                      {item.products?.category && (
                        <span>{item.products.category}</span>
                      )}
                      <span>Qty: {item.quantity}</span>
                      {item.rental_start_date && item.rental_end_date && (
                        <span>
                          Dates: {formatRentalDate(item.rental_start_date)} –{' '}
                          {formatRentalDate(item.rental_end_date)}
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="font-semibold">${lineTotal.toFixed(2)}</p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="border-t pt-4 space-y-2 text-sm">
          <div className="flex justify-between text-muted-foreground">
            <span>Subtotal</span>
            <span>${subtotal.toFixed(2)}</span>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <span>Estimated Tax</span>
            <span>${estimatedTax.toFixed(2)}</span>
          </div>
          <div className="flex justify-between text-lg font-bold pt-2 border-t">
            <span>Quoted Total</span>
            <span>${totalAmount.toFixed(2)}</span>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <Link href="/profile">
            <Button size="lg">View in Rental History</Button>
          </Link>
          <Link href="/marketplace">
            <Button variant="outline" size="lg">
              Continue Browsing
            </Button>
          </Link>
        </div>
      </div>
    </main>
  );
}

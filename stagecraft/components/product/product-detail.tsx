'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  ShoppingCart,
  Sparkles,
  Tag,
} from 'lucide-react';
import { toast } from 'sonner';
import { addToCart } from '@/app/actions/cart';
import { checkAvailability } from '@/app/actions/rentals';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { isValidIsoDate } from '@/lib/validation';
import { Label } from '@/components/ui/label';
import {
  calculateLineItemTotal,
  calculateRentalDays,
  formatRentalDate,
} from '@/lib/pricing';
import { useCartStore } from '@/lib/store/cart-store';
import { cn } from '@/lib/utils';

interface ProductDetailProps {
  isAuthenticated: boolean;
  product: {
    id: string;
    name: string;
    description: string;
    category: string;
    tags: string[] | null;
    rental_price_per_day: number;
    purchase_price?: number | null;
    image_url: string;
    available: boolean | null;
    profiles?: {
      full_name?: string | null;
      avatar_url?: string | null;
    };
  };
}

interface AvailabilityFeedback {
  rangeKey: string;
  available?: boolean;
  conflictCount?: number;
  nextAvailableAfter?: string | null;
  message?: string;
}

export function ProductDetail({ product, isAuthenticated }: ProductDetailProps) {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [availability, setAvailability] = useState<AvailabilityFeedback | null>(
    null,
  );
  const router = useRouter();
  const { openCart, refreshCart } = useCartStore();
  const todayUtc = new Date().toISOString().split('T')[0];

  const handleStartDateChange = (nextStart: string) => {
    setStartDate(nextStart);
    if (nextStart && endDate && endDate < nextStart) {
      setEndDate(nextStart);
    }
  };

  const hasValidRange = isValidIsoDate(startDate) && isValidIsoDate(endDate) &&
    startDate >= todayUtc && startDate <= endDate;
  const activeRangeKey =
    hasValidRange && product.available ? `${startDate}:${endDate}` : '';

  useEffect(() => {
    if (!activeRangeKey) {
      return;
    }

    let cancelled = false;

    checkAvailability(product.id, startDate, endDate)
      .then((res) => {
        if (cancelled) return;
        setAvailability({
          rangeKey: activeRangeKey,
          available: res.available,
          conflictCount: res.conflictCount,
          nextAvailableAfter: res.nextAvailableAfter,
          message: res.message || res.error,
        });
      })
      .catch(() => {
        if (!cancelled) {
          setAvailability({
            rangeKey: activeRangeKey,
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeRangeKey, product.id, startDate, endDate]);

  const handleAddToCart = async () => {
    if ((startDate && !endDate) || (!startDate && endDate)) {
      toast.error('Incomplete rental dates', {
        description:
          'Select both a start date and an end date, or leave both empty.',
      });
      return;
    }
    if (startDate && endDate && !hasValidRange) {
      toast.error('Invalid rental dates', {
        description: 'Choose today or later and an end date on or after the start date.',
      });
      return;
    }

    if (!isAuthenticated) {
      router.push(`/login?redirectTo=/marketplace/${product.id}`);
      return;
    }
    setIsLoading(true);
    try {
      const dates =
        startDate && endDate ? { start: startDate, end: endDate } : undefined;

      const result = await addToCart(product.id, dates);

      if (result.success) {
        await refreshCart();
        toast.success('Added to cart!', {
          description: `${product.name} is ready for reservation review`,
          icon: <Sparkles className="h-4 w-4" />,
          duration: 3000,
        });

        setTimeout(() => {
          openCart();
        }, 400);

        router.refresh();
      } else if (result.needsAuth) {
        toast.error('Sign in required', {
          description: result.error,
          action: {
            label: 'Sign In',
            onClick: () =>
              router.push(`/login?redirectTo=/marketplace/${product.id}`),
          },
        });
      } else {
        toast.error('Unable to add item', {
          description: result.error || 'Failed to add to cart',
        });
      }
    } catch (error) {
      console.error('Error adding to cart:', error);
      toast.error('Failed to add to cart');
    } finally {
      setIsLoading(false);
    }
  };

  const rentalDays = calculateRentalDays(startDate, endDate);
  const estimatedTotal = calculateLineItemTotal(
    product.rental_price_per_day,
    1,
    startDate,
    endDate,
  );
  const isCostume = product.category === 'Costume';
  const isCheckingAvailability = Boolean(
    activeRangeKey && availability?.rangeKey !== activeRangeKey,
  );
  const currentAvailability =
    activeRangeKey && availability?.rangeKey === activeRangeKey
      ? availability
      : null;
  const hasScheduleConflict =
    hasValidRange &&
    !isCheckingAvailability &&
    currentAvailability?.available === false;

  return (
    <div className="space-y-6">
      <Link
        href="/marketplace"
        className="group inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-4 w-4 transition-transform duration-150 group-hover:-translate-x-0.5" />
        Back to Marketplace
      </Link>

      <div className="grid md:grid-cols-2 gap-10 lg:gap-14 items-start">
        {/* Image Section */}
        <div className="relative aspect-[4/3] md:aspect-square rounded-2xl overflow-hidden border border-border bg-muted shadow-xs">
          <Image
            src={product.image_url}
            alt={product.name}
            fill
            className={cn(
              'object-cover',
              isCostume ? 'object-top' : 'object-center',
            )}
            priority
            sizes="(max-width: 768px) 100vw, 50vw"
          />
        </div>

        {/* Details Section */}
        <div className="space-y-6">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <Badge variant="secondary" className="px-3 py-1 text-xs">
                {product.category}
              </Badge>
              <Badge
                variant="outline"
                className={cn(
                  'px-3 py-1 text-xs font-medium',
                  product.available
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                    : 'bg-secondary text-muted-foreground border-border',
                )}
              >
                {product.available ? 'Available' : 'Unavailable'}
              </Badge>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight mb-3 font-heading text-foreground">
              {product.name}
            </h1>

            <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
              {product.description}
            </p>
          </div>

          {product.tags && product.tags.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {product.tags.map((tag) => (
                <Badge
                  key={tag}
                  variant="outline"
                  className="px-2.5 py-1 gap-1 text-xs text-muted-foreground"
                >
                  <Tag className="w-3 h-3" />
                  {tag}
                </Badge>
              ))}
            </div>
          )}

          {/* Rental Pricing & Date Selector Card */}
          <div className="rounded-2xl border border-border bg-card p-6 space-y-5 shadow-xs">
            <div className="flex items-baseline justify-between pb-4 border-b border-border">
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground tabular-nums">
                  ${product.rental_price_per_day}
                </span>
                <span className="text-sm text-muted-foreground">/ day</span>
              </div>
              <span className="text-xs text-muted-foreground">
                Per calendar day · No hidden fees
              </span>
            </div>

            {product.available ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="start-date"
                      className="text-xs uppercase tracking-wider text-muted-foreground font-semibold flex items-center gap-1.5"
                    >
                      <Calendar className="w-3.5 h-3.5" /> Start Date
                    </Label>
                    <Input
                      id="start-date"
                      type="date"
                      value={startDate}
                      onChange={(e) => handleStartDateChange(e.target.value)}
                      min={todayUtc}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="end-date"
                      className="text-xs uppercase tracking-wider text-muted-foreground font-semibold flex items-center gap-1.5"
                    >
                      <Calendar className="w-3.5 h-3.5" /> End Date
                    </Label>
                    <Input
                      id="end-date"
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      min={startDate || todayUtc}
                    />
                  </div>
                </div>

                {hasValidRange && (
                  <div className="rounded-xl border border-border bg-secondary/50 p-4 space-y-2">
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-muted-foreground tabular-nums">
                        ${product.rental_price_per_day} × {rentalDays}{' '}
                        {rentalDays === 1 ? 'day' : 'days'}
                      </span>
                      <span className="text-xl font-bold text-foreground tabular-nums">
                        ${estimatedTotal.toFixed(2)}
                      </span>
                    </div>

                    {isCheckingAvailability ? (
                      <p className="text-xs text-muted-foreground">
                        Checking schedule availability...
                      </p>
                    ) : currentAvailability?.available === true ? (
                      <p className="text-xs text-emerald-700 flex items-center gap-1.5 font-medium">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Available for selected dates
                      </p>
                    ) : currentAvailability?.available === false ? (
                      <div className="rounded-lg border border-amber-600/30 bg-amber-50 px-3 py-2 text-xs text-amber-900 flex items-start gap-2">
                        <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-medium">
                            Dates conflict with an existing reservation.
                          </p>
                          {currentAvailability.nextAvailableAfter && (
                            <p className="mt-0.5">
                              Next available after{' '}
                              <strong>
                                {formatRentalDate(
                                  currentAvailability.nextAvailableAfter,
                                )}
                              </strong>
                              .
                            </p>
                          )}
                        </div>
                      </div>
                    ) : null}
                  </div>
                )}

                <Button
                  onClick={handleAddToCart}
                  disabled={
                    isLoading || !product.available || hasScheduleConflict
                  }
                  className="w-full h-11 text-sm sm:text-base font-semibold"
                  size="lg"
                >
                  <ShoppingCart className="mr-2 h-4 w-4" />
                  {isLoading
                    ? 'Adding to Cart...'
                    : hasScheduleConflict
                      ? 'Unavailable for Selected Dates'
                      : 'Add to Cart'}
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                This item is currently unavailable for new reservation requests.
              </p>
            )}
          </div>

          {product.profiles?.full_name && (
            <div className="flex items-center gap-2.5 text-sm text-muted-foreground pt-1">
              <span className="w-6 h-6 rounded-full bg-secondary border border-border flex items-center justify-center text-[11px] font-semibold text-foreground">
                {product.profiles.full_name.slice(0, 2).toUpperCase()}
              </span>
              <span>
                Listed by{' '}
                <strong className="font-medium text-foreground">
                  {product.profiles.full_name}
                </strong>
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

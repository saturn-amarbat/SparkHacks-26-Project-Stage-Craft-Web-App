'use client';

import { useEffect } from 'react';
import { ShoppingCart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useCartStore } from '@/lib/store/cart-store';

export function CartButton() {
  const { toggleCart, getItemCount, hasHydrated, refreshCart } = useCartStore();
  const itemCount = getItemCount();

  useEffect(() => {
    if (!hasHydrated) {
      void refreshCart();
    }
  }, [hasHydrated, refreshCart]);

  return (
    <Button
      variant="outline"
      size="icon"
      className="relative h-8 w-8 sm:h-9 sm:w-9 rounded-full border-slate-200/80 bg-white/90 hover:bg-white shadow-[0_1px_2px_rgba(15,23,42,0.05)]"
      onClick={toggleCart}
      aria-label="Open shopping cart"
    >
      <ShoppingCart className="h-4 w-4 sm:h-4.5 sm:w-4.5 text-slate-800" />
      {itemCount > 0 && (
        <Badge
          variant="destructive"
          className="absolute -top-1.5 -right-1.5 h-4.5 min-w-4.5 flex items-center justify-center px-1 text-[10px]"
        >
          {itemCount}
        </Badge>
      )}
    </Button>
  );
}

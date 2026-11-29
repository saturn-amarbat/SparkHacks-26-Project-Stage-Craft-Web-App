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
      className="relative"
      onClick={toggleCart}
      aria-label="Open shopping cart"
    >
      <ShoppingCart className="h-5 w-5" />
      {itemCount > 0 && (
        <Badge
          variant="destructive"
          className="absolute -top-2 -right-2 h-5 w-5 flex items-center justify-center p-0 text-xs"
        >
          {itemCount}
        </Badge>
      )}
    </Button>
  );
}

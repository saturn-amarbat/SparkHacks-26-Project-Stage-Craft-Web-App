"use client";

import Image from "next/image";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ShoppingCart, Check } from "lucide-react";
import { useState } from "react";
import { addToCart } from "@/app/actions/cart";
import { useCartStore } from "@/lib/store/cart-store";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export interface ChatProduct {
  id: string;
  name: string;
  description?: string;
  category?: string;
  rental_price_per_day?: number;
  purchase_price?: number;
  image_url?: string;
  available?: boolean;
  similarity?: number;
}

interface ChatProductCardProps {
  product: ChatProduct;
}

export function ChatProductCard({ product }: ChatProductCardProps) {
  const [added, setAdded] = useState(false);
  const [loading, setLoading] = useState(false);
  const { refreshCart } = useCartStore();
  const isCostume = product.category === "Costume";
  const detailHref = `/marketplace/${product.id}`;

  const handleAddToCart = async () => {
    setLoading(true);
    try {
      const result = await addToCart(product.id);
      if (result?.error) {
        toast.error(result.error);
      } else {
        setAdded(true);
        void refreshCart();
        toast.success(`${product.name} added to cart`);
      }
    } catch {
      toast.error("Failed to add to cart");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex gap-3 bg-card border border-border rounded-xl p-3 w-full max-w-sm shadow-xs hover:border-foreground/25 transition-colors">
      {product.image_url && (
        <Link
          href={detailHref}
          className="relative w-20 h-20 rounded-lg overflow-hidden flex-shrink-0 bg-muted border border-border/60"
        >
          <Image
            src={product.image_url}
            alt={product.name}
            fill
            className={cn(
              "object-cover",
              isCostume ? "object-top" : "object-center",
            )}
            sizes="80px"
          />
        </Link>
      )}
      <div className="flex flex-col flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <Link
            href={detailHref}
            className="font-medium text-sm leading-tight truncate hover:underline underline-offset-2 text-foreground"
          >
            <h4>{product.name}</h4>
          </Link>
          {product.category && (
            <Badge
              variant="secondary"
              className="text-[10px] flex-shrink-0 font-medium"
            >
              {product.category}
            </Badge>
          )}
        </div>
        {product.description && (
          <p className="text-xs text-muted-foreground line-clamp-2 mt-1">
            {product.description}
          </p>
        )}
        <div className="flex items-center justify-between mt-auto pt-2 gap-2">
          {product.rental_price_per_day != null && (
            <span className="text-sm font-semibold text-foreground">
              ${product.rental_price_per_day}
              <span className="text-xs font-normal text-muted-foreground">
                /day
              </span>
            </span>
          )}
          <Button
            size="sm"
            variant={added ? "secondary" : "default"}
            className="h-7 text-xs px-2.5 ml-auto"
            disabled={added || loading}
            onClick={handleAddToCart}
          >
            {added ? (
              <>
                <Check className="h-3 w-3 mr-1" /> Added
              </>
            ) : (
              <>
                <ShoppingCart className="h-3 w-3 mr-1" />
                {loading ? "Adding..." : "Add"}
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}

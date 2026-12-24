import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import { ProductCard } from './product-card';
import { Button } from '@/components/ui/button';

interface Product {
  id: string;
  name: string;
  description: string;
  category: string;
  rental_price_per_day: number;
  purchase_price?: number | null;
  image_url: string;
  available: boolean | null;
}

interface ProductGridProps {
  products: Product[];
  hasActiveFilters?: boolean;
  clearHref?: string;
  searchQuery?: string;
}

export function ProductGrid({
  products,
  hasActiveFilters = false,
  clearHref = '/marketplace',
  searchQuery = '',
}: ProductGridProps) {
  if (!products || products.length === 0) {
    const trimmedQuery = searchQuery.trim();
    const chatHref = trimmedQuery
      ? `/chat?q=${encodeURIComponent(trimmedQuery)}`
      : '/chat';

    return (
      <div className="text-center py-14 px-4 border border-border rounded-2xl bg-muted/20 space-y-4">
        <p className="text-foreground font-medium text-lg">
          {hasActiveFilters
            ? 'No matching products found for your active filters'
            : 'No products found'}
        </p>
        <p className="text-sm text-muted-foreground max-w-md mx-auto">
          Try clearing filters or describe your scene mood to the AI assistant
          for hybrid semantic recommendations.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-1">
          {hasActiveFilters && (
            <Link href={clearHref}>
              <Button variant="outline">Clear filters</Button>
            </Link>
          )}
          <Link href={chatHref} className="group">
            <Button className="gap-2">
              <Sparkles className="h-4 w-4" />
              <span>Search by scene mood in AI Assistant</span>
              <span
                aria-hidden="true"
                className="inline-block transition-transform duration-150 group-hover:translate-x-0.5"
              >
                →
              </span>
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
      {products.map((product) => (
        <ProductCard key={product.id} product={product} />
      ))}
    </div>
  );
}

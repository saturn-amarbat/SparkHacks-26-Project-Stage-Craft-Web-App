import Link from 'next/link';
import { ProductCard } from './product-card';
import { Button } from '@/components/ui/button';
import { StaggerContainer, StaggerItem } from '@/components/ui/motion';

interface Product {
  id: string;
  name: string;
  description: string;
  category: string;
  rental_price_per_day: number;
  purchase_price?: number;
  image_url: string;
  available: boolean;
}

interface ProductGridProps {
  products: Product[];
  hasActiveFilters?: boolean;
  clearHref?: string;
}

export function ProductGrid({
  products,
  hasActiveFilters = false,
  clearHref = '/marketplace',
}: ProductGridProps) {
  if (!products || products.length === 0) {
    return (
      <div className="text-center py-12 border rounded-2xl bg-muted/20">
        <p className="text-muted-foreground text-lg">
          {hasActiveFilters
            ? 'No matching products found for your active filters'
            : 'No products found'}
        </p>
        <p className="text-sm text-muted-foreground mt-2">
          Try adjusting your search query or clearing your category filters
        </p>
        {hasActiveFilters && (
          <Link href={clearHref} className="inline-block mt-4">
            <Button variant="outline">Clear filters</Button>
          </Link>
        )}
      </div>
    );
  }

  return (
    <StaggerContainer className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-6">
      {products.map((product) => (
        <StaggerItem key={product.id} className="h-full">
          <ProductCard product={product} />
        </StaggerItem>
      ))}
    </StaggerContainer>
  );
}

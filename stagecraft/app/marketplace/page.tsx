import { getProducts } from '@/app/actions/products';
import { MarketplaceFilters } from '@/components/product/marketplace-filters';
import { ProductGrid } from '@/components/product/product-grid';
import { parseMarketplaceSearchParams } from '@/lib/search/marketplace-params';

export const dynamic = 'force-dynamic';

interface MarketplacePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function MarketplacePage({
  searchParams,
}: MarketplacePageProps) {
  const resolvedParams = await searchParams;
  const { q, category, hasActiveFilters } =
    parseMarketplaceSearchParams(resolvedParams);

  const { data: products, error } = await getProducts({
    category,
    searchQuery: q || undefined,
    limit: 50,
  });

  return (
    <div className="container mx-auto px-4 py-8 pt-24">
      <div className="mb-8">
        <h1 className="text-4xl font-bold mb-2">Marketplace</h1>
        <p className="text-muted-foreground">
          Costumes, props, and equipment.
        </p>
      </div>

      <MarketplaceFilters
        key={q}
        initialQuery={q}
        activeCategory={category}
      />

      {error ? (
        <div className="text-center py-12">
          <p className="text-destructive">Error loading products: {error}</p>
        </div>
      ) : (
        <ProductGrid
          products={products || []}
          hasActiveFilters={hasActiveFilters}
          clearHref="/marketplace"
        />
      )}
    </div>
  );
}

import { getCatalogTotalCount, getProducts } from '@/app/actions/products';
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
  const { q, category, era, sort, hasActiveFilters } =
    parseMarketplaceSearchParams(resolvedParams);

  const [{ data: products, error }, totalCatalogCount] = await Promise.all([
    getProducts({
      category,
      era,
      sort,
      searchQuery: q || undefined,
      limit: 100,
    }),
    getCatalogTotalCount(),
  ]);

  const rows = products || [];
  const totalCount =
    totalCatalogCount > 0 ? totalCatalogCount : rows.length;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 pt-24">
      <div className="mb-6">
        <h1 className="text-3xl sm:text-4xl font-bold font-heading mb-1.5">
          Marketplace
        </h1>
        <p className="text-muted-foreground">
          Costumes, props, and stage equipment ready for production scheduling.
        </p>
      </div>

      <MarketplaceFilters
        key={`${q}|${category ?? ''}|${era ?? ''}|${sort}`}
        initialQuery={q}
        activeCategory={category}
        activeEra={era}
        activeSort={sort}
        resultCount={rows.length}
        totalCount={totalCount}
      />

      {error ? (
        <div className="text-center py-12 border border-destructive/30 rounded-xl bg-destructive/5">
          <p className="text-destructive font-medium">
            Error loading products: {error}
          </p>
        </div>
      ) : (
        <ProductGrid
          products={rows}
          hasActiveFilters={hasActiveFilters}
          clearHref="/marketplace"
          searchQuery={q}
        />
      )}
    </div>
  );
}

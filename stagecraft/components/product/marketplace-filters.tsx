'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  buildMarketplaceHref,
  MARKETPLACE_CATEGORIES,
} from '@/lib/search/marketplace-params';
import type { ProductCategoryName } from '@/lib/search/hybrid';

interface MarketplaceFiltersProps {
  initialQuery: string;
  activeCategory?: ProductCategoryName;
}

export function MarketplaceFilters({
  initialQuery,
  activeCategory,
}: MarketplaceFiltersProps) {
  const [queryInput, setQueryInput] = useState(initialQuery);
  const router = useRouter();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(
      buildMarketplaceHref({
        q: queryInput,
        category: activeCategory,
      }),
    );
  };

  const hasActiveFilters = Boolean(initialQuery || activeCategory);

  return (
    <div className="space-y-4 mb-8">
      <form
        onSubmit={handleSubmit}
        className="flex flex-col sm:flex-row gap-3 max-w-2xl"
        role="search"
        aria-label="Search marketplace catalog"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            type="search"
            name="q"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder="Search costumes, props, eras, or gear..."
            className="pl-9 pr-9"
            aria-label="Search marketplace items"
          />
          {queryInput && (
            <button
              type="button"
              onClick={() => {
                setQueryInput('');
                if (initialQuery) {
                  router.push(
                    buildMarketplaceHref({ category: activeCategory }),
                  );
                }
              }}
              aria-label="Clear search query"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <Button type="submit">Search</Button>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        {MARKETPLACE_CATEGORIES.map(({ label, value }) => {
          const isActive = activeCategory === value;
          const href = buildMarketplaceHref({
            q: initialQuery || undefined,
            category: value,
          });
          return (
            <Link key={label} href={href}>
              <Badge
                variant={isActive ? 'default' : 'outline'}
                className="cursor-pointer px-3 py-1 transition-colors hover:bg-primary hover:text-primary-foreground"
              >
                {label}
              </Badge>
            </Link>
          );
        })}

        {hasActiveFilters && (
          <div className="flex items-center gap-2 ml-2 text-sm text-muted-foreground">
            <span>
              Active:
              {activeCategory ? ` ${activeCategory}` : ''}
              {initialQuery ? ` “${initialQuery}”` : ''}
            </span>
            <Link href="/marketplace">
              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs">
                Clear filters
              </Button>
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

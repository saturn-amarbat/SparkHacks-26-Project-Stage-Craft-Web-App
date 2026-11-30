'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  buildMarketplaceHref,
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_ERAS,
  MARKETPLACE_SORTS,
  type MarketplaceEraKey,
  type MarketplaceSort,
} from '@/lib/search/marketplace-params';
import type { ProductCategoryName } from '@/lib/search/hybrid';

interface MarketplaceFiltersProps {
  initialQuery: string;
  activeCategory?: ProductCategoryName;
  activeEra?: MarketplaceEraKey;
  activeSort?: MarketplaceSort;
  resultCount?: number;
  totalCount?: number;
}

export function MarketplaceFilters({
  initialQuery,
  activeCategory,
  activeEra,
  activeSort = 'featured',
  resultCount,
  totalCount,
}: MarketplaceFiltersProps) {
  const [queryInput, setQueryInput] = useState(initialQuery);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(
      buildMarketplaceHref({
        q: queryInput,
        category: activeCategory,
        era: activeEra,
        sort: activeSort,
      }),
    );
  };

  const handleSortChange = (nextSort: MarketplaceSort) => {
    router.push(
      buildMarketplaceHref({
        q: initialQuery || undefined,
        category: activeCategory,
        era: activeEra,
        sort: nextSort,
      }),
    );
  };

  const hasActiveFilters = Boolean(
    initialQuery || activeCategory || activeEra || activeSort !== 'featured',
  );

  return (
    <div className="space-y-4 mb-8">
      <div className="flex flex-col md:flex-row md:items-center gap-3 justify-between">
        <form
          onSubmit={handleSubmit}
          className="flex flex-col sm:flex-row gap-2.5 flex-1 max-w-2xl"
          role="search"
          aria-label="Search marketplace catalog"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              ref={inputRef}
              type="search"
              name="q"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Search costumes, props, eras, or gear..."
              className="pl-9 pr-14 focus-visible:border-slate-400 focus-visible:ring-4 focus-visible:ring-slate-900/[0.06]"
              aria-label="Search marketplace items"
            />
            {queryInput ? (
              <button
                type="button"
                onClick={() => {
                  setQueryInput('');
                  if (initialQuery) {
                    router.push(
                      buildMarketplaceHref({
                        category: activeCategory,
                        era: activeEra,
                        sort: activeSort,
                      }),
                    );
                  }
                }}
                aria-label="Clear search query"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              <kbd
                aria-hidden="true"
                className="hidden sm:inline-flex items-center justify-center absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground pointer-events-none"
              >
                /
              </kbd>
            )}
          </div>
          <Button type="submit">Search</Button>
        </form>

        <div className="flex items-center gap-2 shrink-0">
          <label
            htmlFor="marketplace-sort"
            className="text-xs font-medium text-muted-foreground whitespace-nowrap"
          >
            Sort by
          </label>
          <select
            id="marketplace-sort"
            value={activeSort}
            onChange={(e) =>
              handleSortChange(e.target.value as MarketplaceSort)
            }
            aria-label="Sort marketplace items"
            className="h-9 rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:border-slate-400 focus-visible:ring-4 focus-visible:ring-slate-900/[0.06]"
          >
            {MARKETPLACE_SORTS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Category & Era Quick Filters */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground mr-1">
            Category:
          </span>
          {MARKETPLACE_CATEGORIES.map(({ label, value }) => {
            const isActive = activeCategory === value;
            const href = buildMarketplaceHref({
              q: initialQuery || undefined,
              category: value,
              era: activeEra,
              sort: activeSort,
            });
            return (
              <Link key={label} href={href}>
                <Badge
                  variant={isActive ? 'default' : 'outline'}
                  className="sc-press cursor-pointer px-3 py-1 hover:bg-primary hover:text-primary-foreground"
                >
                  {label}
                </Badge>
              </Link>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground mr-1">
            Era / Style:
          </span>
          <Link
            href={buildMarketplaceHref({
              q: initialQuery || undefined,
              category: activeCategory,
              era: undefined,
              sort: activeSort,
            })}
          >
            <Badge
              variant={!activeEra ? 'secondary' : 'outline'}
              className="sc-press cursor-pointer px-3 py-1 hover:bg-secondary"
            >
              All Eras
            </Badge>
          </Link>
          {MARKETPLACE_ERAS.map(({ label, key }) => {
            const isActive = activeEra === key;
            const href = buildMarketplaceHref({
              q: initialQuery || undefined,
              category: activeCategory,
              era: isActive ? undefined : key,
              sort: activeSort,
            });
            return (
              <Link key={key} href={href}>
                <Badge
                  variant={isActive ? 'default' : 'outline'}
                  className="sc-press cursor-pointer px-3 py-1 hover:bg-primary hover:text-primary-foreground"
                >
                  {label}
                </Badge>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Result Count & Clear Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border text-sm text-muted-foreground">
        <div>
          {typeof resultCount === 'number' && typeof totalCount === 'number' ? (
            <span>
              Showing <strong className="text-foreground">{resultCount}</strong>{' '}
              of <strong className="text-foreground">{totalCount}</strong> items
              {initialQuery ? (
                <>
                  {' '}
                  for &ldquo;
                  <span className="font-medium text-foreground">
                    {initialQuery}
                  </span>
                  &rdquo;
                </>
              ) : null}
            </span>
          ) : null}
        </div>

        {hasActiveFilters && (
          <Link
            href="/marketplace"
            className="text-xs font-medium text-foreground underline underline-offset-2 hover:opacity-80"
          >
            Clear all filters
          </Link>
        )}
      </div>
    </div>
  );
}

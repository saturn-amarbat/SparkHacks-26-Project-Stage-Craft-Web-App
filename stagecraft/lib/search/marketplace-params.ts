import {
  normalizeCategoryFilter,
  type ProductCategoryName,
} from "@/lib/search/hybrid";

export const MARKETPLACE_CATEGORIES: ReadonlyArray<{
  label: string;
  value?: ProductCategoryName;
}> = [
  { label: "All" },
  { label: "Costumes", value: "Costume" },
  { label: "Props", value: "Prop" },
  { label: "Equipment", value: "Equipment" },
];

export interface ParsedMarketplaceFilters {
  q: string;
  category?: ProductCategoryName;
  hasActiveFilters: boolean;
}

function firstParam(
  value: string | string[] | undefined,
): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export function parseMarketplaceSearchParams(
  rawParams: Record<string, string | string[] | undefined>,
): ParsedMarketplaceFilters {
  const rawQuery = firstParam(rawParams.q) ?? "";
  const q = rawQuery.trim().slice(0, 200);
  const category = normalizeCategoryFilter(firstParam(rawParams.category));

  return {
    q,
    category,
    hasActiveFilters: Boolean(q || category),
  };
}

export function buildMarketplaceHref(filters: {
  q?: string;
  category?: ProductCategoryName;
}): string {
  const params = new URLSearchParams();
  const trimmedQ = filters.q?.trim();
  if (trimmedQ) {
    params.set("q", trimmedQ);
  }
  if (filters.category) {
    params.set("category", filters.category);
  }
  const qs = params.toString();
  return qs ? `/marketplace?${qs}` : "/marketplace";
}

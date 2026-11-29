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

export type MarketplaceSort = "featured" | "price_asc" | "price_desc";

export const MARKETPLACE_SORTS: ReadonlyArray<{
  label: string;
  value: MarketplaceSort;
}> = [
  { label: "Featured", value: "featured" },
  { label: "Price: Low to High", value: "price_asc" },
  { label: "Price: High to Low", value: "price_desc" },
];

export type MarketplaceEraKey =
  | "1920s"
  | "victorian"
  | "medieval"
  | "stage_tech";

export const MARKETPLACE_ERAS: ReadonlyArray<{
  label: string;
  key: MarketplaceEraKey;
  keywords: readonly string[];
}> = [
  {
    label: "1920s / Art Deco",
    key: "1920s",
    keywords: [
      "1920s",
      "art deco",
      "jazz age",
      "flapper",
      "gatsby",
      "cufflinks",
      "cigarette case",
    ],
  },
  {
    label: "Victorian / Period",
    key: "victorian",
    keywords: [
      "victorian",
      "edwardian",
      "regency",
      "1940s",
      "1950s",
      "1970s",
      "steampunk",
      "vintage",
      "retro",
      "gothic",
      "mourning",
    ],
  },
  {
    label: "Medieval / Fantasy",
    key: "medieval",
    keywords: [
      "medieval",
      "renaissance",
      "elizabethan",
      "knight",
      "armor",
      "doublet",
      "crown",
      "throne",
      "sword",
      "rapier",
      "broadsword",
      "dagger",
      "pirate",
      "roman",
      "toga",
      "scroll",
      "quill",
      "crystal ball",
      "skull",
      "yorick",
      "shakespeare",
    ],
  },
  {
    label: "Stage Tech",
    key: "stage_tech",
    keywords: [
      "dmx",
      "lighting",
      "light",
      "par can",
      "spotlight",
      "fresnel",
      "moving head",
      "fog",
      "haze",
      "microphone",
      "lavalier",
      "mixer",
      "speaker",
      "drapes",
      "backdrop",
    ],
  },
];

const VALID_ERAS = new Set<MarketplaceEraKey>(
  MARKETPLACE_ERAS.map((e) => e.key),
);

export function normalizeEraFilter(
  value?: string | null,
): MarketplaceEraKey | undefined {
  if (!value) return undefined;
  const trimmed = value.trim().toLowerCase() as MarketplaceEraKey;
  return VALID_ERAS.has(trimmed) ? trimmed : undefined;
}

export function normalizeSortFilter(value?: string | null): MarketplaceSort {
  if (!value) return "featured";
  const trimmed = value.trim().toLowerCase();
  if (trimmed === "price_asc" || trimmed === "price_desc") {
    return trimmed;
  }
  return "featured";
}

export function matchesMarketplaceEra(
  product: {
    name?: string | null;
    description?: string | null;
    category?: string | null;
    tags?: string[] | null;
  },
  era?: MarketplaceEraKey,
): boolean {
  if (!era) return true;
  if (era === "stage_tech" && product.category === "Equipment") {
    return true;
  }
  const eraDef = MARKETPLACE_ERAS.find((entry) => entry.key === era);
  if (!eraDef) return true;

  const haystack = [
    product.name ?? "",
    product.description ?? "",
    product.category ?? "",
    Array.isArray(product.tags) ? product.tags.join(" ") : "",
  ]
    .join(" ")
    .toLowerCase();

  return eraDef.keywords.some((kw) => haystack.includes(kw));
}

export function sortMarketplaceProducts<
  T extends { rental_price_per_day?: number | null },
>(products: T[], sort: MarketplaceSort = "featured"): T[] {
  const copy = [...products];
  if (sort === "price_asc") {
    return copy.sort(
      (a, b) =>
        Number(a.rental_price_per_day ?? 0) -
        Number(b.rental_price_per_day ?? 0),
    );
  }
  if (sort === "price_desc") {
    return copy.sort(
      (a, b) =>
        Number(b.rental_price_per_day ?? 0) -
        Number(a.rental_price_per_day ?? 0),
    );
  }
  return copy;
}

export interface ParsedMarketplaceFilters {
  q: string;
  category?: ProductCategoryName;
  era?: MarketplaceEraKey;
  sort: MarketplaceSort;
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
  const era = normalizeEraFilter(firstParam(rawParams.era));
  const sort = normalizeSortFilter(firstParam(rawParams.sort));

  return {
    q,
    category,
    era,
    sort,
    hasActiveFilters: Boolean(q || category || era || sort !== "featured"),
  };
}

export function buildMarketplaceHref(filters: {
  q?: string;
  category?: ProductCategoryName;
  era?: MarketplaceEraKey;
  sort?: MarketplaceSort;
}): string {
  const params = new URLSearchParams();
  const trimmedQ = filters.q?.trim();
  if (trimmedQ) {
    params.set("q", trimmedQ);
  }
  if (filters.category) {
    params.set("category", filters.category);
  }
  if (filters.era) {
    params.set("era", filters.era);
  }
  if (filters.sort && filters.sort !== "featured") {
    params.set("sort", filters.sort);
  }
  const qs = params.toString();
  return qs ? `/marketplace?${qs}` : "/marketplace";
}

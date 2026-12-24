import type { AppSupabaseClient } from "@/lib/ai/tools";
import {
  normalizeCategoryFilter,
  type ProductCategoryName,
} from "@/lib/search/hybrid";
import {
  matchesMarketplaceEra,
  normalizeEraFilter,
  normalizeSortFilter,
  sortMarketplaceProducts,
  type MarketplaceEraKey,
  type MarketplaceSort,
} from "@/lib/search/marketplace-params";

export const PRODUCT_COLUMNS =
  "id, name, description, category, tags, rental_price_per_day, purchase_price, image_url, owner_id, available, created_at, updated_at, profiles:public_profiles(full_name, avatar_url)";

export interface CatalogQueryFilters {
  category?: string;
  era?: MarketplaceEraKey;
  sort?: MarketplaceSort;
  limit?: number;
  searchQuery?: string;
}

function escapePostgrestIlikeTerm(term: string): string {
  return term
    .replace(/\\/g, "\\\\")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_")
    .replace(/[,()]/g, " ")
    .trim();
}

export async function queryCatalogProducts(
  supabase: Pick<AppSupabaseClient, "from">,
  filters?: CatalogQueryFilters,
) {
  try {
    const normalizedCategory: ProductCategoryName | undefined =
      normalizeCategoryFilter(filters?.category);
    const normalizedEra = normalizeEraFilter(filters?.era);
    const normalizedSort = normalizeSortFilter(filters?.sort);
    const cleanQuery = filters?.searchQuery?.trim().slice(0, 200) || "";
    const limit = Math.min(Math.max(filters?.limit ?? 100, 1), 100);
    const sqlLimit = normalizedEra || normalizedSort !== "featured" ? 100 : limit;

    const finalizeRows = <
      T extends {
        name?: string | null;
        description?: string | null;
        category?: string | null;
        tags?: string[] | null;
        rental_price_per_day?: number | null;
      },
    >(
      rows: T[] | null,
    ): T[] | null => {
      if (!rows) return null;
      const eraFiltered = normalizedEra
        ? rows.filter((item) => matchesMarketplaceEra(item, normalizedEra))
        : rows;
      const sorted = sortMarketplaceProducts(eraFiltered, normalizedSort);
      return sorted.slice(0, limit);
    };

    const buildBaseQuery = () => {
      let query = supabase
        .from("products")
        .select(PRODUCT_COLUMNS)
        .eq("available", true);

      if (normalizedCategory) {
        query = query.eq("category", normalizedCategory);
      }

      return query;
    };

    if (!cleanQuery) {
      const { data, error } = await buildBaseQuery()
        .order("created_at", { ascending: false })
        .limit(sqlLimit);

      if (error) {
        console.error("Error fetching products:", error);
        return { data: null, error: "Failed to fetch products" };
      }

      return { data: finalizeRows(data), error: null };
    }

    // Prefer weighted PostgreSQL Full-Text Search when search_tsv is available
    const { data: ftsData, error: ftsError } = await buildBaseQuery()
      .textSearch("search_tsv", cleanQuery, {
        type: "websearch",
        config: "english",
      })
      .order("created_at", { ascending: false })
      .limit(sqlLimit);

    if (!ftsError) {
      return { data: finalizeRows(ftsData), error: null };
    }

    const missingSearchTsv =
      ftsError.code === "42703" ||
      ftsError.message?.includes("search_tsv");

    if (!missingSearchTsv) {
      console.error("Error executing FTS product query:", ftsError);
      return { data: null, error: "Failed to fetch products" };
    }

    // Graceful fallback if 202611290001 migration has not been applied yet
    const escaped = escapePostgrestIlikeTerm(cleanQuery);
    if (!escaped) {
      const { data, error } = await buildBaseQuery()
        .order("created_at", { ascending: false })
        .limit(sqlLimit);
      return { data: finalizeRows(data), error: error ? "Failed to fetch products" : null };
    }

    const { data, error } = await buildBaseQuery()
      .or(`name.ilike.%${escaped}%,description.ilike.%${escaped}%`)
      .order("created_at", { ascending: false })
      .limit(sqlLimit);

    if (error) {
      console.error("Error fetching products (fallback):", error);
      return { data: null, error: "Failed to fetch products" };
    }

    return { data: finalizeRows(data), error: null };
  } catch (error) {
    console.error("Unexpected error:", error);
    return { data: null, error: "Failed to fetch products" };
  }
}

import type { AppSupabaseClient } from "@/lib/ai/tools";
import {
  normalizeCategoryFilter,
  type ProductCategoryName,
} from "@/lib/search/hybrid";

export interface CatalogQueryFilters {
  category?: string;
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
    const cleanQuery = filters?.searchQuery?.trim().slice(0, 200) || "";
    const limit = Math.min(Math.max(filters?.limit ?? 50, 1), 100);

    const buildBaseQuery = () => {
      let query = supabase
        .from("products")
        .select("*, profiles(full_name, avatar_url)")
        .eq("available", true);

      if (normalizedCategory) {
        query = query.eq("category", normalizedCategory);
      }

      return query;
    };

    if (!cleanQuery) {
      const { data, error } = await buildBaseQuery()
        .order("created_at", { ascending: false })
        .limit(limit);

      if (error) {
        console.error("Error fetching products:", error);
        return { data: null, error: error.message };
      }

      return { data, error: null };
    }

    // Prefer weighted PostgreSQL Full-Text Search when search_tsv is available
    const { data: ftsData, error: ftsError } = await buildBaseQuery()
      .textSearch("search_tsv", cleanQuery, {
        type: "websearch",
        config: "english",
      })
      .order("created_at", { ascending: false })
      .limit(limit);

    if (!ftsError) {
      return { data: ftsData, error: null };
    }

    const missingSearchTsv =
      ftsError.code === "42703" ||
      ftsError.message?.includes("search_tsv");

    if (!missingSearchTsv) {
      console.error("Error executing FTS product query:", ftsError);
      return { data: null, error: ftsError.message };
    }

    // Graceful fallback if 202611290001 migration has not been applied yet
    const escaped = escapePostgrestIlikeTerm(cleanQuery);
    if (!escaped) {
      const { data, error } = await buildBaseQuery()
        .order("created_at", { ascending: false })
        .limit(limit);
      return { data, error: error ? error.message : null };
    }

    const { data, error } = await buildBaseQuery()
      .or(`name.ilike.%${escaped}%,description.ilike.%${escaped}%`)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      console.error("Error fetching products (fallback):", error);
      return { data: null, error: error.message };
    }

    return { data, error: null };
  } catch (error) {
    console.error("Unexpected error fetching products:", error);
    return { data: null, error: "Failed to fetch products" };
  }
}

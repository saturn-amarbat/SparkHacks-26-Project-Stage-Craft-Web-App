import OpenAI from "openai";
import { z } from "zod";
import { isValidUuid, rentalOverlapFilters } from "@/lib/validation";
import type { createClient as createServerClient } from "@/lib/supabase/server";

export type AppSupabaseClient = Awaited<ReturnType<typeof createServerClient>>;

export interface CatalogProduct {
  id: string;
  name: string;
  description?: string;
  category?: string;
  rental_price_per_day?: number;
  purchase_price?: number;
  image_url?: string;
  available?: boolean;
  similarity?: number;
}

export interface SearchProductsParams {
  query: string;
  category?: "Costume" | "Prop" | "Equipment";
  matchThreshold?: number;
  limit?: number;
}

export interface SemanticSearchResult {
  success: boolean;
  products: CatalogProduct[];
  count: number;
  query?: string;
  category?: "Costume" | "Prop" | "Equipment";
  error?: string;
}

export interface CheckAvailabilityResult {
  success: boolean;
  available: boolean;
  conflictCount: number;
  nextAvailableAfter?: string | null;
  message?: string;
  error?: string;
}

export interface CreateCartBundleResult {
  success: boolean;
  itemsAdded: number;
  addedProductIds?: string[];
  rejectedProductIds?: string[];
  newItems?: number;
  updatedItems?: number;
  message?: string;
  error?: string;
}

const SearchParamsSchema = z.object({
  query: z.string().trim().min(1, "Search query cannot be empty").max(500),
  category: z.enum(["Costume", "Prop", "Equipment"]).optional(),
  matchThreshold: z.number().min(0).max(1).default(0.7),
  limit: z.number().int().min(1).max(20).default(5),
});

function createDefaultEmbeddingGenerator() {
  return async (text: string): Promise<number[]> => {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error("Missing OPENAI_API_KEY in environment");
    }
    const openai = new OpenAI({ apiKey });
    const response = await openai.embeddings.create({
      model: "text-embedding-3-small",
      input: text,
    });
    return response.data[0].embedding;
  };
}

/**
 * Hydrate authoritative product rows from Supabase for previously shown product IDs.
 * Enforces RLS via the caller's authenticated SSR Supabase client.
 */
export async function hydrateCatalogProducts(
  supabase: Pick<AppSupabaseClient, "from">,
  productIds: string[],
): Promise<CatalogProduct[]> {
  const validIds = [...new Set(productIds.filter((id) => isValidUuid(id)))].slice(
    0,
    20,
  );
  if (validIds.length === 0) return [];

  const { data, error } = await supabase
    .from("products")
    .select(
      "id, name, description, category, rental_price_per_day, purchase_price, image_url, available",
    )
    .in("id", validIds);

  if (error || !Array.isArray(data)) {
    console.error("Error hydrating catalog products:", error);
    return [];
  }

  const byId = new Map<string, CatalogProduct>();
  for (const row of data) {
    if (row && typeof row.id === "string") {
      byId.set(row.id, row as CatalogProduct);
    }
  }

  return validIds
    .map((id) => byId.get(id))
    .filter((item): item is CatalogProduct => Boolean(item));
}

/**
 * Semantic search for products using vector similarity via user-scoped Supabase client.
 */
export async function inventorySemanticSearch(
  supabase: Pick<AppSupabaseClient, "rpc">,
  query: string,
  category?: "Costume" | "Prop" | "Equipment",
  matchThreshold: number = 0.7,
  limit: number = 5,
  generateQueryEmbedding: (text: string) => Promise<number[]> = createDefaultEmbeddingGenerator(),
): Promise<SemanticSearchResult> {
  try {
    const parsed = SearchParamsSchema.safeParse({
      query,
      category,
      matchThreshold,
      limit,
    });
    if (!parsed.success) {
      return {
        success: false,
        products: [] as CatalogProduct[],
        count: 0,
        error: parsed.error.issues[0]?.message || "Invalid search parameters",
      };
    }

    const params = parsed.data;
    const queryEmbedding = await generateQueryEmbedding(params.query);

    const { data, error } = await supabase.rpc("match_products", {
      query_embedding: queryEmbedding,
      match_threshold: params.matchThreshold,
      match_count: params.category ? params.limit * 3 : params.limit,
    });

    if (error) {
      console.error("Error in semantic search:", error);
      return {
        success: false,
        products: [] as CatalogProduct[],
        count: 0,
        error: error.message,
      };
    }

    const rows = Array.isArray(data) ? (data as CatalogProduct[]) : [];
    const filtered = params.category
      ? rows.filter((p) => p.category === params.category)
      : rows;
    const results = filtered.slice(0, params.limit);

    return {
      success: true,
      products: results,
      count: results.length,
      query: params.query,
      category: params.category,
    };
  } catch (error) {
    console.error("Error in inventorySemanticSearch:", error);
    const message =
      error instanceof Error ? error.message : "Failed to search inventory";
    return {
      success: false,
      products: [] as CatalogProduct[],
      count: 0,
      error: message,
    };
  }
}

/**
 * Check if a product is available for rental during specific dates.
 * Uses the privacy-preserving `check_product_availability` RPC so cross-user
 * rental conflicts are detected under RLS without exposing renter/owner PII.
 */
export async function checkProductAvailability(
  supabase: Pick<AppSupabaseClient, "from" | "rpc">,
  productId: string,
  startDate: string,
  endDate: string,
): Promise<CheckAvailabilityResult> {
  if (!isValidUuid(productId)) {
    return {
      success: false,
      available: false,
      conflictCount: 0,
      error: "Invalid product ID format",
    };
  }

  try {
    rentalOverlapFilters(startDate, endDate);
  } catch (error) {
    return {
      success: false,
      available: false,
      conflictCount: 0,
      error:
        error instanceof Error ? error.message : "Invalid rental date range",
    };
  }

  try {
    const { data: product, error: productError } = await supabase
      .from("products")
      .select("id, name, available")
      .eq("id", productId)
      .maybeSingle();

    if (productError) {
      console.error("Error checking product status:", productError);
      return {
        success: false,
        available: false,
        conflictCount: 0,
        error: productError.message,
      };
    }

    if (!product) {
      return {
        success: false,
        available: false,
        conflictCount: 0,
        error: "Product not found",
      };
    }

    if (product.available === false) {
      return {
        success: true,
        available: false,
        conflictCount: 0,
        message: "Item is currently marked unavailable in the catalog.",
      };
    }

    const { data: rpcData, error: rpcError } = await supabase.rpc(
      "check_product_availability",
      {
        p_product_id: productId,
        p_start_date: startDate,
        p_end_date: endDate,
      },
    );

    if (rpcError) {
      console.error("Error checking availability via RPC:", rpcError);
      const rpcMissing =
        rpcError.code === "PGRST202" ||
        rpcError.code === "42883" ||
        rpcError.message?.includes("check_product_availability");
      return {
        success: false,
        available: false,
        conflictCount: 0,
        error: rpcMissing
          ? "Database availability RPC (check_product_availability) is not configured."
          : rpcError.message,
      };
    }

    const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;
    if (!row || typeof row.available !== "boolean") {
      return {
        success: false,
        available: false,
        conflictCount: 0,
        error: "Unexpected availability check response",
      };
    }

    const conflictCount =
      typeof row.conflict_count === "number" ? row.conflict_count : 0;
    const nextAvailableAfter =
      typeof row.next_available_after === "string"
        ? row.next_available_after
        : null;

    return {
      success: true,
      available: row.available,
      conflictCount,
      nextAvailableAfter,
      message: row.available
        ? "Item is available for your dates."
        : `Item unavailable ${startDate} to ${endDate}.${
            nextAvailableAfter ? ` Next available: ${nextAvailableAfter}.` : ""
          }`,
    };
  } catch (error) {
    console.error("Error in checkProductAvailability:", error);
    return {
      success: false,
      available: false,
      conflictCount: 0,
      error: "Failed to check availability",
    };
  }
}

/**
 * Add multiple verified catalog items to the authenticated user's cart under RLS.
 */
export async function createCartBundle(
  supabase: Pick<AppSupabaseClient, "from">,
  user: {
    id: string;
    email?: string | null;
    full_name?: string | null;
    avatar_url?: string | null;
  },
  productIds: string[],
  rentalDates?: { start: string; end: string },
): Promise<CreateCartBundleResult> {
  try {
    if (!user?.id || !isValidUuid(user.id)) {
      return {
        success: false,
        error: "User not authenticated",
        itemsAdded: 0,
      };
    }

    if (!user.email) {
      return {
        success: false,
        error: "User profile is missing an email address",
        itemsAdded: 0,
      };
    }

    if (rentalDates) {
      try {
        rentalOverlapFilters(rentalDates.start, rentalDates.end);
      } catch (error) {
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : "Invalid rental date range",
          itemsAdded: 0,
        };
      }
    }

    const uniqueProductIds = [
      ...new Set((productIds || []).filter((id) => isValidUuid(id))),
    ];
    if (uniqueProductIds.length === 0) {
      return {
        success: false,
        error: "No valid products specified",
        itemsAdded: 0,
      };
    }

    const { data: catalogProducts, error: productsError } = await supabase
      .from("products")
      .select("id, name, available")
      .in("id", uniqueProductIds);

    if (productsError) {
      console.error("Error verifying products for cart bundle:", productsError);
      return {
        success: false,
        error: productsError.message,
        itemsAdded: 0,
      };
    }

    const availableIdSet = new Set(
      (catalogProducts || [])
        .filter((p) => p && typeof p.id === "string" && p.available === true)
        .map((p) => p.id as string),
    );
    const validAvailableIds = uniqueProductIds.filter((id) =>
      availableIdSet.has(id),
    );
    const rejectedProductIds = uniqueProductIds.filter(
      (id) => !availableIdSet.has(id),
    );

    if (validAvailableIds.length === 0) {
      return {
        success: false,
        error:
          "Requested product(s) do not exist or are currently unavailable.",
        itemsAdded: 0,
        rejectedProductIds,
      };
    }

    const { data: existingProfile, error: profileError } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      console.error("Error checking profile:", profileError);
      return {
        success: false,
        error: profileError.message,
        itemsAdded: 0,
      };
    }

    if (!existingProfile) {
      const { error: insertProfileError } = await supabase
        .from("profiles")
        .insert({
          id: user.id,
          email: user.email,
          full_name: user.full_name || null,
          avatar_url: user.avatar_url || null,
        });

      if (insertProfileError) {
        console.error("Error creating profile:", insertProfileError);
        return {
          success: false,
          error: insertProfileError.message,
          itemsAdded: 0,
        };
      }
    }

    const { data: existingItems, error: existingItemsError } = await supabase
      .from("cart_items")
      .select("product_id, id, quantity")
      .eq("user_id", user.id)
      .in("product_id", validAvailableIds);

    if (existingItemsError) {
      console.error("Error fetching existing cart items:", existingItemsError);
      return {
        success: false,
        error: existingItemsError.message,
        itemsAdded: 0,
      };
    }

    const existingByProduct = new Map<
      string,
      { id: string; quantity: number }
    >();
    for (const item of existingItems || []) {
      if (
        item &&
        typeof item.product_id === "string" &&
        !existingByProduct.has(item.product_id)
      ) {
        existingByProduct.set(item.product_id, {
          id: item.id,
          quantity: item.quantity,
        });
      }
    }

    const itemsToInsert: Array<{
      user_id: string;
      product_id: string;
      quantity: number;
      rental_start_date?: string;
      rental_end_date?: string;
    }> = [];
    const itemsToUpdate: Array<{ id: string; quantity: number }> = [];

    for (const productId of validAvailableIds) {
      const existingItem = existingByProduct.get(productId);
      if (existingItem) {
        itemsToUpdate.push({
          id: existingItem.id,
          quantity: existingItem.quantity + 1,
        });
      } else {
        itemsToInsert.push({
          user_id: user.id,
          product_id: productId,
          quantity: 1,
          ...(rentalDates && {
            rental_start_date: rentalDates.start,
            rental_end_date: rentalDates.end,
          }),
        });
      }
    }

    if (itemsToInsert.length > 0) {
      const { error: insertError } = await supabase
        .from("cart_items")
        .insert(itemsToInsert);

      if (insertError) {
        console.error("Error inserting cart items:", insertError);
        return {
          success: false,
          error: insertError.message,
          itemsAdded: 0,
        };
      }
    }

    for (const item of itemsToUpdate) {
      const { error: updateError } = await supabase
        .from("cart_items")
        .update({
          quantity: item.quantity,
          ...(rentalDates && {
            rental_start_date: rentalDates.start,
            rental_end_date: rentalDates.end,
          }),
        })
        .eq("id", item.id)
        .eq("user_id", user.id);

      if (updateError) {
        console.error("Error updating cart item:", updateError);
        return {
          success: false,
          error: updateError.message,
          itemsAdded: itemsToInsert.length,
        };
      }
    }

    const totalItemsAffected = itemsToInsert.length + itemsToUpdate.length;

    return {
      success: true,
      itemsAdded: totalItemsAffected,
      addedProductIds: validAvailableIds,
      ...(rejectedProductIds.length > 0 && { rejectedProductIds }),
      message: `Added ${totalItemsAffected} item(s) to your cart`,
      newItems: itemsToInsert.length,
      updatedItems: itemsToUpdate.length,
    };
  } catch (error) {
    console.error("Error in createCartBundle:", error);
    return {
      success: false,
      error: "Failed to add items to cart",
      itemsAdded: 0,
    };
  }
}

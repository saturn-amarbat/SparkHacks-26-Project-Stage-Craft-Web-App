import {
  DEMO_SESSION_COOKIE,
  hasConfiguredDemoAccount,
  isDemoFixturesEnabled,
} from "@/lib/demo/config";
import type {
  ChatCompletionParams,
  ChatCompletionResult,
  ChatHandlerDeps,
} from "@/lib/ai/chat-handler";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { CartActionResult } from "@/lib/cart-service";
import {
  calculateCartTotals,
  calculateLineItemTotal,
  calculateRentalDays,
} from "@/lib/pricing";
import type {
  ReservationSummary,
  SubmitReservationResult,
} from "@/lib/reservation-service";
import { FIXTURE_CATALOG } from "@/lib/search/eval";
import {
  normalizeCategoryFilter,
  scoreLexicalMatch,
  tokenizeSearchTerms,
} from "@/lib/search/hybrid";
import {
  matchesMarketplaceEra,
  normalizeEraFilter,
  normalizeSortFilter,
  sortMarketplaceProducts,
  type MarketplaceEraKey,
  type MarketplaceSort,
} from "@/lib/search/marketplace-params";
import { isValidUuid, rentalOverlapFilters } from "@/lib/validation";

export {
  DEMO_SESSION_COOKIE,
  hasConfiguredDemoAccount,
  isDemoFixturesEnabled,
};
export const DEMO_FIXTURE_USER_ID = "00000000-0000-4000-8000-00000000de30";

export const DEMO_PROFILE = {
  id: DEMO_FIXTURE_USER_ID,
  email: "demo@stagecraft.local",
  full_name: "Demo Stage Manager",
  avatar_url: null as string | null,
  bio: "Theatrical production manager exploring costumes, props, and audio/lighting gear.",
  role: "both",
  created_at: "2026-11-29T00:00:00.000Z",
};

interface FixtureCartRow {
  id: string;
  user_id: string;
  product_id: string;
  quantity: number;
  rental_start_date?: string;
  rental_end_date?: string;
  created_at: string;
}

interface FixtureRentalRow {
  id: string;
  product_id: string;
  renter_id: string;
  owner_id: string;
  start_date: string;
  end_date: string;
  total_price: number;
  status: string;
  created_at: string;
  products: {
    id: string;
    name: string;
    image_url: string;
    category: string;
  };
}

interface FixtureGigRow {
  id: string;
  title: string;
  description: string;
  production_type: string;
  role_name?: string;
  location: string;
  audition_date?: string;
  performance_dates?: string;
  posted_by: string;
  created_at: string;
  profiles: {
    full_name: string;
    avatar_url: string | null;
  };
}

interface FixtureState {
  cartItems: FixtureCartRow[];
  orders: ReservationSummary[];
  rentals: FixtureRentalRow[];
  gigs: FixtureGigRow[];
}

function createInitialGigs(): FixtureGigRow[] {
  return [
    {
      id: "20000000-0000-4000-8000-000000000001",
      title: "Seeking Hamlet for Modern-Dress 1920s Production",
      description:
        "Chicago repertory theater casting lead Hamlet for an 8-week Jazz Age adaptation set in 1920s New York.",
      production_type: "Theater",
      role_name: "Hamlet",
      location: "Chicago, IL",
      audition_date: "2027-01-18",
      performance_dates: "March – May 2027",
      posted_by: DEMO_FIXTURE_USER_ID,
      created_at: "2026-11-28T12:00:00.000Z",
      profiles: { full_name: "Lakefront Repertory", avatar_url: null },
    },
    {
      id: "20000000-0000-4000-8000-000000000002",
      title: "Lighting & DMX Technician — Gothic Drama",
      description:
        "Seeking lighting operator for a 4-week Victorian gothic stage production with moving heads and atmospheric haze.",
      production_type: "Theater",
      role_name: "Lighting Technician",
      location: "Evanston, IL",
      audition_date: "2027-02-02",
      performance_dates: "February – March 2027",
      posted_by: DEMO_FIXTURE_USER_ID,
      created_at: "2026-11-27T15:00:00.000Z",
      profiles: { full_name: "Northshore Stage", avatar_url: null },
    },
  ];
}

const globalForDemo: typeof globalThis & {
  __stagecraftDemoState?: FixtureState;
} = globalThis;

function getDemoState(): FixtureState {
  if (!globalForDemo.__stagecraftDemoState) {
    globalForDemo.__stagecraftDemoState = {
      cartItems: [],
      orders: [],
      rentals: [],
      gigs: createInitialGigs(),
    };
  }
  return globalForDemo.__stagecraftDemoState;
}

export function resetDemoFixtureState(): void {
  globalForDemo.__stagecraftDemoState = {
    cartItems: [],
    orders: [],
    rentals: [],
    gigs: createInitialGigs(),
  };
}

function getCatalogProduct(id: string) {
  return FIXTURE_CATALOG.find((item) => item.id === id);
}

function fixtureProductDto(item: (typeof FIXTURE_CATALOG)[number]) {
  return {
    id: item.id, name: item.name, description: item.description ?? "",
    category: item.category ?? "Prop", tags: item.tags ?? [],
    rental_price_per_day: item.rental_price_per_day ?? 25,
    purchase_price: item.purchase_price,
    image_url: item.image_url ?? "/product-placeholder.svg",
    available: item.available ?? true,
    profiles: { full_name: "StageCraft Fixture Vault", avatar_url: null },
  };
}

export function fixtureQueryProducts(filters?: {
  category?: string;
  era?: MarketplaceEraKey;
  sort?: MarketplaceSort;
  limit?: number;
  searchQuery?: string;
}) {
  const category = normalizeCategoryFilter(filters?.category);
  const era = normalizeEraFilter(filters?.era);
  const sort = normalizeSortFilter(filters?.sort);
  const query = filters?.searchQuery?.trim() || "";
  const limit = Math.min(Math.max(filters?.limit ?? 100, 1), 100);

  let items = FIXTURE_CATALOG.filter(
    (item) =>
      item.available !== false &&
      (!category || item.category === category) &&
      (!era || matchesMarketplaceEra(item, era)),
  );

  if (query) {
    items = items
      .map((item) => ({ item, score: scoreLexicalMatch(item, query) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.item);
  }

  items = sortMarketplaceProducts(items, sort);

  const data = items.slice(0, limit).map(fixtureProductDto);
  return { data, error: null };
}

export function fixtureGetCatalogCount(): number {
  return FIXTURE_CATALOG.filter((item) => item.available !== false).length;
}

export function fixtureGetProductById(id: string) {
  const item = getCatalogProduct(id);
  if (!item) return { data: null, error: "Product not found" };
  return {
    data: fixtureProductDto(item),
    error: null,
  };
}

export function fixtureGetCartItems(): {
  data: Array<
    FixtureCartRow & {
      products?: {
        id: string;
        name: string;
        description: string;
        category: string;
        rental_price_per_day: number;
        purchase_price?: number;
        image_url: string;
        available: boolean;
      };
    }
  > | null;
  error: string | null;
  needsAuth?: boolean;
} {
  const state = getDemoState();
  const data = state.cartItems
    .slice()
    .reverse()
    .map((row) => {
      const product = getCatalogProduct(row.product_id);
      return {
        ...row,
        products: product
          ? {
              id: product.id,
              name: product.name,
              description: product.description || "",
              category: product.category || "Prop",
              rental_price_per_day: product.rental_price_per_day ?? 25,
              purchase_price: product.purchase_price,
              image_url: product.image_url || "/product-placeholder.svg",
              available: product.available !== false,
            }
          : undefined,
      };
    });
  return { data, error: null };
}

export function fixtureAddToCart(
  productId: string,
  dates?: { start: string; end: string },
): CartActionResult {
  if (!isValidUuid(productId)) {
    return { success: false, error: "Invalid product ID" };
  }
  if (dates) {
    try {
      rentalOverlapFilters(dates.start, dates.end);
    } catch (error) {
      return {
        success: false,
        error:
          error instanceof Error ? error.message : "Invalid rental date range",
      };
    }
  }
  const product = getCatalogProduct(productId);
  if (!product || product.available === false) {
    return { success: false, error: "Product not found or unavailable" };
  }

  const state = getDemoState();
  const existing = state.cartItems.find((c) => c.product_id === productId);
  if (existing) {
    if (existing.quantity >= 50) {
      return { success: false, error: "Maximum quantity of 50 reached" };
    }
    existing.quantity += 1;
    if (dates) {
      existing.rental_start_date = dates.start;
      existing.rental_end_date = dates.end;
    }
  } else {
    state.cartItems.push({
      id: globalThis.crypto.randomUUID(),
      user_id: DEMO_FIXTURE_USER_ID,
      product_id: productId,
      quantity: 1,
      ...(dates && {
        rental_start_date: dates.start,
        rental_end_date: dates.end,
      }),
      created_at: new Date().toISOString(),
    });
  }
  return { success: true };
}

export function fixtureRemoveFromCart(cartItemId: string): CartActionResult {
  const state = getDemoState();
  state.cartItems = state.cartItems.filter((item) => item.id !== cartItemId);
  return { success: true };
}

export function fixtureUpdateCartQuantity(
  cartItemId: string,
  quantity: number,
): CartActionResult {
  if (!Number.isInteger(quantity)) {
    return { success: false, error: "Quantity must be a whole number" };
  }
  if (quantity < 1) {
    return fixtureRemoveFromCart(cartItemId);
  }
  if (quantity > 50) {
    return { success: false, error: "Quantity cannot exceed 50" };
  }
  const state = getDemoState();
  const target = state.cartItems.find((item) => item.id === cartItemId);
  if (target) {
    target.quantity = quantity;
  }
  return { success: true };
}

export function fixtureClearCart(): CartActionResult {
  getDemoState().cartItems = [];
  return { success: true };
}

export function fixtureCheckAvailability(
  productId: string,
  startDate: string,
  endDate: string,
) {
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
  const product = getCatalogProduct(productId);
  if (!product || product.available === false) {
    return {
      success: false,
      available: false,
      conflictCount: 0,
      error: "Product not found or unavailable",
    };
  }

  const state = getDemoState();
  const conflicts = state.rentals.filter(
    (r) =>
      r.product_id === productId &&
      ["pending", "confirmed", "active"].includes(r.status) &&
      r.start_date <= endDate &&
      r.end_date >= startDate,
  );
  return {
    success: true,
    available: conflicts.length === 0,
    conflictCount: conflicts.length,
    nextAvailableAfter: null,
    message:
      conflicts.length === 0
        ? "Item is available for your dates."
        : `Item unavailable ${startDate} to ${endDate}.`,
  };
}

function recordRental(productId: string, start: string, end: string, lineTotal: number) {
  const product = getCatalogProduct(productId);
  getDemoState().rentals.unshift({
    id: globalThis.crypto.randomUUID(),
    product_id: productId,
    renter_id: DEMO_FIXTURE_USER_ID,
    owner_id: "00000000-0000-4000-8000-000000000999",
    start_date: start,
    end_date: end,
    total_price: lineTotal,
    status: "pending",
    created_at: new Date().toISOString(),
    products: {
      id: productId,
      name: product?.name || "Catalog Item",
      image_url: product?.image_url || "/product-placeholder.svg",
      category: product?.category || "Prop",
    },
  });
}

export function fixtureCreateRental(productId: string, start: string, end: string) {
  const check = fixtureCheckAvailability(productId, start, end);
  if (!check.available) {
    return { success: false, conflict: check.conflictCount > 0,
      error: check.error || "Product not available for these dates" };
  }
  const totalPrice = calculateLineItemTotal(
    getCatalogProduct(productId)?.rental_price_per_day ?? 25, 1, start, end,
  );
  recordRental(productId, start, end, totalPrice);
  return { success: true, totalPrice };
}

export function fixtureSubmitReservation(defaultDates?: {
  start: string;
  end: string;
}): SubmitReservationResult {
  const state = getDemoState();
  if (state.cartItems.length === 0) {
    return { success: false, error: "Your cart is empty." };
  }

  const todayUtc = new Date().toISOString().slice(0, 10);
  const defStart = defaultDates?.start ?? todayUtc;
  const defEnd = defaultDates?.end ?? todayUtc;

  const pricedItems = state.cartItems.map((ci) => {
    const product = getCatalogProduct(ci.product_id);
    return {
      ci,
      product,
      start: ci.rental_start_date || defStart,
      end: ci.rental_end_date || defEnd,
    };
  });

  for (const entry of pricedItems) {
    if (!entry.product || entry.product.available === false) {
      return {
        success: false,
        error: `Product "${entry.product?.name || entry.ci.product_id}" is unavailable.`,
      };
    }
    const avail = fixtureCheckAvailability(
      entry.ci.product_id,
      entry.start,
      entry.end,
    );
    if (!avail.available) {
      return {
        success: false,
        conflict: true,
        error: `"${entry.product.name}" is already reserved for overlapping dates (${entry.start} to ${entry.end}).`,
      };
    }
  }

  const totals = calculateCartTotals(
    pricedItems.map((e) => ({
      quantity: e.ci.quantity,
      rental_start_date: e.start,
      rental_end_date: e.end,
      products: {
        rental_price_per_day: e.product?.rental_price_per_day ?? 25,
      },
    })),
  );

  const orderId = globalThis.crypto.randomUUID();
  const nowIso = new Date().toISOString();

  const orderItems = pricedItems.map((e) => {
    const rate = e.product?.rental_price_per_day ?? 25;
    const days = calculateRentalDays(e.start, e.end);
    const unitPrice = calculateLineItemTotal(rate, 1, e.start, e.end);
    const lineTotal = calculateLineItemTotal(
      rate,
      e.ci.quantity,
      e.start,
      e.end,
    );

    recordRental(e.ci.product_id, e.start, e.end, lineTotal);

    return {
      id: globalThis.crypto.randomUUID(),
      order_id: orderId,
      product_id: e.ci.product_id,
      quantity: e.ci.quantity,
      price_per_item: unitPrice,
      is_rental: true,
      rental_start_date: e.start,
      rental_end_date: e.end,
      products: {
        id: e.ci.product_id,
        name: e.product?.name || "Catalog Item",
        category: e.product?.category || "Prop",
        image_url: e.product?.image_url || "/product-placeholder.svg",
        rental_price_per_day: rate,
      },
      days,
    };
  });

  state.orders.unshift({
    id: orderId,
    buyer_id: DEMO_FIXTURE_USER_ID,
    total_amount: totals.estimatedTotal,
    status: "pending",
    created_at: nowIso,
    order_items: orderItems,
  });

  state.cartItems = [];

  return {
    success: true,
    orderId,
    subtotal: totals.subtotal,
    estimatedTax: totals.estimatedTax,
    totalAmount: totals.estimatedTotal,
    itemCount: orderItems.reduce((sum, item) => sum + item.quantity, 0),
    status: "pending",
  };
}

export function fixtureGetReservationById(orderId?: string | null) {
  const state = getDemoState();
  const order = orderId
    ? state.orders.find((o) => o.id === orderId)
    : state.orders[0];
  if (!order) {
    return { data: null, error: "Reservation not found." };
  }
  return { data: order };
}

export function fixtureGetUserRentals() {
  return { data: getDemoState().rentals, error: null };
}

export function fixtureGetUserProfile() {
  return { data: DEMO_PROFILE, error: null };
}

export function fixtureGetGigs() {
  return { data: getDemoState().gigs, error: null };
}

export function fixtureCreateGig(input: {
  title: string;
  description: string;
  production_type: string;
  location: string;
  role_name?: string;
  audition_date?: string | null;
  performance_dates?: string | null;
}): { success: boolean; error?: string } {
  const gig: FixtureGigRow = {
    id: globalThis.crypto.randomUUID(),
    title: input.title,
    description: input.description,
    production_type: input.production_type,
    role_name: input.role_name,
    location: input.location,
    audition_date: input.audition_date || undefined,
    performance_dates: input.performance_dates || undefined,
    posted_by: DEMO_FIXTURE_USER_ID,
    created_at: new Date().toISOString(),
    profiles: {
      full_name: DEMO_PROFILE.full_name,
      avatar_url: null,
    },
  };
  getDemoState().gigs.unshift(gig);
  return { success: true };
}

export function createFixtureChatDeps(isAuthenticated: boolean): ChatHandlerDeps {
  // One dependency set per request. Keep hydrated data independent of prompt formatting.
  let shownItems: Array<{ id: string; name: string }> = [];
  return {
    hasGeminiKey: () => true,
    createSupabaseClient: async () => {
      const client = createClient<Database>("https://fixture.invalid", "fixture", {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { fetch: async () => { throw new Error("Unexpected fixture network access"); } },
      });
      return {
        from: client.from.bind(client),
        rpc: client.rpc.bind(client),
        auth: {
          getUser: async () => ({
            data: { user: isAuthenticated ? {
              id: DEMO_FIXTURE_USER_ID, email: DEMO_PROFILE.email,
              user_metadata: { full_name: DEMO_PROFILE.full_name },
            } : null },
          }),
        },
      };
    },
    hydrateProducts: async (_supabase, ids) => {
      const products = ids.map(getCatalogProduct)
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .map(fixtureProductDto);
      shownItems = products;
      return products;
    },
    searchInventory: async (_supabase, query, category, _threshold, limit = 5) => {
      const cat = normalizeCategoryFilter(category);
      const scored = FIXTURE_CATALOG.filter(
        (item) => item.available !== false && (!cat || item.category === cat),
      )
        .map((item) => ({
          ...fixtureProductDto(item),
          lexicalScore: scoreLexicalMatch(item, query),
        }))
        .filter((item) => item.lexicalScore > 0)
        .sort((a, b) => b.lexicalScore - a.lexicalScore)
        .slice(0, limit);

      return {
        success: true,
        products: scored,
        count: scored.length,
        query,
        category: cat,
        searchMode: "lexical_fallback",
      };
    },
    checkAvailability: async (_supabase, productId, startDate, endDate) =>
      fixtureCheckAvailability(productId, startDate, endDate),
    addCartBundle: async (_supabase, _user, productIds, rentalDates) => {
      let added = 0;
      const addedProductIds: string[] = [];
      for (const id of productIds) {
        const res = fixtureAddToCart(id, rentalDates);
        if (res.success) {
          added += 1;
          addedProductIds.push(id);
        }
      }
      return {
        success: added > 0,
        itemsAdded: added,
        addedProductIds,
        message: `Added ${added} item(s) to your cart`,
      };
    },
    createChatCompletion: async (
      params: ChatCompletionParams,
    ): Promise<ChatCompletionResult> => {
      const hasToolResponse = params.messages.some((m) => m.role === "tool");
      if (hasToolResponse) {
        const lastToolMsg = [...params.messages]
          .reverse()
          .find((m) => m.role === "tool");
        const parsed =
          lastToolMsg && typeof lastToolMsg.content === "string"
            ? (JSON.parse(lastToolMsg.content) as Record<string, unknown>)
            : {};

        if (Array.isArray(parsed.products)) {
          const names = (parsed.products as Array<{ name?: string }>)
            .map((p) => p.name)
            .filter(Boolean);
          return {
            choices: [
              {
                message: {
                  role: "assistant",
                  content:
                    names.length > 0
                      ? `Here are the matching items from our catalog: ${names.join(", ")}. Tell me which item(s) you'd like to add to your cart.`
                      : "I couldn't find any matching items in the fixture catalog. Try another era or item type.",
                  refusal: null,
                },
              },
            ],
            usage: { prompt_tokens: 120, completion_tokens: 45 },
          };
        }

        if (typeof parsed.itemsAdded === "number" && parsed.itemsAdded > 0) {
          return {
            choices: [
              {
                message: {
                  role: "assistant",
                  content:
                    "Added the requested item(s) to your cart. Open your cart whenever you're ready to submit a reservation request.",
                  refusal: null,
                },
              },
            ],
            usage: { prompt_tokens: 110, completion_tokens: 30 },
          };
        }

        return {
          choices: [
            {
              message: {
                role: "assistant",
                content:
                  typeof parsed.message === "string"
                    ? parsed.message
                    : typeof parsed.error === "string"
                      ? parsed.error
                      : "Here is what I found.",
                refusal: null,
              },
            },
          ],
          usage: { prompt_tokens: 90, completion_tokens: 25 },
        };
      }

      const lastUserMsg = [...params.messages]
        .reverse()
        .find((m) => m.role === "user");
      const userText =
        lastUserMsg && typeof lastUserMsg.content === "string"
          ? lastUserMsg.content
          : "";
      const lower = userText.toLowerCase();

      const wantsAdd = /\b(add|put|cart|bag)\b/i.test(lower);
      if (wantsAdd && shownItems.length > 0) {
        const userTokens = new Set(tokenizeSearchTerms(userText));
        const matched = shownItems.filter((item) => {
          const itemTokens = tokenizeSearchTerms(item.name);
          return itemTokens.some((t) => userTokens.has(t));
        });

        const selected =
          matched.length > 0
            ? matched
            : /\b(all|both|everything)\b/i.test(lower)
              ? shownItems
              : [];

        if (selected.length === 0) {
          return {
            choices: [
              {
                message: {
                  role: "assistant",
                  content: `Which item would you like me to add? Options: ${shownItems.map((i) => i.name).join(", ")}.`,
                  refusal: null,
                },
              },
            ],
            usage: { prompt_tokens: 100, completion_tokens: 28 },
          };
        }

        return {
          choices: [
            {
              message: {
                role: "assistant",
                content: null,
                refusal: null,
                tool_calls: [
                  {
                    id: `demo_cart_${globalThis.crypto.randomUUID().slice(0, 8)}`,
                    type: "function",
                    function: {
                      name: "create_cart_bundle",
                      arguments: JSON.stringify({
                        product_ids: selected.map((s) => s.id),
                      }),
                    },
                  },
                ],
              },
            },
          ],
          usage: { prompt_tokens: 115, completion_tokens: 25 },
        };
      }

      return {
        choices: [
          {
            message: {
              role: "assistant",
              content: null,
              refusal: null,
              tool_calls: [
                {
                  id: `demo_search_${globalThis.crypto.randomUUID().slice(0, 8)}`,
                  type: "function",
                  function: {
                    name: "inventory_semantic_search",
                    arguments: JSON.stringify({ query: userText, limit: 5 }),
                  },
                },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 100, completion_tokens: 20 },
      };
    },
  };
}

import { mockClient } from './mock-client';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkProductAvailability,
  createCartBundle,
} from '../lib/ai/tools';
import {
  addToCartForUser,
  MAX_CART_ITEM_QUANTITY,
  updateCartItemQuantityForUser,
} from '../lib/cart-service';
import { createRentalForUser } from '../lib/rentals-service';

const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TUXEDO_ID = '11111111-1111-4111-8111-111111111111';
const SKULL_ID = '22222222-2222-4222-8222-222222222222';
const UNAVAILABLE_ID = '33333333-3333-4333-8333-333333333333';
const CART_ITEM_ID = '44444444-4444-4444-8444-444444444444';
const OWNER_ID = '55555555-5555-4555-8555-555555555555';

type QueryRecord = Record<string, unknown>;

interface MockSupabaseConfig {
  products?: QueryRecord[];
  profiles?: QueryRecord[];
  cartItems?: QueryRecord[];
  rpcResponses?: Record<
    string,
    { data: unknown; error: { message: string; code?: string } | null }
  >;
  cartUpdateError?: { message: string } | null;
  onCartInsert?: (payload: unknown) => void;
  onCartUpdate?: (payload: unknown, filters: Array<[string, unknown]>) => void;
  rentalError?: { code: string; message: string };
  onRentalInsert?: (payload: unknown) => void;
}

function createMockSupabase(config: MockSupabaseConfig) {
  const insertedProfiles: unknown[] = [];

  const buildQuery = (table: string) => {
    const filters: Array<{ op: string; col: string; val: unknown }> = [];
    let action: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let payload: unknown = null;

    const execute = async (): Promise<{
      data: QueryRecord[] | QueryRecord | null;
      error: { message: string } | null;
    }> => {
      if (table === 'products' && action === 'select') {
        const rows = (config.products || []).filter((row) =>
          filters.every((f) => {
            if (f.op === 'eq') return row[f.col] === f.val;
            if (f.op === 'in') return (f.val as unknown[]).includes(row[f.col]);
            return true;
          }),
        );
        return { data: rows, error: null };
      }

      if (table === 'profiles') {
        if (action === 'select') {
          const rows = (config.profiles || []).filter((row) =>
            filters.every((f) => f.op !== 'eq' || row[f.col] === f.val),
          );
          return { data: rows, error: null };
        }
        if (action === 'insert') {
          insertedProfiles.push(payload);
          return { data: [payload as QueryRecord], error: null };
        }
      }

      if (table === 'cart_items') {
        if (action === 'select') {
          const rows = (config.cartItems || []).filter((row) =>
            filters.every((f) => {
              if (f.op === 'eq') return row[f.col] === f.val;
              if (f.op === 'in')
                return (f.val as unknown[]).includes(row[f.col]);
              return true;
            }),
          );
          return { data: rows, error: null };
        }
        if (action === 'insert') {
          config.onCartInsert?.(payload);
          return { data: null, error: null };
        }
        if (action === 'update') {
          config.onCartUpdate?.(
            payload,
            filters.map((f) => [f.col, f.val]),
          );
          return { data: null, error: config.cartUpdateError ?? null };
        }
        if (action === 'delete') {
          return { data: null, error: null };
        }
      }

      if (table === 'rentals' && action === 'insert') {
        config.onRentalInsert?.(payload);
        return { data: null, error: config.rentalError ?? null };
      }

      return { data: [], error: null };
    };

    const builder = {
      select() {
        return builder;
      },
      insert(data: unknown) {
        action = 'insert';
        payload = data;
        return builder;
      },
      update(data: unknown) {
        action = 'update';
        payload = data;
        return builder;
      },
      delete() {
        action = 'delete';
        return builder;
      },
      eq(col: string, val: unknown) {
        filters.push({ op: 'eq', col, val });
        return builder;
      },
      in(col: string, val: unknown[]) {
        filters.push({ op: 'in', col, val });
        return builder;
      },
      order() {
        return builder;
      },
      limit() {
        return builder;
      },
      async maybeSingle() {
        const res = await execute();
        const rows = Array.isArray(res.data) ? res.data : [];
        return { data: rows[0] ?? null, error: res.error };
      },
      then<TResult1 = unknown, TResult2 = never>(
        onfulfilled?:
          | ((value: {
              data: QueryRecord[] | QueryRecord | null;
              error: { message: string } | null;
            }) => TResult1 | PromiseLike<TResult1>)
          | null,
        onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
      ) {
        return execute().then(onfulfilled, onrejected);
      },
    };

    return builder;
  };

  const client = {
    from: (table: string) => buildQuery(table),
    async rpc(fn: string) {
      return (
        config.rpcResponses?.[fn] ?? {
          data: [{ available: true, conflict_count: 0, next_available_after: null }],
          error: null,
        }
      );
    },
  };

  return {
    client: mockClient(client),
    insertedProfiles,
  };
}

test('checkProductAvailability rejects invalid UUIDs/dates, detects conflicts without PII, and fails closed if RPC is missing', async () => {
  const { client } = createMockSupabase({
    products: [
      { id: TUXEDO_ID, name: '1920s Black Tuxedo', available: true },
      { id: UNAVAILABLE_ID, name: 'Broken Prop', available: false },
    ],
    rpcResponses: {
      check_product_availability: {
        data: [
          {
            available: false,
            conflict_count: 1,
            next_available_after: '2027-01-13',
          },
        ],
        error: null,
      },
    },
  });

  const badId = await checkProductAvailability(
    client,
    'not-a-uuid',
    '2027-01-10',
    '2027-01-12',
  );
  assert.equal(badId.success, false);

  const badDates = await checkProductAvailability(
    client,
    TUXEDO_ID,
    '2027-01-15',
    '2027-01-10',
  );
  assert.equal(badDates.success, false);
  assert.match(badDates.error || '', /Invalid rental date range/);

  const unavailCatalog = await checkProductAvailability(
    client,
    UNAVAILABLE_ID,
    '2027-01-10',
    '2027-01-12',
  );
  assert.equal(unavailCatalog.success, true);
  assert.equal(unavailCatalog.available, false);

  const conflictRes = await checkProductAvailability(
    client,
    TUXEDO_ID,
    '2027-01-10',
    '2027-01-12',
  );
  assert.equal(conflictRes.success, true);
  assert.equal(conflictRes.available, false);
  assert.equal(conflictRes.conflictCount, 1);
  assert.equal(conflictRes.nextAvailableAfter, '2027-01-13');
  assert.equal('conflicts' in conflictRes, false);

  const { client: missingRpcClient } = createMockSupabase({
    products: [{ id: TUXEDO_ID, name: '1920s Black Tuxedo', available: true }],
    rpcResponses: {
      check_product_availability: {
        data: null,
        error: {
          code: 'PGRST202',
          message: 'Could not find the function check_product_availability',
        },
      },
    },
  });
  const missingRpcRes = await checkProductAvailability(
    missingRpcClient,
    TUXEDO_ID,
    '2027-01-10',
    '2027-01-12',
  );
  assert.equal(missingRpcRes.success, false);
  assert.equal(missingRpcRes.available, false);
});

test('createCartBundle filters unavailable items, backfills profile, updates existing quantities, and hides DB errors', async () => {
  let insertedRows: unknown = null;
  let updatedPayload: unknown = null;
  let updateFilters: Array<[string, unknown]> = [];

  const { client, insertedProfiles } = createMockSupabase({
    products: [
      { id: TUXEDO_ID, name: '1920s Black Tuxedo', available: true },
      { id: SKULL_ID, name: 'Yorick Skull', available: true },
      { id: UNAVAILABLE_ID, name: 'Unavailable Item', available: false },
    ],
    profiles: [],
    cartItems: [
      { id: CART_ITEM_ID, user_id: USER_ID, product_id: TUXEDO_ID, quantity: 1 },
    ],
    onCartInsert: (p) => {
      insertedRows = p;
    },
    onCartUpdate: (p, f) => {
      updatedPayload = p;
      updateFilters = f;
    },
  });

  const res = await createCartBundle(
    client,
    { id: USER_ID, email: 'actor@example.com', full_name: 'Actor' },
    [TUXEDO_ID, SKULL_ID, UNAVAILABLE_ID],
    { start: '2027-01-10', end: '2027-01-12' },
  );

  assert.equal(res.success, true);
  assert.equal(res.itemsAdded, 2);
  assert.deepEqual(res.addedProductIds, [TUXEDO_ID, SKULL_ID]);
  assert.deepEqual(res.rejectedProductIds, [UNAVAILABLE_ID]);
  assert.equal(insertedProfiles.length, 1);
  assert.deepEqual(insertedRows, [
    {
      user_id: USER_ID,
      product_id: SKULL_ID,
      quantity: 1,
      rental_start_date: '2027-01-10',
      rental_end_date: '2027-01-12',
    },
  ]);
  assert.deepEqual(updatedPayload, {
    quantity: 2,
    rental_start_date: '2027-01-10',
    rental_end_date: '2027-01-12',
  });
  assert.deepEqual(updateFilters, [
    ['id', CART_ITEM_ID],
    ['user_id', USER_ID],
  ]);

  const { client: failingUpdateClient } = createMockSupabase({
    products: [{ id: TUXEDO_ID, name: '1920s Black Tuxedo', available: true }],
    profiles: [{ id: USER_ID }],
    cartItems: [
      { id: CART_ITEM_ID, user_id: USER_ID, product_id: TUXEDO_ID, quantity: 1 },
    ],
    cartUpdateError: { message: 'RLS update denied' },
  });

  const failRes = await createCartBundle(
    failingUpdateClient,
    { id: USER_ID, email: 'actor@example.com' },
    [TUXEDO_ID],
  );
  assert.equal(failRes.success, false);
  assert.equal(failRes.error, 'Unable to update cart');
});

test('cart service validates auth, rental dates, availability, duplicate rows, and quantity limits', async () => {
  const { client } = createMockSupabase({
    products: [
      { id: TUXEDO_ID, available: true },
      { id: UNAVAILABLE_ID, available: false },
    ],
    profiles: [{ id: USER_ID }],
    cartItems: [
      {
        id: CART_ITEM_ID,
        user_id: USER_ID,
        product_id: TUXEDO_ID,
        quantity: MAX_CART_ITEM_QUANTITY,
      },
    ],
  });

  const unauth = await addToCartForUser(client, null, TUXEDO_ID);
  assert.equal(unauth.success, false);
  assert.equal(unauth.needsAuth, true);

  const badDates = await addToCartForUser(
    client,
    { id: USER_ID, email: 'actor@example.com' },
    TUXEDO_ID,
    { start: '2027-01-15', end: '2027-01-10' },
  );
  assert.equal(badDates.success, false);

  const unavail = await addToCartForUser(
    client,
    { id: USER_ID, email: 'actor@example.com' },
    UNAVAILABLE_ID,
  );
  assert.equal(unavail.success, false);

  const maxCap = await addToCartForUser(
    client,
    { id: USER_ID, email: 'actor@example.com' },
    TUXEDO_ID,
  );
  assert.equal(maxCap.success, false);
  assert.match(maxCap.error || '', /Maximum quantity/);

  const overQty = await updateCartItemQuantityForUser(
    client,
    { id: USER_ID },
    CART_ITEM_ID,
    MAX_CART_ITEM_QUANTITY + 1,
  );
  assert.equal(overQty.success, false);

  const floatQty = await updateCartItemQuantityForUser(
    client,
    { id: USER_ID },
    CART_ITEM_ID,
    1.5,
  );
  assert.equal(floatQty.success, false);
});

test('createRentalForUser calculates total_price strictly server-side from catalog daily rate', async () => {
  const insertedRentals: Array<Record<string, unknown>> = [];
  const { client } = createMockSupabase({
    products: [
      {
        id: TUXEDO_ID,
        owner_id: OWNER_ID,
        rental_price_per_day: 45,
        available: true,
      },
    ],
    rpcResponses: {
      check_product_availability: {
        data: [{ available: true, conflict_count: 0, next_available_after: null }],
        error: null,
      },
    },
    onRentalInsert: (payload) => {
      insertedRentals.push(payload as Record<string, unknown>);
    },
  });

  const res = await createRentalForUser(
    client,
    USER_ID,
    TUXEDO_ID,
    '2027-01-10',
    '2027-01-12',
  );

  assert.equal(res.success, true);
  assert.equal(res.totalPrice, 135);
  assert.equal(insertedRentals.length, 1);
  assert.equal(insertedRentals[0].total_price, 135);
  assert.equal(insertedRentals[0].owner_id, OWNER_ID);
  assert.equal(insertedRentals[0].renter_id, USER_ID);
});

test('AI bundle refuses to increment a full cart item', async () => {
  const { client } = createMockSupabase({
    products: [{ id: TUXEDO_ID, name: 'Tux', available: true }],
    profiles: [{ id: USER_ID }],
    cartItems: [{ id: CART_ITEM_ID, user_id: USER_ID, product_id: TUXEDO_ID, quantity: 50 }],
  });
  const result = await createCartBundle(client, { id: USER_ID, email: 'a@example.org' }, [TUXEDO_ID]);
  assert.equal(result.itemsAdded, 0);
  assert.match(result.error || '', /Maximum quantity of 50/);
});

test('rental insert maps a concurrent exclusion conflict without revealing database details', async () => {
  const { client } = createMockSupabase({
    products: [{ id: TUXEDO_ID, owner_id: OWNER_ID, available: true, rental_price_per_day: 40 }],
    rentalError: { code: '23P01', message: 'private row details' },
  });
  const result = await createRentalForUser(client, USER_ID, TUXEDO_ID, '2030-01-01', '2030-01-02');
  assert.equal(result.conflict, true);
  assert.equal(result.error, 'Product not available for these dates');
});

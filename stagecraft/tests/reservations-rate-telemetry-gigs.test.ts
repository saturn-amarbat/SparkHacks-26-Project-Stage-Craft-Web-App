import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AppSupabaseClient } from '../lib/ai/tools';
import {
  MAX_CHAT_BODY_BYTES,
  SlidingWindowRateLimiter,
} from '../lib/ai/rate-limit';
import {
  buildChatTelemetryEvent,
  estimateChatCostUsd,
  type ChatTelemetryEvent,
} from '../lib/ai/telemetry';
import { handleChatRequest } from '../lib/ai/chat-handler';
import {
  createFixtureChatDeps,
  fixtureAddToCart,
  fixtureGetReservationById,
  fixtureGetUserRentals,
  fixtureSubmitReservation,
  resetDemoFixtureState,
} from '../lib/demo/fixtures';
import {
  createGigForUser,
  validateCreateGigFormData,
} from '../lib/gigs-service';
import {
  getReservationByIdForUser,
  mapReservationRpcError,
  submitReservationRequestForUser,
} from '../lib/reservation-service';

const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ORDER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const TUXEDO_ID = '10000000-0000-4000-8000-000000000001';

test('mapReservationRpcError and submitReservationRequestForUser handle auth, empty cart, conflicts, and success', async () => {
  const unauth = await submitReservationRequestForUser(
    {} as Pick<AppSupabaseClient, 'rpc'>,
    null,
  );
  assert.equal(unauth.success, false);
  assert.equal(unauth.needsAuth, true);

  const badDates = await submitReservationRequestForUser(
    {} as Pick<AppSupabaseClient, 'rpc'>,
    USER_ID,
    { start: '2027-02-10', end: '2027-02-01' },
  );
  assert.equal(badDates.success, false);

  assert.deepEqual(
    mapReservationRpcError({
      code: '23P01',
      message:
        'RESERVATION_CONFLICT: "1920s Black Tuxedo" is already reserved for overlapping dates (2027-01-10 to 2027-01-12).',
    }),
    {
      success: false,
      conflict: true,
      error:
        '"1920s Black Tuxedo" is already reserved for overlapping dates (2027-01-10 to 2027-01-12).',
    },
  );

  assert.equal(
    mapReservationRpcError({ code: 'P0002', message: 'EMPTY_CART: empty' })
      .error,
    'Your cart is empty.',
  );

  const okClient = {
    async rpc() {
      return {
        data: [
          {
            order_id: ORDER_ID,
            subtotal: 135,
            estimated_tax: 10.8,
            total_amount: 145.8,
            item_count: 1,
            status: 'pending',
          },
        ],
        error: null,
      };
    },
  } as unknown as Pick<AppSupabaseClient, 'rpc'>;

  const okRes = await submitReservationRequestForUser(okClient, USER_ID, {
    start: '2027-01-10',
    end: '2027-01-12',
  });
  assert.deepEqual(okRes, {
    success: true,
    orderId: ORDER_ID,
    subtotal: 135,
    estimatedTax: 10.8,
    totalAmount: 145.8,
    itemCount: 1,
    status: 'pending',
  });
});

test('getReservationByIdForUser rejects invalid order UUIDs and returns buyer-scoped order', async () => {
  const badId = await getReservationByIdForUser(
    {} as Pick<AppSupabaseClient, 'from'>,
    USER_ID,
    'not-a-uuid',
  );
  assert.equal(badId.data, null);
  assert.match(badId.error || '', /Invalid reservation ID/);

  const eqCalls: Array<[string, unknown]> = [];
  const supabase = {
    from() {
      const builder = {
        select() {
          return builder;
        },
        eq(col: string, val: unknown) {
          eqCalls.push([col, val]);
          return builder;
        },
        order() {
          return builder;
        },
        limit() {
          return builder;
        },
        async maybeSingle() {
          return {
            data: {
              id: ORDER_ID,
              buyer_id: USER_ID,
              total_amount: 145.8,
              status: 'pending',
              created_at: '2026-11-29T00:00:00.000Z',
              order_items: [],
            },
            error: null,
          };
        },
      };
      return builder;
    },
  } as unknown as Pick<AppSupabaseClient, 'from'>;

  const res = await getReservationByIdForUser(supabase, USER_ID, ORDER_ID);
  assert.equal(res.data?.id, ORDER_ID);
  assert.deepEqual(eqCalls, [
    ['buyer_id', USER_ID],
    ['id', ORDER_ID],
  ]);
});

test('SlidingWindowRateLimiter enforces per-key window limits and /api/chat returns 429 with Retry-After and telemetry', async () => {
  const limiter = new SlidingWindowRateLimiter(2, 60_000);
  assert.equal(limiter.consume('k1', 1000).allowed, true);
  assert.equal(limiter.consume('k1', 2000).allowed, true);
  const blocked = limiter.consume('k1', 3000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.retryAfterSeconds >= 58);

  // After window slides past 1000ms + 60000ms
  assert.equal(limiter.consume('k1', 62_000).allowed, true);

  // Integration through handleChatRequest
  const telemetryEvents: ChatTelemetryEvent[] = [];
  const chatLimiter = new SlidingWindowRateLimiter(1, 60_000);
  const deps = {
    ...createFixtureChatDeps(true),
    rateLimiter: chatLimiter,
    emitTelemetry: (ev: ChatTelemetryEvent) => telemetryEvents.push(ev),
  };

  const makeReq = () =>
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '203.0.113.10',
      },
      body: JSON.stringify({
        messages: [{ role: 'user', content: 'Find a 1920s tuxedo' }],
      }),
    });

  const firstRes = await handleChatRequest(makeReq(), deps);
  assert.equal(firstRes.status, 200);

  const secondRes = await handleChatRequest(makeReq(), deps);
  assert.equal(secondRes.status, 429);
  assert.ok(Number(secondRes.headers.get('Retry-After')) >= 1);
  assert.equal(secondRes.headers.get('X-RateLimit-Remaining'), '0');

  assert.equal(telemetryEvents.length, 2);
  assert.equal(telemetryEvents[0].status, 200);
  assert.equal(telemetryEvents[0].searchMode, 'lexical_fallback');
  assert.equal(telemetryEvents[0].toolIterations, 1);
  assert.equal(telemetryEvents[1].status, 429);
  assert.equal('userId' in telemetryEvents[0], false);
  assert.equal('email' in telemetryEvents[0], false);

  // Oversized body check
  const hugeReq = new Request('http://localhost/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: [
        { role: 'user', content: 'x'.repeat(MAX_CHAT_BODY_BYTES + 100) },
      ],
    }),
  });
  const hugeRes = await handleChatRequest(hugeReq, deps);
  assert.equal(hugeRes.status, 413);
});

test('chat telemetry builder formats structured token/cost metrics cleanly', () => {
  const cost = estimateChatCostUsd(1000, 500);
  assert.equal(cost, 0.00155);

  const event = buildChatTelemetryEvent({
    requestId: 'req-1',
    status: 200,
    searchMode: 'hybrid',
    toolIterations: 2,
    latencyMs: 142.4,
    promptTokens: 1000,
    completionTokens: 500,
    rateLimitRemaining: 14,
  });

  assert.deepEqual(event, {
    event: 'stagecraft.chat.request',
    requestId: 'req-1',
    status: 200,
    searchMode: 'hybrid',
    toolIterations: 2,
    latencyMs: 142,
    promptTokens: 1000,
    completionTokens: 500,
    estimatedCostUsd: 0.00155,
    rateLimitRemaining: 14,
  });
});

test('validateCreateGigFormData and createGigForUser persist performance_dates and reject invalid audition dates', async () => {
  const badForm = new FormData();
  badForm.set('title', 'Hamlet Lead');
  badForm.set('description', 'Lead actor needed for theater run.');
  badForm.set('production_type', 'Theater');
  badForm.set('location', 'Chicago, IL');
  badForm.set('audition_date', '2027-02-30');

  const invalid = validateCreateGigFormData(badForm);
  assert.equal(invalid.ok, false);

  const validForm = new FormData();
  validForm.set('title', 'Hamlet Lead');
  validForm.set('description', 'Lead actor needed for 8-week theater run.');
  validForm.set('production_type', 'Theater');
  validForm.set('location', 'Chicago, IL');
  validForm.set('role_name', 'Hamlet');
  validForm.set('audition_date', '2027-01-20');
  validForm.set('performance_dates', 'March - May 2027');

  const insertedGigs: Array<Record<string, unknown>> = [];
  const supabase = {
    from(table: string) {
      const builder = {
        select() {
          return builder;
        },
        eq() {
          return builder;
        },
        async maybeSingle() {
          return { data: { id: USER_ID }, error: null };
        },
        async insert(payload: Record<string, unknown>) {
          if (table === 'gig_listings') insertedGigs.push(payload);
          return { error: null };
        },
      };
      return builder;
    },
  } as unknown as Pick<AppSupabaseClient, 'from'>;

  const res = await createGigForUser(supabase, { id: USER_ID }, validForm);
  assert.equal(res.success, true);
  assert.equal(insertedGigs.length, 1);
  assert.equal(insertedGigs[0].audition_date, '2027-01-20');
  assert.equal(insertedGigs[0].performance_dates, 'March - May 2027');
});

test('demo fixture store executes reservation workflow and blocks overlapping dates', () => {
  resetDemoFixtureState();
  const addRes = fixtureAddToCart(TUXEDO_ID, {
    start: '2027-03-01',
    end: '2027-03-03',
  });
  assert.equal(addRes.success, true);

  const submitRes = fixtureSubmitReservation();
  assert.equal(submitRes.success, true);
  assert.equal(submitRes.subtotal, 135);
  assert.equal(submitRes.estimatedTax, 10.8);
  assert.equal(submitRes.totalAmount, 145.8);
  assert.ok(submitRes.orderId);

  const orderLookup = fixtureGetReservationById(submitRes.orderId);
  assert.equal(orderLookup.data?.id, submitRes.orderId);
  assert.equal(fixtureGetUserRentals().data?.length, 1);

  // Overlapping reservation on same dates triggers conflict
  fixtureAddToCart(TUXEDO_ID, { start: '2027-03-02', end: '2027-03-04' });
  const conflictRes = fixtureSubmitReservation();
  assert.equal(conflictRes.success, false);
  assert.equal(conflictRes.conflict, true);
});

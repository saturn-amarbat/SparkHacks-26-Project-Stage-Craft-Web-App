import 'server-only';

export const DEFAULT_CHAT_RATE_LIMIT = 15;
export const DEFAULT_CHAT_WINDOW_MS = 60_000;
export const MAX_CHAT_BODY_BYTES = 65_536;

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
}

export interface RateLimiter {
  consume(key: string, nowMs?: number): RateLimitResult | Promise<RateLimitResult>;
}

export function extractClientIp(req: Request): string {
  // The ingress must overwrite these headers before forwarding traffic.
  for (const header of ["x-vercel-forwarded-for", "x-real-ip", "x-forwarded-for"]) {
    const ip = req.headers.get(header)?.split(",")[0].trim();
    if (ip) return ip;
  }
  return "unknown";
}

/**
 * In-memory sliding-window rate limiter per user/IP key.
 * Protects single-instance and warm serverless deployments against runaway API spend.
 */
export class SlidingWindowRateLimiter implements RateLimiter {
  private readonly timestamps = new Map<string, number[]>();
  private nextSweep = 0;
  private readonly limit: number;
  private readonly windowMs: number;

  constructor(
    limit: number = DEFAULT_CHAT_RATE_LIMIT,
    windowMs: number = DEFAULT_CHAT_WINDOW_MS,
  ) {
    this.limit = Math.max(1, limit);
    this.windowMs = Math.max(1000, windowMs);
  }

  consume(key: string, nowMs: number = Date.now()): RateLimitResult {
    const windowStart = nowMs - this.windowMs;
    if (nowMs >= this.nextSweep) {
      for (const [id, times] of this.timestamps) {
        if (times[times.length - 1] <= windowStart) this.timestamps.delete(id);
      }
      this.nextSweep = nowMs + this.windowMs;
    }
    const existing = this.timestamps.get(key) ?? [];
    const recent = existing.filter((ts) => ts > windowStart);

    if (recent.length >= this.limit) {
      const oldestInWindow = recent[0] ?? nowMs;
      const resetAtMs = oldestInWindow + this.windowMs;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((resetAtMs - nowMs) / 1000),
      );
      this.timestamps.set(key, recent);
      return {
        allowed: false,
        limit: this.limit,
        remaining: 0,
        resetAtMs,
        retryAfterSeconds,
      };
    }

    recent.push(nowMs);
    this.timestamps.set(key, recent);

    const oldestInWindow = recent[0] ?? nowMs;
    const resetAtMs = oldestInWindow + this.windowMs;

    return {
      allowed: true,
      limit: this.limit,
      remaining: Math.max(0, this.limit - recent.length),
      resetAtMs,
      retryAfterSeconds: 0,
    };
  }
}

// Atomically prune, decide and record. Redis time keeps instances synchronized.
const consumeScript = `
local t = redis.call('TIME')
local now = t[1]*1000 + math.floor(t[2]/1000)
local window = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now-window)
local count = redis.call('ZCARD', KEYS[1])
if count < limit then
  redis.call('ZADD', KEYS[1], now, ARGV[3])
  redis.call('PEXPIRE', KEYS[1], window)
end
local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
return {count, tonumber(oldest[2]) + window - now}
`;

const memory = new SlidingWindowRateLimiter();

export const defaultChatRateLimiter: RateLimiter = {
  async consume(key, nowMs = Date.now()) {
    const url = process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!url && !token) return memory.consume(key, nowMs);
    if (!url || !token || new URL(url).protocol !== "https:") {
      throw new Error("Invalid chat limiter configuration");
    }

    const limit = DEFAULT_CHAT_RATE_LIMIT;
    const response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(["EVAL", consumeScript, 1, `stagecraft:chat:${key}`,
        DEFAULT_CHAT_WINDOW_MS, limit, crypto.randomUUID()]),
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) throw new Error(`Chat limiter HTTP ${response.status}`);
    const { result } = await response.json();
    if (!Array.isArray(result) || result.length !== 2 ||
        !result.every(n => Number.isSafeInteger(n) && n >= 0)) {
      throw new Error("Invalid chat limiter response");
    }
    const [count, delay] = result;
    const allowed = count < limit;
    return {
      allowed, limit, remaining: Math.max(0, limit - count - 1),
      resetAtMs: nowMs + delay,
      retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil(delay / 1000)),
    };
  },
};

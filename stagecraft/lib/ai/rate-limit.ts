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
  consume(key: string, nowMs?: number): RateLimitResult;
}

export function extractClientIp(req: Request): string {
  const forwardedFor = req.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const first = forwardedFor.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

/**
 * In-memory sliding-window rate limiter per user/IP key.
 * Protects single-instance and warm serverless deployments against runaway API spend.
 */
export class SlidingWindowRateLimiter implements RateLimiter {
  private readonly timestamps = new Map<string, number[]>();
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

export const defaultChatRateLimiter = new SlidingWindowRateLimiter();

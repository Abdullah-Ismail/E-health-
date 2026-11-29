// Simple in-memory rate limiter for development.
// NOTE: in production, replace with Redis / Upstash so limits survive restarts
// and are shared across instances.

type Bucket = { count: number; resetAt: number };

const globalStore = globalThis as unknown as { __rateLimitStore?: Map<string, Bucket> };
const store: Map<string, Bucket> = globalStore.__rateLimitStore ?? new Map();
globalStore.__rateLimitStore = store;

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  retryAfterSec: number;
}

/**
 * Consume one unit from the bucket identified by `key`.
 * Allows at most `max` hits per `windowMs`.
 */
export function rateLimit(key: string, max: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  let bucket = store.get(key);

  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    store.set(key, bucket);
  }

  bucket.count += 1;

  // Opportunistic cleanup so the map doesn't grow unbounded
  if (store.size > 5000) {
    Array.from(store.entries()).forEach(([k, b]) => {
      if (b.resetAt <= now) store.delete(k);
    });
  }

  return {
    ok: bucket.count <= max,
    remaining: Math.max(0, max - bucket.count),
    retryAfterSec: Math.ceil((bucket.resetAt - now) / 1000),
  };
}

/** Reset a bucket (e.g. after a successful login). */
export function resetRateLimit(key: string) {
  store.delete(key);
}

/** Check whether a key is already over its limit WITHOUT consuming a unit. */
export function isRateLimited(key: string, max: number): RateLimitResult | null {
  const bucket = store.get(key);
  const now = Date.now();
  if (!bucket || bucket.resetAt <= now || bucket.count < max) return null;
  return { ok: false, remaining: 0, retryAfterSec: Math.ceil((bucket.resetAt - now) / 1000) };
}

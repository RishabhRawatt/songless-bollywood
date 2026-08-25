/**
 * In-memory sliding-window rate limiter.
 *
 * No external dependency — timestamps in a Map, stale entries cleaned lazily.
 * Resets on server restart, which is acceptable for v1 where the deployment is
 * a single process and the goal is to stop casual spam, not a determined
 * attacker. When Postgres arrives in Phase 4 it can move to a `rate_limits`
 * table with `pg_advisory_xact_lock`.
 */

export type RateLimitConfig = {
  /** Window duration in milliseconds. */
  windowMs: number;
  /** Maximum requests allowed inside the window. */
  maxRequests: number;
};

type BucketEntry = {
  /** Sorted ascending timestamps of recent requests. */
  timestamps: number[];
};

const store = new Map<string, BucketEntry>();

/**
 * Evict expired entries every five minutes so the map does not grow without
 * bound from transient IPs.
 */
const SWEEP_INTERVAL_MS = 300_000;

let lastSweep = Date.now();

function sweep(windowMs: number): void {
  const now = Date.now();
  if (now - lastSweep < SWEEP_INTERVAL_MS) return;
  lastSweep = now;

  const cutoff = now - windowMs;
  for (const [key, bucket] of store) {
    // Keep only timestamps inside the current window.
    const fresh = bucket.timestamps.filter((t) => t > cutoff);
    if (fresh.length === 0) store.delete(key);
    else bucket.timestamps = fresh;
  }
}

/**
 * Returns `{ allowed: true }` or `{ allowed: false, retryAfterMs }`.
 *
 * Pure function on the store — the Express middleware in
 * `middleware/rate-limit.ts` is what shapes the HTTP response.
 */
export function checkRateLimit(
  key: string,
  config: RateLimitConfig,
): { allowed: true } | { allowed: false; retryAfterMs: number } {
  const now = Date.now();
  sweep(config.windowMs);

  const cutoff = now - config.windowMs;
  let bucket = store.get(key);

  if (bucket === undefined) {
    bucket = { timestamps: [] };
    store.set(key, bucket);
  }

  // Drop timestamps outside the window.
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= config.maxRequests) {
    const oldest = bucket.timestamps[0] ?? now;
    return { allowed: false, retryAfterMs: oldest + config.windowMs - now };
  }

  bucket.timestamps.push(now);
  return { allowed: true };
}

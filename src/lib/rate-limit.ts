/**
 * In-memory sliding-window rate limit. Good enough for a single-instance
 * deployment (Vercel + serverless will reset per-isolate, which still
 * meaningfully limits a burst from one client). Swap to Upstash/Redis for
 * multi-instance enforcement.
 */
interface Bucket {
  resetAt: number;
  count: number;
}

const buckets = new Map<string, Bucket>();

interface RateLimitOptions {
  /** Unique identifier for this rate limit context (e.g. "upload-url"). */
  scope: string;
  /** Window length in milliseconds. */
  windowMs: number;
  /** Max requests allowed in the window. */
  max: number;
  /** Per-request key — usually user_id or IP. */
  key: string;
}

export function rateLimit({ scope, windowMs, max, key }: RateLimitOptions): { ok: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const bucketKey = `${scope}:${key}`;
  const bucket = buckets.get(bucketKey);
  if (!bucket || bucket.resetAt < now) {
    const fresh = { resetAt: now + windowMs, count: 1 };
    buckets.set(bucketKey, fresh);
    return { ok: true, remaining: max - 1, resetAt: fresh.resetAt };
  }
  if (bucket.count >= max) {
    return { ok: false, remaining: 0, resetAt: bucket.resetAt };
  }
  bucket.count += 1;
  return { ok: true, remaining: max - bucket.count, resetAt: bucket.resetAt };
}

/** Periodic cleanup so the Map can't grow unbounded under load. */
const CLEANUP_INTERVAL_MS = 60_000;
let lastCleanup = Date.now();
export function maybeGc() {
  const now = Date.now();
  if (now - lastCleanup < CLEANUP_INTERVAL_MS) return;
  lastCleanup = now;
  for (const [k, b] of buckets) {
    if (b.resetAt < now) buckets.delete(k);
  }
}

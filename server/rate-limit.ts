// Simple in-memory rate limiter. Moved here from server/index.ts so it can be tested.
//
// Defaults are unchanged for the existing limiters: one shared store, key "<path>:<ip>".
// Storage is bounded without ever resetting a live count: expired buckets are swept, live
// buckets are always kept, and when the store is full of live buckets a request with a NEW key
// is refused (429, fail closed) until buckets expire. Clients that already have a bucket keep
// being counted normally.
//
// Availability tradeoff: if more than maxKeys distinct clients/paths hit one store within a
// window (e.g. a flood from many IPs), new clients are refused until the oldest buckets expire
// (at most one window). Memory stays bounded and no exhausted client can get a fresh count by
// churning keys. maxKeys is set well above normal traffic for this reason.
//
// Limitations (by design, not a global limit):
// - Process-local: each server process/instance counts on its own. With N instances a client
//   can make up to N times the limit, and counts reset when a process restarts.
// - The client is identified by req.ip. server/index.ts sets "trust proxy" to 1, so req.ip is
//   the address Render's proxy reports (the last X-Forwarded-For hop). Customers sharing one
//   public IP (mobile carrier NAT, office Wi-Fi) share a bucket.
import type { Request, Response, NextFunction } from "express";

type RateLimitBucket = { count: number; resetAt: number };
export type RateLimitStore = Map<string, RateLimitBucket>;

const sharedBuckets: RateLimitStore = new Map();

export const DEFAULT_MAX_KEYS = 20000;
const SWEEP_EVERY = 500; // requests between sweeps of expired buckets

export type RateLimitOptions = {
  /** Bucket key for a request; null means "do not count this request". */
  key?: (req: Request) => string | null;
  store?: RateLimitStore;
  maxKeys?: number;
  now?: () => number;
};

/** Removes expired buckets only. Live buckets are never removed. */
function sweepExpired(store: RateLimitStore, now: number) {
  store.forEach((b, k) => {
    if (b.resetAt <= now) store.delete(k);
  });
}

/** Seconds until the first live bucket expires (for Retry-After when the store is full). */
function secondsUntilRoom(store: RateLimitStore, now: number, windowMs: number): number {
  let first = now + windowMs;
  store.forEach((b) => {
    if (b.resetAt < first) first = b.resetAt;
  });
  return Math.max(1, Math.ceil((first - now) / 1000));
}

export function rateLimit(windowMs: number, maxRequests: number, opts: RateLimitOptions = {}) {
  const store = opts.store || sharedBuckets;
  const maxKeys = opts.maxKeys ?? DEFAULT_MAX_KEYS;
  const clock = opts.now || Date.now;
  const keyOf = opts.key || ((req: Request) => `${req.path}:${req.ip}`);
  let calls = 0;

  return (req: Request, res: Response, next: NextFunction) => {
    const key = keyOf(req);
    if (key === null) return next();
    const now = clock();
    if (++calls % SWEEP_EVERY === 0) sweepExpired(store, now);
    const bucket = store.get(key);

    if (!bucket || bucket.resetAt <= now) {
      if (!bucket && store.size >= maxKeys) {
        sweepExpired(store, now);
        if (store.size >= maxKeys) {
          // Full of live buckets: refuse the new key rather than reset anyone's count.
          res.setHeader("Retry-After", secondsUntilRoom(store, now, windowMs));
          return res.status(429).json({ message: "Too many requests. Please try again shortly." });
        }
      }
      store.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxRequests) {
      res.setHeader("Retry-After", Math.ceil((bucket.resetAt - now) / 1000));
      return res.status(429).json({ message: "Too many requests. Please try again shortly." });
    }
    bucket.count += 1;
    next();
  };
}

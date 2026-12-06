import { createHmac } from 'node:crypto';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

// Limits are shared by every server instance through Upstash Redis when its REST credentials are
// set: Vercel's Upstash integration adds KV_REST_API_URL and KV_REST_API_TOKEN, and the
// UPSTASH_REDIS_REST_* names from the Upstash console work too. Without them (local dev, tests), and
// for any call where Redis errors or doesn't answer within REDIS_TIMEOUT_MS, the in-memory limiter
// below counts the hit instead. It is per instance, so weaker, but an outage never blocks a visitor
// and never turns limiting off.
// Upstash's sliding window estimates the previous window's hits from its count, so around a window
// boundary it can let up to twice the limit through in a rolling window (6 instead of 3 in 10
// minutes at worst). The long-run rate is the same as the exact in-memory window's.

const DEFAULT_LIMIT = 3;
const DEFAULT_WINDOW_MS = 10 * 60_000;
const REDIS_TIMEOUT_MS = 1000;

// In-memory limiter: an exact sliding window, per server instance.
const hits = new Map<string, number[]>();

export const isRateLimited = (
  key: string,
  limit = DEFAULT_LIMIT,
  windowMs = DEFAULT_WINDOW_MS,
  now = Date.now(),
) => {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  const limited = recent.length >= limit;
  if (!limited) recent.push(now);
  hits.set(key, recent);
  if (hits.size > 10_000) hits.clear(); // bound memory on a long-lived instance
  return limited;
};

// Hands back the latest hit, for a request that was let through but didn't go out.
export const releaseHit = (key: string) => {
  hits.get(key)?.pop();
};

export type RateLimitResult = {
  limited: boolean;
  // Hands this hit back, for a request that was let through but didn't go out. Never throws.
  release: () => Promise<void>;
};

type Shared = { url: string; token: string; redis: Redis; limiters: Map<string, Ratelimit> };
let shared: Shared | undefined;
let warnedUnconfigured = false;

const sharedLimiter = (limit: number, windowMs: number) => {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) {
    if (process.env.VERCEL_ENV === 'production' && !warnedUnconfigured) {
      warnedUnconfigured = true;
      console.error('rateLimit: Upstash Redis is not configured, so limits are per instance');
    }
    return undefined;
  }
  if (!url.startsWith('https://')) {
    // Such as the redis:// URL the integration also sets. Not logged: it holds the password.
    console.error(
      'rateLimit: the Redis REST URL must start with https://, so limits are per instance',
    );
    return undefined;
  }
  if (shared?.url !== url || shared.token !== token) {
    // One retry at most: the timeout below decides when to stop waiting anyway.
    const redis = new Redis({ url, token, retry: { retries: 1 }, enableTelemetry: false });
    shared = { url, token, redis, limiters: new Map() };
  }
  const id = `${limit}/${windowMs}`;
  let limiter = shared.limiters.get(id);
  if (!limiter) {
    limiter = new Ratelimit({
      redis: shared.redis,
      limiter: Ratelimit.slidingWindow(limit, `${windowMs} ms`),
      prefix: 'ratelimit',
      timeout: REDIS_TIMEOUT_MS,
      // The library's per-instance cache of blocked keys would keep refusing a sender until the
      // window ends, even after another instance hands a hit back. One Redis call per request is
      // cheap at this traffic.
      ephemeralCache: false,
    });
    shared.limiters.set(id, limiter);
  }
  return { limiter, token };
};

// Redis only sees a keyed hash of the subject (an IP address), never the address itself. Keys
// expire about two windows after the last hit.
const pseudonym = (subject: string, secret: string) =>
  createHmac('sha256', secret).update(subject).digest('base64url').slice(0, 22);

// Counts a hit for `subject` under `scope` (such as 'contact:send') and says whether it is over
// `limit` hits per `windowMs`. A limited request isn't counted, the same as in memory.
export const rateLimit = async (
  scope: string,
  subject: string,
  limit = DEFAULT_LIMIT,
  windowMs = DEFAULT_WINDOW_MS,
): Promise<RateLimitResult> => {
  const inMemory = (): RateLimitResult => {
    const key = `${scope}:${subject}`;
    const limited = isRateLimited(key, limit, windowMs);
    return {
      limited,
      release: async () => {
        if (!limited) releaseHit(key);
      },
    };
  };
  try {
    // Inside the try: the client throws on a URL it can't use.
    const store = sharedLimiter(limit, windowMs);
    if (!store) return inMemory();
    const identifier = `${scope}:${pseudonym(subject, store.token)}`;
    const { success, reason } = await store.limiter.limit(identifier);
    // On a timeout the library lets the request through; count it in memory instead.
    if (reason === 'timeout') throw new Error(`Redis did not answer within ${REDIS_TIMEOUT_MS} ms`);
    return {
      limited: !success,
      release: async () => {
        if (!success) return;
        try {
          // The sliding window accepts a negative rate as a refund of earlier hits. It refunds the
          // current window, so if one ended since the hit, the sender gets one extra try at most.
          const refund = await store.limiter.limit(identifier, { rate: -1 });
          if (refund.reason === 'timeout') throw new Error('Redis did not answer the refund');
        } catch (error) {
          console.error('rateLimit: could not hand a hit back', error);
        }
      },
    };
  } catch (error) {
    console.error('rateLimit: Redis unavailable, counting in memory', error);
    return inMemory();
  }
};

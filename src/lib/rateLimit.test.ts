import { beforeEach, describe, expect, it, vi } from 'vitest';

// Upstash is mocked: these tests never reach the network.
const upstash = vi.hoisted(() => ({
  limit: vi.fn(),
  redisThrows: false,
  redisConfigs: [] as unknown[],
  ratelimitConfigs: [] as unknown[],
}));
vi.mock('@upstash/redis', () => ({
  Redis: class {
    constructor(config: unknown) {
      if (upstash.redisThrows) throw new Error('invalid URL');
      upstash.redisConfigs.push(config);
    }
  },
}));
vi.mock('@upstash/ratelimit', () => ({
  Ratelimit: class {
    static slidingWindow = (tokens: number, window: string) => ({ tokens, window });
    limit = upstash.limit;
    constructor(config: unknown) {
      upstash.ratelimitConfigs.push(config);
    }
  },
}));

const { isRateLimited, rateLimit, releaseHit } = await import('@/lib/rateLimit');

describe('isRateLimited', () => {
  it('allows 3 hits per key, blocks the 4th, and leaves other keys alone', () => {
    expect([1, 2, 3].map(() => isRateLimited('a', 3, 1000, 0))).toEqual([false, false, false]);
    expect(isRateLimited('a', 3, 1000, 0)).toBe(true);
    expect(isRateLimited('b', 3, 1000, 0)).toBe(false);
  });

  it('allows the key again once the window has passed', () => {
    [1, 2, 3].forEach(() => isRateLimited('c', 3, 1000, 0));
    expect(isRateLimited('c', 3, 1000, 999)).toBe(true);
    expect(isRateLimited('c', 3, 1000, 1000)).toBe(false);
  });

  it('expires individual hits in a rolling window without extending it for blocked attempts', () => {
    expect(isRateLimited('rolling', 2, 1000, 0)).toBe(false);
    expect(isRateLimited('rolling', 2, 1000, 500)).toBe(false);
    expect(isRateLimited('rolling', 2, 1000, 999)).toBe(true);
    expect(isRateLimited('rolling', 2, 1000, 1000)).toBe(false);
    expect(isRateLimited('rolling', 2, 1000, 1499)).toBe(true);
    expect(isRateLimited('rolling', 2, 1000, 1500)).toBe(false);
  });

  it('lets a released hit be used again', () => {
    expect(isRateLimited('release', 1, 1000, 0)).toBe(false);
    expect(isRateLimited('release', 1, 1000, 0)).toBe(true);
    releaseHit('release');
    expect(isRateLimited('release', 1, 1000, 0)).toBe(false);
    releaseHit('never-seen');
    expect(isRateLimited('never-seen', 1, 1000, 0)).toBe(false);
  });

  it('bounds long-lived limiter storage by discarding old keys at capacity', () => {
    expect(isRateLimited('capacity-anchor', 1, 1000, 0)).toBe(false);
    expect(isRateLimited('capacity-anchor', 1, 1000, 0)).toBe(true);
    for (let i = 0; i < 10_001; i++) isRateLimited(`capacity-${i}`, 1, 1000, 0);
    expect(isRateLimited('capacity-anchor', 1, 1000, 0)).toBe(false);
  });
});

describe('rateLimit', () => {
  let n = 0;
  let ip = '';
  let token = '';
  const configure = (url = 'KV_REST_API_URL', tokenName = 'KV_REST_API_TOKEN') => {
    vi.stubEnv(url, 'https://example.upstash.io');
    vi.stubEnv(tokenName, token);
  };
  const timedOut = { success: true, limit: 0, remaining: 0, reset: 0, reason: 'timeout' };

  beforeEach(() => {
    n++;
    ip = `203.0.113.${n}`; // fresh limiter key per test
    token = `token-${n}`; // fresh client and limiters per test
    upstash.limit.mockReset().mockResolvedValue({ success: true });
    upstash.redisThrows = false;
    upstash.redisConfigs.length = 0;
    upstash.ratelimitConfigs.length = 0;
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('counts in memory when Redis is not configured, and refunds there', async () => {
    for (let i = 0; i < 2; i++) expect((await rateLimit('scope', ip)).limited).toBe(false);
    const third = await rateLimit('scope', ip);
    expect(third.limited).toBe(false);
    expect((await rateLimit('scope', ip)).limited).toBe(true);
    await third.release();
    expect((await rateLimit('scope', ip)).limited).toBe(false);
    expect(upstash.ratelimitConfigs).toEqual([]);
    expect(upstash.limit).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });

  it('does not hand back a hit for a request it limited', async () => {
    expect((await rateLimit('limited', ip, 1)).limited).toBe(false);
    const blocked = await rateLimit('limited', ip, 1);
    expect(blocked.limited).toBe(true);
    await blocked.release();
    expect((await rateLimit('limited', ip, 1)).limited).toBe(true);
  });

  it.each([
    ['KV_REST_API_URL', 'KV_REST_API_TOKEN'],
    ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'],
  ])('uses Upstash when %s and %s are set', async (url, tokenName) => {
    configure(url, tokenName);
    expect(await rateLimit('contact:send', ip)).toMatchObject({ limited: false });
    expect(upstash.redisConfigs).toEqual([
      expect.objectContaining({ url: 'https://example.upstash.io', token, retry: { retries: 1 } }),
    ]);
    expect(upstash.ratelimitConfigs).toEqual([
      expect.objectContaining({
        limiter: { tokens: 3, window: '600000 ms' },
        prefix: 'ratelimit',
        timeout: 1000,
        ephemeralCache: false,
      }),
    ]);
    expect(upstash.limit).toHaveBeenCalledWith(expect.stringMatching(/^contact:send:[\w-]{22}$/));
  });

  it('stores a keyed hash of the subject, never the subject itself', async () => {
    configure();
    await rateLimit('scope', ip);
    await rateLimit('scope', ip);
    await rateLimit('scope', `${ip}0`);
    const [a, b, c] = upstash.limit.mock.calls.map(([id]) => id as string);
    expect(a).not.toContain(ip);
    expect(a).toBe(b);
    expect(c).not.toBe(a);
    token = `${token}-rotated`;
    configure();
    await rateLimit('scope', ip);
    expect(upstash.limit.mock.calls.at(-1)?.[0]).not.toBe(a);
  });

  it('reuses one limiter per policy', async () => {
    configure();
    await rateLimit('one', ip);
    await rateLimit('two', ip);
    await rateLimit('three', ip, 20);
    expect(upstash.redisConfigs).toHaveLength(1);
    expect(upstash.ratelimitConfigs).toEqual([
      expect.objectContaining({ limiter: { tokens: 3, window: '600000 ms' } }),
      expect.objectContaining({ limiter: { tokens: 20, window: '600000 ms' } }),
    ]);
  });

  it('reports a limited request, and has nothing to hand back for it', async () => {
    configure();
    upstash.limit.mockResolvedValue({ success: false, reason: 'cacheBlock' });
    const hit = await rateLimit('scope', ip);
    expect(hit.limited).toBe(true);
    await hit.release();
    expect(upstash.limit).toHaveBeenCalledTimes(1);
  });

  it('hands a hit back with a negative rate', async () => {
    configure();
    const hit = await rateLimit('scope', ip);
    await hit.release();
    const id = upstash.limit.mock.calls[0]?.[0];
    expect(upstash.limit.mock.calls).toEqual([[id], [id, { rate: -1 }]]);
    expect(console.error).not.toHaveBeenCalled();
  });

  it.each([
    ['fails', () => upstash.limit.mockRejectedValue(new Error('down'))],
    ['times out', () => upstash.limit.mockResolvedValue(timedOut)],
  ])('counts in memory when Redis %s, and refunds there', async (_, breakRedis) => {
    configure();
    breakRedis();
    for (let i = 0; i < 2; i++) expect((await rateLimit('scope', ip)).limited).toBe(false);
    const third = await rateLimit('scope', ip);
    expect((await rateLimit('scope', ip)).limited).toBe(true);
    await third.release();
    expect((await rateLimit('scope', ip)).limited).toBe(false);
    expect(console.error).toHaveBeenCalledWith(
      'rateLimit: Redis unavailable, counting in memory',
      expect.any(Error),
    );
  });

  it('counts in memory, without logging the URL, when it is not a REST URL', async () => {
    configure();
    vi.stubEnv('KV_REST_API_URL', 'redis://default:secret@example.upstash.io:6379');
    for (let i = 0; i < 3; i++) expect((await rateLimit('scope', ip)).limited).toBe(false);
    expect((await rateLimit('scope', ip)).limited).toBe(true);
    expect(upstash.redisConfigs).toEqual([]);
    expect(upstash.limit).not.toHaveBeenCalled();
    expect(vi.mocked(console.error).mock.calls.flat().join()).not.toContain('secret');
    expect(console.error).toHaveBeenCalledWith(
      'rateLimit: the Redis REST URL must start with https://, so limits are per instance',
    );
  });

  it('counts in memory when the Redis client cannot be made', async () => {
    configure();
    upstash.redisThrows = true;
    for (let i = 0; i < 3; i++) expect((await rateLimit('scope', ip)).limited).toBe(false);
    expect((await rateLimit('scope', ip)).limited).toBe(true);
    expect(upstash.limit).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(
      'rateLimit: Redis unavailable, counting in memory',
      expect.any(Error),
    );
  });

  it.each([
    ['fails', () => upstash.limit.mockRejectedValueOnce(new Error('down'))],
    ['times out', () => upstash.limit.mockResolvedValueOnce(timedOut)],
  ])('logs a refund that %s instead of throwing', async (_, breakRedis) => {
    configure();
    const hit = await rateLimit('scope', ip);
    breakRedis();
    await expect(hit.release()).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledWith(
      'rateLimit: could not hand a hit back',
      expect.any(Error),
    );
  });

  it('says once, in Vercel production, that Redis is not configured', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    await rateLimit('scope', ip);
    await rateLimit('scope', ip);
    expect(console.error).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledWith(
      'rateLimit: Upstash Redis is not configured, so limits are per instance',
    );
  });
});

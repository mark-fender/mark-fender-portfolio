import { describe, expect, it, vi } from 'vitest';
import { strapiGet, type StrapiRequest } from './strapi';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// A clock that moves only when the client sleeps, so retries run instantly.
const setup = (responses: (Response | Error)[], options: Partial<StrapiRequest> = {}) => {
  let clock = 0;
  const send = vi.fn<typeof fetch>(async () => {
    const next = responses.shift();
    if (!next) throw new Error('no more responses');
    if (next instanceof Error) throw next;
    return next;
  });
  const sleep = vi.fn(async (ms: number) => {
    clock += ms;
  });
  const request: StrapiRequest = {
    baseUrl: 'https://cms.example.com',
    token: 'secret-token',
    tags: ['cms'],
    fetch: send,
    sleep,
    now: () => clock,
    ...options,
  };
  return { send, sleep, request };
};

describe('strapiGet', () => {
  it('sends the token and cache tags, and returns the body', async () => {
    const { send, request } = setup([json({ data: { ok: true } })]);
    await expect(strapiGet('projects?locale=en', request)).resolves.toEqual({ data: { ok: true } });
    const [url, init] = send.mock.calls[0]!;
    expect(String(url)).toBe('https://cms.example.com/api/projects?locale=en');
    expect(init?.headers).toEqual({ authorization: 'Bearer secret-token' });
    expect(init?.cache).toBe('force-cache');
    expect(init?.next).toEqual({ tags: ['cms'] });
  });

  it('keeps a path under the base URL', async () => {
    const { send, request } = setup([json({})], { baseUrl: 'https://example.com/cms/' });
    await strapiGet('travel', request);
    expect(String(send.mock.calls[0]![0])).toBe('https://example.com/cms/api/travel');
  });

  it('waits for a sleeping host: retries gateway errors and timeouts with backoff', async () => {
    const timeout = new DOMException('The operation timed out.', 'TimeoutError');
    const { send, sleep, request } = setup([
      json({}, 503),
      timeout,
      new TypeError('fetch failed'),
      json({}, 502),
      json({ data: 'awake' }),
    ]);
    await expect(strapiGet('travel', request)).resolves.toEqual({ data: 'awake' });
    expect(send).toHaveBeenCalledTimes(5);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([1000, 2000, 4000, 8000]);
  });

  it('caps the wait between attempts', async () => {
    const { sleep, request } = setup([...Array.from({ length: 6 }, () => json({}, 504)), json({})]);
    await strapiGet('travel', request);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([1000, 2000, 4000, 8000, 10_000, 10_000]);
  });

  it('gives up when the budget runs out, naming the last failure', async () => {
    const { request } = setup(
      Array.from({ length: 20 }, () => json({}, 503)),
      { budgetMs: 10_000 },
    );
    await expect(strapiGet('roles', request)).rejects.toThrow(
      'Strapi GET /api/roles did not answer within 10 s (last: status 503).',
    );
  });

  it('fails at once on an error that a retry will not fix, without leaking the token', async () => {
    for (const status of [401, 403, 500]) {
      const { send, request } = setup([json({ error: 'nope' }, status)]);
      const error = await strapiGet('projects', request).catch((e: Error) => e);
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe(`Strapi GET /api/projects returned ${status}.`);
      expect((error as Error).message).not.toContain('secret-token');
      expect(send).toHaveBeenCalledTimes(1);
    }
  });

  it('explains a 404', async () => {
    const { request } = setup([json({}, 404)]);
    await expect(strapiGet('travel?locale=sk', request)).rejects.toThrow(
      'returned 404: missing, or not published in that locale.',
    );
  });

  it('names a non-Error rejection', async () => {
    const { request } = setup([], { budgetMs: 0 });
    request.fetch = () => Promise.reject('socket hang up');
    await expect(strapiGet('travel', request)).rejects.toThrow('(last: socket hang up)');
  });
});

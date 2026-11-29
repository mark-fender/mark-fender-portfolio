import { beforeEach, describe, expect, it, vi } from 'vitest';

const { revalidateTag } = vi.hoisted(() => ({ revalidateTag: vi.fn() }));
vi.mock('next/cache', () => ({ revalidateTag }));

import { POST } from './route';

const HEADER = 'x-revalidate-secret';

const SECRET = 'a-long-random-secret';
const call = (headers: Record<string, string> = {}) =>
  POST(new Request('https://www.markfender.dev/api/revalidate', { method: 'POST', headers }));

beforeEach(() => {
  revalidateTag.mockReset();
  vi.stubEnv('REVALIDATE_SECRET', SECRET);
});

describe('POST /api/revalidate', () => {
  it('marks the cached CMS content stale when the secret matches', async () => {
    const response = await call({ [HEADER]: SECRET });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ revalidated: true });
    expect(revalidateTag).toHaveBeenCalledExactlyOnceWith('cms', 'max');
  });

  it('refuses a wrong or missing secret', async () => {
    for (const headers of [{ [HEADER]: 'guess' }, { [HEADER]: `${SECRET}x` }, {}] as Record<
      string,
      string
    >[]) {
      const response = await call(headers);
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ revalidated: false });
    }
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('stays shut while no secret is configured', async () => {
    vi.stubEnv('REVALIDATE_SECRET', '');
    const response = await call({ [HEADER]: '' });
    expect(response.status).toBe(503);
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});

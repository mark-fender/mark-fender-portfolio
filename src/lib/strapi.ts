// A GET against Strapi's REST API. The CMS runs on a free host that sleeps when idle and takes up
// to a minute to wake, so a request that times out or gets a gateway error is retried with backoff
// until the budget runs out. Any other error status fails at once.

export type StrapiRequest = {
  baseUrl: string;
  token: string;
  // Cache tags, so on-demand revalidation can drop the cached response.
  tags?: string[];
  attemptMs?: number;
  budgetMs?: number;
  // Injected by tests.
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

// 408 and 429 are worth another try; the gateway errors are what a waking host returns.
const RETRY_STATUS = new Set([408, 429, 502, 503, 504]);
const MAX_WAIT_MS = 10_000;

export class StrapiError extends Error {
  override name = 'StrapiError';
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const reasonOf = (error: unknown) =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error);

export const strapiGet = async (
  path: string,
  {
    baseUrl,
    token,
    tags = [],
    attemptMs = 20_000,
    budgetMs = 90_000,
    fetch: send = fetch,
    sleep = wait,
    now = Date.now,
  }: StrapiRequest,
): Promise<unknown> => {
  const url = new URL(`api/${path}`, baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`);
  const deadline = now() + budgetMs;
  for (let attempt = 0; ; attempt++) {
    let reason: string;
    try {
      const res = await send(url, {
        headers: { authorization: `Bearer ${token}` },
        cache: 'force-cache',
        next: { tags },
        signal: AbortSignal.timeout(attemptMs),
      });
      if (res.ok) return await res.json();
      if (!RETRY_STATUS.has(res.status))
        throw new StrapiError(
          `Strapi GET /api/${path} returned ${res.status}` +
            (res.status === 404 ? ': missing, or not published in that locale.' : '.'),
        );
      reason = `status ${res.status}`;
    } catch (error) {
      if (error instanceof StrapiError) throw error;
      reason = reasonOf(error);
    }
    const delay = Math.min(1000 * 2 ** attempt, MAX_WAIT_MS);
    if (now() + delay > deadline)
      throw new StrapiError(
        `Strapi GET /api/${path} did not answer within ${budgetMs / 1000} s (last: ${reason}).`,
      );
    await sleep(delay);
  }
};

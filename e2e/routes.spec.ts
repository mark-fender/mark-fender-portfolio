import { site } from '../src/content/site';
import { loadContent } from './cms';
import { expect, test } from './fixtures';

for (const locale of ['en', 'sk'] as const) {
  test(`${locale}: search and share metadata identify the canonical language`, async ({ page }) => {
    const { profile } = await loadContent();
    await page.goto(locale === 'en' ? '/' : '/sk');
    await expect(page).toHaveTitle(site.name);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      profile.description[locale],
    );
    const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
    expect(new URL(canonical!).pathname).toBe(locale === 'en' ? '/' : '/sk');
    for (const language of ['en', 'sk', 'x-default']) {
      await expect(page.locator(`link[rel="alternate"][hreflang="${language}"]`)).toHaveCount(1);
    }
    await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute(
      'content',
      locale === 'en' ? 'en_US' : 'sk_SK',
    );
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
      'content',
      'summary_large_image',
    );
    const person = JSON.parse(await page.locator('script[type="application/ld+json"]').innerText());
    expect(person).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'Person',
      name: site.name,
      description: profile.description[locale],
      sameAs: profile.socials.map(({ href }) => href),
    });
  });
}

test('public service and crawler endpoints return the expected response contracts', async ({
  request,
}) => {
  const listening = await request.get('/api/listening');
  expect(listening.ok()).toBe(true);
  expect(await listening.json()).toBeNull();
  expect(listening.headers()['cache-control']).toBe(
    'public, s-maxage=30, stale-while-revalidate=30',
  );
  const robots = await request.get('/robots.txt');
  expect(robots.ok()).toBe(true);
  expect(await robots.text()).toContain('Allow: /');
  expect(await robots.text()).toMatch(/Sitemap: https?:\/\/[^\s]+\/sitemap\.xml/);
  const sitemap = await request.get('/sitemap.xml');
  expect(sitemap.ok()).toBe(true);
  expect(sitemap.headers()['content-type']).toContain('xml');
  expect(await sitemap.text()).toMatch(/<loc>https?:\/\/[^<]+\/sk<\/loc>/);
  expect(await sitemap.text()).toContain('hreflang="en"');
  expect(await sitemap.text()).toContain('hreflang="sk"');
  expect((await request.get('/de')).status()).toBe(404);
});

test('each language has a generated share image at the advertised size', async ({ request }) => {
  for (const locale of ['en', 'sk']) {
    const response = await request.get(`/${locale}/opengraph-image`);
    expect(response.ok()).toBe(true);
    expect(response.headers()['content-type']).toContain('image/png');
    const png = await response.body();
    expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
  }
});

test('the content security policy blocks other origins and inline event handlers', async ({
  page,
  pageErrors,
}) => {
  for (const path of ['/', '/sk']) {
    const response = await page.goto(path);
    expect(response!.headers()['content-security-policy']).toContain("default-src 'self'");
    const blocked = await page.evaluate(
      () =>
        new Promise<string[]>((resolve) => {
          const seen: string[] = [];
          document.addEventListener('securitypolicyviolation', ({ effectiveDirective }) => {
            seen.push(effectiveDirective);
            if (seen.length === 2) resolve(seen.sort());
          });
          // .invalid never resolves, and the policy stops the request before it is sent.
          fetch('https://example.invalid/').catch(() => {});
          const target = document.createElement('div');
          target.setAttribute('onclick', 'window.handlerRan = true');
          document.body.append(target);
          target.click();
        }),
    );
    expect(blocked).toEqual(['connect-src', 'script-src-attr']);
    expect(await page.evaluate(() => 'handlerRan' in window)).toBe(false);
  }
  // The browser logs each blocked attempt as a console error; any other error still fails the test.
  const expected = (error: string) =>
    error.includes('example.invalid') || error.includes('inline event handler');
  pageErrors.splice(0, pageErrors.length, ...pageErrors.filter((error) => !expected(error)));
});

import { test as base, expect } from '@playwright/test';
import { INTRO_STORAGE_KEY } from '../src/features/intro/boot';

// Every spec imports `test` from here: any console.error or uncaught page error
// (hydration mismatches included) fails the test.
// The intro loader plays only in specs that opt in with test.use({ intro: true }).
export const test = base.extend<{ pageErrors: string[]; intro: boolean; introPlayed: void }>({
  intro: [false, { option: true }],
  introPlayed: [
    async ({ page, intro }, use) => {
      if (!intro)
        await page.addInitScript((key) => sessionStorage.setItem(key, '1'), INTRO_STORAGE_KEY);
      await use();
    },
    { auto: true },
  ],
  pageErrors: [
    async ({ page }, use) => {
      // Vercel Analytics / Speed Insights scripts only exist on Vercel; locally they 404.
      await page.route('**/_vercel/**', (route) =>
        route.fulfill({ contentType: 'text/javascript', body: '' }),
      );
      await page.route('**/api/listening', (route) => route.fulfill({ json: null }));
      const errors: string[] = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text());
      });
      page.on('pageerror', (error) => errors.push(error.message));
      await use(errors);
      expect(errors, 'console errors / page errors').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

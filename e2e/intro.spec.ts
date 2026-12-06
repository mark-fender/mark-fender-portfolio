import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

test.use({ intro: true });

const overlay = '[data-intro-overlay]';

// Input only skips while the overlay is up (until 1.65 s), so act as soon as the boot script ran.
const introStarted = (page: Page) =>
  page.waitForFunction(() => document.documentElement.hasAttribute('data-intro'));

test('plays once per session', async ({ page }) => {
  // The intro runs from first paint, not from `load`, which can come after it has ended.
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('data-intro', '');
  await expect(page.locator(overlay)).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).not.toHaveAttribute('data-intro');
  await expect(page.locator(overlay)).toBeHidden();
});

test('reduced motion shows the page without an intro', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('html')).not.toHaveAttribute('data-intro');
  await expect(page.locator(overlay)).toBeHidden();
});

test('ends by itself', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator(overlay)).toBeHidden({ timeout: 3000 });
  await expect(page.locator('html')).not.toHaveAttribute('data-intro', { timeout: 6000 });
});

test('Tab skips the intro and focuses the skip link', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Keyboard navigation is a desktop concern.');
  await page.goto('/', { waitUntil: 'commit' });
  await introStarted(page);
  await page.keyboard.press('Tab');
  await expect(page.locator('html')).toHaveAttribute('data-intro-skip', '');
  const skipLink = page.getByRole('link', { name: 'Skip to content' });
  await expect(skipLink).toBeFocused();
  const onTop = await skipLink.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === el;
  });
  expect(onTop).toBe(true);
});

test('lockup fits at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  const box = await page.locator(`${overlay} svg`).boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
});

test('the intro never scrolls the page sideways', async ({ page }) => {
  // Sample every frame from first paint until the intro is over: the widest overflow seen.
  await page.addInitScript(() => {
    const w = window as unknown as { maxOverflowX: number };
    w.maxOverflowX = 0;
    const sample = () => {
      const root = document.documentElement;
      w.maxOverflowX = Math.max(w.maxOverflowX, root.scrollWidth - root.clientWidth);
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.goto('/', { waitUntil: 'commit' });
  await introStarted(page);
  await expect(page.locator('html')).not.toHaveAttribute('data-intro', { timeout: 6000 });
  expect(
    await page.evaluate(() => (window as unknown as { maxOverflowX: number }).maxOverflowX),
  ).toBe(0);
});

const delays = (selector: string) =>
  `Array.from(document.querySelector(${JSON.stringify(selector)})?.getAnimations() ?? [], (a) => Number(a.effect?.getTiming().delay ?? 0))`;

test('hero entrance waits for the intro', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const h1 = await page.evaluate<number[]>(delays('h1'));
  const portrait = await page.evaluate<number[]>(delays('#home figure img'));
  const contour = await page.evaluate<number[]>(delays('[data-contours] path'));
  expect(Math.min(...h1)).toBeGreaterThanOrEqual(1150);
  expect(Math.min(...portrait)).toBeGreaterThanOrEqual(1250);
  expect(Math.min(...contour)).toBeGreaterThanOrEqual(1150);
});

test('skip starts the entrance at once', async ({ page }) => {
  await page.goto('/', { waitUntil: 'commit' });
  await introStarted(page);
  await page.keyboard.press('Shift');
  await expect(page.locator('html')).toHaveAttribute('data-intro-skip', '');
  const allLit = () =>
    page.evaluate(() => {
      const h1 = document.querySelector('h1')!;
      const color = getComputedStyle(h1).color;
      return Array.from(h1.querySelectorAll('span')).every(
        (s) => getComputedStyle(s).color === color,
      );
    });
  // The last word finishes ~1.12 s after a skip; poll often so the 1.5 s bound is what's tested.
  await expect.poll(allLit, { timeout: 1500, intervals: [100] }).toBe(true);
});

test('language switch after the intro has no entrance delay', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).not.toHaveAttribute('data-intro', { timeout: 6000 });
  await page.getByRole('link', { name: /switch to Slovak/ }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'sk');
  const running = await page.evaluate(() =>
    document
      .querySelector('h1')!
      .getAnimations({ subtree: true })
      .filter((a) => a.playState === 'running')
      .map((a) => Number(a.effect?.getTiming().delay ?? 0)),
  );
  for (const delay of running) expect(delay).toBeLessThan(1000);
});

test('footer has no wordmark', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('footer')).not.toContainText('markfender');
});

test('input after the hand-off leaves the hero as it is', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  await page.keyboard.press('Shift');
  await page.waitForTimeout(100);
  // One snapshot, not a retrying assertion: the 5 s cleanup would mask a rewind.
  const state = await page.evaluate(() => ({
    skipped: document.documentElement.hasAttribute('data-intro-skip'),
    introOpacity: getComputedStyle(document.querySelector('#home p')!).opacity,
  }));
  expect(state).toEqual({ skipped: false, introOpacity: '1' });
});

test('a skip also ends the page settle', async ({ page }) => {
  await page.goto('/', { waitUntil: 'commit' });
  await introStarted(page);
  await page.keyboard.press('Shift');
  await expect(page.locator('html')).toHaveAttribute('data-intro-skip', '');
  const settling = await page.evaluate(
    () => document.querySelector('main')!.getAnimations().length,
  );
  expect(settling).toBe(0);
});

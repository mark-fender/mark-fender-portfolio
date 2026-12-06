import { expect, test } from './fixtures';

test.use({ intro: true });

const overlay = '[data-intro-overlay]';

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
  await page.goto('/');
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

import { expect, test } from './fixtures';

test.use({ reducedMotion: 'reduce' });

test('scrolling updates the active section', async ({ page, isMobile }) => {
  await page.goto('/');
  for (const [id, label] of [
    ['skills', 'Skills'],
    ['off-the-clock', 'Off the clock'],
    ['experience', 'Experience'],
  ]) {
    await page.locator(`#${id}`).evaluate((el) => {
      const { top, height } = el.getBoundingClientRect();
      window.scrollTo({
        top: scrollY + top + height / 2 - innerHeight / 2,
        behavior: 'instant',
      });
    });
    const menu = page.getByRole('button', { name: 'Open menu' });
    // No scroll into view: it counts <html>'s scroll padding as off screen, so it would scroll
    // the page to centre the sticky header's button and move the section under test.
    if (isMobile) await menu.click({ scroll: 'none' });
    const nav = page.getByRole('navigation', { name: 'Primary', exact: true });
    await expect(nav.locator('a[aria-current]')).toHaveText(label!);
    if (isMobile) {
      // Where the section sits on screen; content loading above it may still move scrollY.
      const top = () => page.locator(`#${id}`).evaluate((el) => el.getBoundingClientRect().top);
      const before = await top();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
      // Dismissing hands focus back to the trigger without scrolling the page to it.
      await expect(menu).toBeFocused();
      expect(Math.abs((await top()) - before)).toBeLessThan(2);
    }
  }
});

test('both local clocks update across a minute boundary', async ({ page }) => {
  const now = new Date('2026-11-15T11:59:30Z');
  await page.clock.install({ time: new Date('2026-11-15T11:59:00Z') });
  await page.clock.pauseAt(now);
  await page.goto('/');
  // The readable time; the rolling digit columns beside it are hidden from assistive tech.
  const clocks = page.locator('time > .sr-only');
  await expect(clocks).toHaveCount(2);
  await expect(clocks).toHaveText(['12:59 CET', '12:59 CET']);
  await page.clock.fastForward(30_000);
  await expect(clocks).toHaveText(['13:00 CET', '13:00 CET']);
});

test('hero and footer clocks roll only the digits that change, together', async ({ page }) => {
  // 10:59:58 in Bratislava (CET), whatever the machine's own zone.
  // Paused, so a slow page load can't cross the minute before the first assertions.
  await page.clock.install({ time: new Date('2026-11-29T09:59:00Z') });
  await page.clock.pauseAt(new Date('2026-11-29T09:59:58Z'));
  await page.goto('/');
  const hero = page.locator('#home time');
  const footer = page.locator('footer time');
  await expect(hero.locator('.sr-only')).toHaveText('10:59 CET');
  await expect(footer.locator('.sr-only')).toHaveText('10:59 CET');
  const columns = (clock: typeof hero) =>
    clock
      .locator('[aria-hidden] > span > span')
      .evaluateAll((els) => els.map((el) => (el as HTMLElement).style.transform));
  const before = await columns(hero);
  // Each column holds 0–9 twice, so one digit is 5% of it.
  expect(before).toEqual([
    'translateY(-5%)',
    'translateY(0%)',
    'translateY(-25%)',
    'translateY(-45%)',
  ]);
  await page.clock.runFor(3_000);
  await expect(hero.locator('.sr-only')).toHaveText('11:00 CET');
  await expect(footer.locator('.sr-only')).toHaveText('11:00 CET');
  const after = await columns(hero);
  expect(after.map((t, i) => t !== before[i])).toEqual([false, true, true, true]);
  // The wrapped minutes roll on into the second run, then settle back on the first one.
  const settled = ['translateY(-5%)', 'translateY(-5%)', 'translateY(0%)', 'translateY(0%)'];
  await expect.poll(() => columns(hero)).toEqual(settled);
  await expect.poll(() => columns(footer)).toEqual(settled);
});

import { ui } from '../src/content/ui';
import { expect, test } from './fixtures';

for (const locale of ['en', 'sk'] as const) {
  const copy = ui[locale].contact;
  const path = locale === 'en' ? '/' : '/sk';

  test(`${locale}: contact validates required fields and email accessibly without submitting`, async ({
    page,
  }) => {
    let submissions = 0;
    page.on('request', (request) => {
      if (request.method() === 'POST') submissions++;
    });
    await page.goto(path);
    const form = page.locator('#contact form');
    const name = form.getByRole('textbox', { name: copy.form.name, exact: true });
    const email = form.getByRole('textbox', { name: copy.form.email, exact: true });
    const message = form.getByRole('textbox', { name: copy.form.message, exact: true });
    const submit = form.getByRole('button', { name: copy.form.send, exact: true });
    await submit.click();
    await expect(form.getByText(copy.form.required, { exact: true })).toHaveCount(3);
    for (const field of [name, email, message]) {
      await expect(field).toHaveAttribute('aria-invalid', 'true');
    }
    for (const field of [name, email]) {
      await expect(field).toHaveAccessibleDescription(copy.form.required);
    }
    await expect(message).toHaveAccessibleDescription(`${copy.form.required} 0 / 1000`);
    await expect(name).toBeFocused();
    await name.fill('A reader');
    await email.fill('invalid-address');
    await message.fill('I would like to discuss a project.');
    for (const field of [name, email, message]) {
      await expect(field).not.toHaveAttribute('aria-invalid');
    }
    await submit.click();
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await expect(email).toHaveAccessibleDescription(copy.form.invalidEmail);
    await email.fill('reader@example.com');
    await expect(email).not.toHaveAttribute('aria-describedby');
    expect(submissions).toBe(0);
    await expect(page).not.toHaveURL(/senderName|senderEmail|message=/);
  });

  test(`${locale}: message counter and input limits match the form constraints`, async ({
    page,
  }) => {
    await page.goto(path);
    const form = page.locator('#contact form');
    const name = form.getByRole('textbox', { name: copy.form.name, exact: true });
    const email = form.getByRole('textbox', { name: copy.form.email, exact: true });
    const message = form.getByRole('textbox', { name: copy.form.message, exact: true });
    await expect(name).toHaveAttribute('maxlength', '100');
    await expect(email).toHaveAttribute('maxlength', '150');
    await expect(message).toHaveAttribute('maxlength', '1000');
    await expect(form.getByText('0 / 1000', { exact: true })).toBeVisible();
    await message.fill('Hello');
    await expect(form.getByText('5 / 1000', { exact: true })).toBeVisible();
    await message.fill('x'.repeat(1001));
    await expect(message).toHaveValue('x'.repeat(1000));
    await expect(form.getByText('1000 / 1000', { exact: true })).toBeVisible();
    await message.clear();
    await expect(form.getByText('0 / 1000', { exact: true })).toBeVisible();
  });

  test(`${locale}: an unavailable mail service preserves the message for retry`, async ({
    page,
  }, testInfo) => {
    await page.setExtraHTTPHeaders({
      'x-real-ip': `contact-${locale}-${testInfo.project.name}-${testInfo.retry}`,
    });
    await page.goto(path);
    const form = page.locator('#contact form');
    await form.getByLabel(copy.form.name, { exact: true }).fill('A reader');
    await form.getByLabel(copy.form.email, { exact: true }).fill('reader@example.com');
    await form
      .getByLabel(copy.form.message, { exact: true })
      .fill('Please keep this message when sending fails.');
    await form.getByRole('button', { name: copy.form.send, exact: true }).click();
    await expect(page.getByText(copy.errors.notConfigured, { exact: true })).toBeVisible();
    await expect(form.getByLabel(copy.form.name, { exact: true })).toHaveValue('A reader');
    await expect(form.getByLabel(copy.form.email, { exact: true })).toHaveValue(
      'reader@example.com',
    );
    await expect(form.getByLabel(copy.form.message, { exact: true })).toHaveValue(
      'Please keep this message when sending fails.',
    );
    await expect(form.getByRole('button', { name: copy.form.send, exact: true })).toBeEnabled();
  });

  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test(`${locale}: Send shows a spinner, then Sent until the visitor types (${reducedMotion} motion)`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion });
      // Hold the server action so the sending state can be inspected, then let it through.
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      let posts = 0;
      await page.route('**/*', async (route) => {
        if (route.request().method() !== 'POST') return route.fallback();
        posts++;
        await held;
        await route.continue();
      });
      await page.goto(path);
      const form = page.locator('#contact form');
      const name = form.getByLabel(copy.form.name, { exact: true });
      await name.fill('A reader');
      await form.getByLabel(copy.form.email, { exact: true }).fill('reader@example.com');
      await form.getByLabel(copy.form.message, { exact: true }).fill('A successful submission.');
      // The honeypot returns success without sending mail, exercising the real action safely.
      await form.locator('[name=website]').evaluate((el: HTMLInputElement) => {
        el.value = 'https://bot.example';
      });
      const button = form.locator('button[type=submit]');
      const fits = () => button.evaluate((el) => el.scrollWidth <= el.clientWidth);
      await expect.poll(fits).toBe(true);
      await button.scrollIntoViewIfNeeded();
      await button.click();

      await expect(button).toHaveAccessibleName(copy.form.sending);
      await expect(button).toHaveAttribute('aria-disabled', 'true');
      await expect.poll(() => button.evaluate((el) => (el as HTMLElement).offsetWidth)).toBe(50);
      await button.click({ force: true });
      release();

      await expect(button).toHaveAccessibleName(copy.form.sent);
      await expect(button).toBeDisabled();
      await expect(form.getByRole('status')).toHaveText(copy.form.success);
      await expect.poll(fits).toBe(true);
      expect(posts).toBe(1);
      for (const label of [copy.form.name, copy.form.email, copy.form.message]) {
        await expect(form.getByLabel(label, { exact: true })).toBeEmpty();
      }
      await expect(form.getByText('0 / 1000', { exact: true })).toBeVisible();
      // No reset, undo or "send another" control beside it.
      await expect(form.getByRole('button')).toHaveCount(1);

      await name.fill('A');
      await expect(button).toHaveAccessibleName(copy.form.send);
      await expect(button).toBeEnabled();
      await expect.poll(fits).toBe(true);
    });

    test(`${locale}: a failed request returns Send to idle with the input kept (${reducedMotion} motion)`, async ({
      page,
      pageErrors,
    }) => {
      await page.emulateMedia({ reducedMotion });
      await page.route('**/*', (route) =>
        route.request().method() === 'POST' ? route.fulfill({ status: 500 }) : route.fallback(),
      );
      await page.goto(path);
      const form = page.locator('#contact form');
      await form.getByLabel(copy.form.name, { exact: true }).fill('A reader');
      await form.getByLabel(copy.form.email, { exact: true }).fill('reader@example.com');
      await form.getByLabel(copy.form.message, { exact: true }).fill('Keep this text.');
      const button = form.locator('button[type=submit]');
      await button.scrollIntoViewIfNeeded();
      await button.click();
      await expect(form.getByRole('alert')).toHaveText(copy.form.offline);
      await expect(button).toHaveAccessibleName(copy.form.send);
      await expect(button).toBeEnabled();
      await expect(form.getByLabel(copy.form.name, { exact: true })).toHaveValue('A reader');
      await expect(form.getByLabel(copy.form.email, { exact: true })).toHaveValue(
        'reader@example.com',
      );
      await expect(form.getByLabel(copy.form.message, { exact: true })).toHaveValue(
        'Keep this text.',
      );
      // The browser logs the mocked 500 itself; that one is expected.
      const expected = (e: string) => e.includes('status of 500');
      pageErrors.splice(0, pageErrors.length, ...pageErrors.filter((e) => !expected(e)));
    });
  }
}

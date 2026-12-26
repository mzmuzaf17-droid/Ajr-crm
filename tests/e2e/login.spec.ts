import { expect, PASSWORD, test } from './helpers';

/** U38: the sign-in page with the AJR logo. */

for (const size of [
  { width: 375, height: 667 },
  { width: 768, height: 1024 },
  { width: 1366, height: 768 },
])
  test(`U38 the sign-in form is whole on the first screen at ${size.width}×${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('/kirish');
    await expect(page.getByRole('heading', { level: 1, name: /^Xayrli (tong|kun|kech)!$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Kirish' })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(size.width);
  });

test('U38 after a wrong password the login stays and the cursor is in the password field', async ({ page }) => {
  await page.goto('/kirish');
  await page.getByLabel('Login').fill('yoq-odam');
  await page.getByLabel('Parol').fill(`${PASSWORD}x`);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: 'Login yoki parol noto‘g‘ri' })).toBeVisible();
  await expect(page.getByLabel('Login')).toHaveValue('yoq-odam');
  await expect(page.getByLabel('Parol')).toBeFocused();
  await expect(page.getByLabel('Parol')).toHaveAttribute('aria-invalid', 'true');
});

test('U38 nothing moves for a person who asked for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/kirish');
  await expect(page.getByRole('img', { name: 'AJR' })).toBeVisible();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test('U39 the browser and the phone get the icon before anyone signs in', async ({ request }) => {
  for (const path of ['/icon.png', '/apple-icon.png']) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(200);
    expect(res.headers()['content-type'], path).toContain('image/png');
  }
});

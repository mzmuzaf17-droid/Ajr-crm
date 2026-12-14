// MVP step 3 (docs/loyiha.md 17): every role gets its own menu; order roles never reach lead pages.
import { expect, login, test } from './helpers';

const menu = (page: import('@playwright/test').Page) =>
  page.getByRole('navigation', { name: 'Asosiy menyu' }).first().getByRole('link');

for (const [user, subtitle, items] of [
  ['logistika', 'Tasdiqlangan buyurtmalar, barcha xonalardan.', ['Buyurtmalar']],
  ['kuryer', 'Sizga berilgan buyurtmalar.', ['Buyurtmalar']],
  ['buxgalter', 'Muvaffaqiyatli buyurtmalar, barcha xonalardan.', ['Buyurtmalar', 'Hisobot']],
] as const) {
  test(`${user}: only the orders menu, lead pages are closed`, async ({ page }) => {
    await login(page, user);
    await expect(page.getByText(subtitle)).toBeVisible();
    await expect(menu(page)).toHaveText([...items]);
    await expect(page.getByRole('button', { name: /Yangi lid/ })).toHaveCount(0);
    for (const path of ['/lidlar', '/vazifalar', '/analitika', '/sozlamalar']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/buyurtmalar$/);
    }
    expect((await page.request.get('/api/eksport')).status()).toBe(403);
    await page.goto('/profil');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });
}

test('operator: lead menu plus orders', async ({ page }) => {
  await login(page, 'operator');
  await expect(menu(page)).toContainText(['Dashboard', 'Lidlar', 'Vazifalar', 'Buyurtmalar']);
  await page.goto('/buyurtmalar');
  await expect(page.getByText('Sizning lidlaringiz buyurtmalari.')).toBeVisible();
});

// B1.3 (docs/loyiha.md 17): buyout (vykup) report on Analitika.
import { expect, login, test } from './helpers';

const num = (s: string) => Number(s.replace(/[^0-9]/g, ''));

test('B1.3: Analitika shows buyout % and confirmed vs delivered sums; every cut adds up to the totals', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page, 'admin');
  await page.goto('/analitika?davr=30&bolim=batafsil');

  const box = page.getByRole('region', { name: 'Yetkazish va vykup' });
  await expect(box).toBeVisible();
  const total = box.getByTestId('buyout-total');
  const handed = num(await total.getAttribute('data-handed').then(String));
  const delivered = num(await total.getAttribute('data-delivered').then(String));
  expect(handed).toBeGreaterThan(0);
  expect(delivered).toBeGreaterThan(0);
  await expect(box.getByTestId('buyout-kpi')).toHaveText(`${Math.round((100 * delivered) / handed)}%`);

  // By operator: pay on both bases, side by side.
  await expect(box.getByRole('columnheader', { name: 'Oylik (tasdiqlangan)' })).toBeVisible();
  await expect(box.getByRole('columnheader', { name: 'Oylik (yetkazilgan)' })).toBeVisible();
  const sumRows = async () =>
    box
      .locator('tbody tr[data-handed]')
      .evaluateAll((rows) => rows.reduce((s, r) => s + Number(r.getAttribute('data-handed')), 0));
  expect(await sumRows()).toBe(handed);

  for (const [cut, name] of [
    ['Kuryer', 'Demo kuryer Anvar'],
    ['Mahsulot', null],
    ['Manba', null],
    ['Viloyat', null],
  ] as const) {
    await box.getByRole('link', { name: cut, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`kesim=`));
    await expect(box.getByRole('link', { name: cut, exact: true })).toHaveAttribute('aria-current', 'page');
    if (name) await expect(box.getByRole('row', { name: new RegExp(name) })).toBeVisible();
    expect(await sumRows(), cut).toBe(handed);
    await expect(box.getByRole('columnheader', { name: 'Oylik (tasdiqlangan)' })).toHaveCount(0);
  }

  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const size of [
      { width: 1366, height: 768 },
      { width: 1920, height: 1080 },
    ]) {
      await page.setViewportSize(size);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(wide, `${scheme} ${size.width}×${size.height}`).toBe(false);
    }
  }

  // U41: an operator has the simple page: the same share of own orders in one card, no tables.
  await page.emulateMedia({ colorScheme: 'light' });
  await login(page);
  await page.goto('/analitika?davr=30');
  await expect(page.locator('[data-kpis]')).toContainText('Mijoz olib qoldi (vykup)');
  await expect(page.locator('main table')).toHaveCount(0);
  expect(errors).toEqual([]);
});

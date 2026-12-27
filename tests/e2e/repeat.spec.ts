// B2.2 (docs/loyiha.md 17): repeat purchases and LTV on Analitika, in the old-customer list and on the card.
import { cardTab, expect, login, test } from './helpers';

const num = (s: string | null) => Number((s ?? '').replace(/[^0-9]/g, ''));

test('B2.2: Analitika shows repeat % and LTV; old customers and the card show what a customer paid', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page, 'admin');
  await page.goto('/analitika?davr=30&bolim=batafsil');

  const box = page.getByRole('region', { name: 'Qayta xarid va LTV' });
  await expect(box).toBeVisible();
  const total = box.getByTestId('repeat-total');
  const buyers = num(await total.getAttribute('data-buyers'));
  const repeat = num(await total.getAttribute('data-repeat'));
  const sum = num(await total.getAttribute('data-sum'));
  expect(buyers).toBeGreaterThan(0);
  expect(repeat).toBeGreaterThan(0);
  await expect(box.getByTestId('repeat-kpi')).toHaveText(`${Math.round((100 * repeat) / buyers)}%`);

  // Money adds up in every cut; this table's cut does not move the buyout table's cut.
  const rowsSum = () =>
    box
      .locator('tbody tr[data-sum]')
      .evaluateAll((rows) => rows.reduce((s, r) => s + Number(r.getAttribute('data-sum')), 0));
  expect(await rowsSum()).toBe(sum);
  for (const cut of ['Mahsulot', 'Manba', 'Viloyat']) {
    await box.getByRole('link', { name: cut, exact: true }).click();
    await expect(box.getByRole('link', { name: cut, exact: true })).toHaveAttribute('aria-current', 'page');
    expect(await rowsSum(), cut).toBe(sum);
  }
  const buyout = page.getByRole('region', { name: 'Yetkazish va vykup' });
  await expect(buyout.getByRole('link', { name: 'Operator', exact: true })).toHaveAttribute('aria-current', 'page');
  // The period filter keeps the chosen cut.
  await page.getByRole('link', { name: '7 kun', exact: true }).click();
  await expect(page).toHaveURL(/davr=hafta/);
  await expect(box.getByRole('link', { name: 'Viloyat', exact: true })).toHaveAttribute('aria-current', 'page');

  const fits = async (what: string) => {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const size of [
        { width: 1366, height: 768 },
        { width: 1920, height: 1080 },
      ]) {
        await page.setViewportSize(size);
        const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        expect(wide, `${what} ${scheme} ${size.width}`).toBe(false);
      }
    }
  };
  await fits('analitika');

  // An operator: old customers → a customer who bought twice → the same numbers on the card.
  await login(page);
  await page.goto('/baza/xaridorlar');
  await expect(page.getByRole('columnheader', { name: 'Jami to‘lagan' })).toBeVisible();
  await fits('xaridorlar');
  const row = page
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name: '2 marta', exact: true }) })
    .first();
  await expect(row).toBeVisible();
  const paid = (await row.getByRole('cell').last().textContent())!.trim();
  await row.getByRole('link').first().click();
  await page.locator('a[href^="/lid/"]').first().click();
  await cardTab(page, 'Zakazlar').click();
  const ltv = page.getByTestId('customer-ltv');
  await expect(ltv).toContainText('Mijoz olgan: 2 marta');
  expect(num((await ltv.textContent())!.split('to‘lagan')[1]!)).toBe(num(paid));
  await fits('karta');
  expect(errors).toEqual([]);
});

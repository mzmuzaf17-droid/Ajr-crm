import { expect, login, test } from './helpers';

/** docs/loyiha.md, "UX tuzatish 4 (2026-12-19)": U25 board and card look. */

test('U25 board: a wide screen uses the whole width and shows seven whole lanes', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await login(page);
  await page.goto('/lidlar');
  const board = page.getByRole('region', { name: 'Kanban ustunlari' });
  await expect(board).toBeVisible();
  const r = (await board.boundingBox())!;
  const sidebar = (await page.getByRole('complementary', { name: 'Yon panel' }).boundingBox())!;
  expect(r.x - (sidebar.x + sidebar.width)).toBeLessThan(40);
  expect(1920 - (r.x + r.width)).toBeLessThan(40);
  const whole = await board.evaluate((el) => {
    const v = el.getBoundingClientRect();
    return Array.from(el.querySelectorAll(':scope > [data-stage]')).filter((lane) => {
      const l = lane.getBoundingClientRect();
      return l.left >= v.left - 2 && l.right <= v.right + 2;
    }).length;
  });
  expect(whole).toBe(7);
});

test('U25 card: on a wide screen the history and the note box do not stretch over the whole pane', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await login(page);
  await page.goto('/lidlar');
  await page
    .getByRole('button', { name: /kartani ochish/ })
    .first()
    .click();
  const pane = (await page.getByRole('region', { name: 'Mijoz faoliyati' }).boundingBox())!;
  // The bordered box around the note field.
  const note = await page.getByLabel('Ichki izoh').evaluate((el) => {
    let box: HTMLElement | null = el.parentElement;
    while (box && getComputedStyle(box).borderTopWidth === '0px') box = box.parentElement;
    const r = box!.getBoundingClientRect();
    return { x: r.x, width: r.width };
  });
  const day = (await page.locator('[data-history-items]').boundingBox())!;
  for (const box of [note, day]) {
    expect(box.width).toBeLessThanOrEqual(1160);
    // In the middle of the pane, not stuck to its left side.
    const left = box.x - pane.x;
    const right = pane.x + pane.width - (box.x + box.width);
    expect(Math.abs(left - right)).toBeLessThan(160);
  }
});

test('U25 card: on a phone a new lead has no tall empty history, and the header reads on one line', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Telefon kartasi');
  await dialog.getByLabel('Telefon').fill('97 004 71 99');
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Telefon kartasi' })).toBeVisible();

  const activity = (await page.getByRole('region', { name: 'Mijoz faoliyati' }).boundingBox())!;
  expect(activity.height).toBeLessThan(420);

  // Who owns the lead is part of the short line under the name, not a badge on a line of its own.
  const meta = page.locator('[data-card-meta]');
  await expect(meta).toHaveText(/^Siz yaratgan · 0 qo‘ng‘iroq · .+ oldin kelgan$/);
  expect((await meta.boundingBox())!.height).toBeLessThanOrEqual(42);
  await page.setViewportSize({ width: 1920, height: 1080 });
  expect((await meta.boundingBox())!.height).toBeLessThanOrEqual(22);
});

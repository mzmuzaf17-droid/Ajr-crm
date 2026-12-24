import { clientPane, composer, expect, login, newLeadCard, talk, test } from './helpers';

/** docs/loyiha.md, "UX tuzatish 4 (2026-12-19)": U25 board and card look. */

test('U25 board: a wide screen uses the whole width: six whole lanes next to the open panel, seven when it is folded', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await login(page);
  await page.goto('/lidlar');
  const board = page.getByRole('region', { name: 'Kanban ustunlari' });
  await expect(board).toBeVisible();
  const r = (await board.boundingBox())!;
  const sidebar = (await page.getByRole('complementary', { name: 'Yon panel' }).boundingBox())!;
  expect(r.x - (sidebar.x + sidebar.width)).toBeLessThan(40);
  expect(1920 - (r.x + r.width)).toBeLessThan(40);
  const whole = () =>
    board.evaluate((el) => {
      const v = el.getBoundingClientRect();
      return Array.from(el.querySelectorAll(':scope > [data-stage]')).filter((lane) => {
        const l = lane.getBoundingClientRect();
        return l.left >= v.left - 2 && l.right <= v.right + 2;
      }).length;
    });
  expect(await whole()).toBe(6);
  await page.getByRole('button', { name: 'Panelni yig‘ish' }).click();
  await expect.poll(whole).toBe(7);
});

test('U25 card: on a wide screen the talk and the note box share both edges', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await login(page);
  await page.goto('/lidlar');
  await page
    .getByRole('button', { name: /kartani ochish/ })
    .first()
    .click();
  await expect(composer(page)).toBeVisible();
  // The shell's left padding slides away when the card opens: measure once it has stopped.
  await expect.poll(async () => (await clientPane(page).boundingBox())!.x).toBeLessThan(13);
  const day = (await talk(page).locator('section').first().boundingBox())!;
  const note = (await page.locator('[data-dock]').boundingBox())!;
  expect(Math.abs(day.x - note.x)).toBeLessThanOrEqual(4);
  expect(Math.abs(day.x + day.width - (note.x + note.width))).toBeLessThanOrEqual(16);
});

test('U25 card: on a phone the line under the name is short and stays on one line', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await newLeadCard(page, 'E2E Telefon kartasi', '97 004 71 99');
  const line = clientPane(page).locator('[data-owner-tag]');
  await expect(line).toHaveText('Yangi mijoz, mas’ul Siz');
  expect((await line.boundingBox())!.height).toBeLessThanOrEqual(24);
});

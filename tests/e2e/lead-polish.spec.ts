import type { Page } from '@playwright/test';
import { expect, login, test } from './helpers';

/** docs/loyiha.md, "UX tuzatish 3 (2026-12-19)": U24 lead card and board. */

async function newLeadCard(page: Page, name: string, phone: string) {
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill(name);
  await dialog.getByLabel('Telefon').fill(phone);
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

const top = async (page: Page, name: RegExp) => (await page.getByRole('heading', { name }).boundingBox())!.y;

test('U24 card: history sits by the note box, no empty order block, saved notice floats and goes away', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Silliq karta', '97 555 24 01');

  // Nothing to say about orders on a fresh lead: no "Buyurtma" block.
  await expect(page.getByRole('heading', { name: 'Buyurtma', exact: true })).toHaveCount(0);

  // A short history is anchored at the bottom, right above the task line and the note box.
  const history = page.getByRole('region', { name: 'Mijoz tarixi' });
  const box = (await history.boundingBox())!;
  const last = (await history.locator('[data-history-items] > section').last().boundingBox())!;
  expect(box.y + box.height - (last.y + last.height)).toBeLessThan(48);

  // Stage names in the picker are written as everywhere else (not in capitals).
  await page.getByRole('button', { name: /O‘zgartirish/ }).click();
  const option = page.getByRole('option', { name: /Ko‘tarmadi/ });
  expect(await option.evaluate((el) => getComputedStyle(el).textTransform)).toBe('none');

  // "Saqlandi" floats over the page: the blocks below the stage do not move, and it goes away by itself.
  const before = await top(page, /^Asosiy ma’lumotlar/);
  await option.click();
  const saved = page.getByRole('status').filter({ hasText: 'Saqlandi' });
  await expect(saved).toContainText('Ko‘tarmadi');
  expect(await top(page, /^Asosiy ma’lumotlar/)).toBe(before);
  await expect(saved).toHaveCount(0, { timeout: 8000 });
});

test('U24 card: the note box grows with the text; own notes are calm, the pin shows on hover', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Izoh qulay', '97 555 24 02');
  const note = page.getByLabel('Ichki izoh');
  const empty = (await note.boundingBox())!.height;
  expect(empty).toBeLessThanOrEqual(56);
  await note.fill('1-qator\n2-qator\n3-qator\n4-qator\n5-qator');
  const tall = (await note.boundingBox())!.height;
  expect(tall).toBeGreaterThan(empty + 40);
  expect(tall).toBeLessThanOrEqual(170);
  await note.press('Control+Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Izoh saqlandi' })).toBeVisible();
  await expect.poll(async () => (await note.boundingBox())!.height).toBeLessThanOrEqual(56);

  const history = page.getByRole('region', { name: 'Mijoz tarixi' });
  const bubble = history.locator('[data-note-bubble="self"]').first();
  await expect(bubble.getByText('Siz', { exact: true })).toBeVisible();
  await expect(bubble.getByText('· Operator')).toHaveCount(0);
  const pin = bubble.getByRole('button', { name: 'Izohni ajratib qo‘yish' });
  await page.mouse.move(5, 5);
  await expect.poll(() => pin.evaluate((el) => getComputedStyle(el).opacity)).toBe('0');
  await bubble.hover();
  await expect.poll(() => pin.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  await pin.click();
  // A pinned note keeps its pin visible.
  const unpin = bubble.getByRole('button', { name: 'Ajratilgan izohni yechish' });
  await page.mouse.move(5, 5);
  await expect.poll(() => unpin.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
});

test('U24 board: one search, the saved notice floats without moving the board', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Silliq doska', '97 555 24 03');
  await page.goto('/lidlar');

  // The board has its own search box; the second (global) search icon is not repeated here. Ctrl+K still works.
  await expect(page.getByRole('button', { name: 'Qidirish (Ctrl K)' })).toHaveCount(0);
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog', { name: 'Lid qidirish' })).toBeVisible();
  await page.keyboard.press('Escape');

  const board = page.locator('[data-kanban-board]');
  const y = (await board.boundingBox())!.y;
  const card = page.locator('[data-lead]').filter({ hasText: 'E2E Silliq doska' });
  await card.hover();
  await card.getByRole('button', { name: 'E2E Silliq doska: Ko‘tarmadi' }).click();
  const saved = page.getByRole('status').filter({ hasText: 'Saqlandi' });
  await expect(saved).toContainText('Ko‘tarmadi');
  expect((await board.boundingBox())!.y).toBe(y);
  await expect(saved).toHaveCount(0, { timeout: 8000 });
});

test('U24 card: key 2 right after a result opens a working form, even when the page refresh is slow', async ({
  page,
}) => {
  await login(page);
  await newLeadCard(page, 'E2E Sekin yangilanish', '97 004 61 88');
  // On a slow machine the refresh after a save can hang; the form must not wait for it.
  await page.route('**/lid/**', async (route) => {
    const r = route.request();
    if (r.method() === 'GET' && r.headers()['rsc']) await new Promise((ok) => setTimeout(ok, 15_000));
    await route.fallback().catch(() => {});
  });
  const stage = page.locator('[data-stage-trigger]');
  await stage.click();
  await page
    .getByRole('listbox', { name: 'Etapni tanlash' })
    .getByRole('option', { name: /Ko‘tarmadi/ })
    .click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Ko‘tarmadi');
  await expect(stage).toContainText('1/5 urinish');

  await page.keyboard.press('2');
  await expect(page.getByText('Mijoz aytgan vaqt')).toBeVisible();
  const save = page.getByRole('button', { name: 'Saqlash', exact: true }).first();
  await expect(save).toBeEnabled({ timeout: 3000 });
  await save.click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Qayta aloqa');
  await expect(stage).toContainText('Qayta aloqa');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

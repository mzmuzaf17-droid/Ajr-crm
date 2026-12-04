import type { Locator, Page } from '@playwright/test';
import { expect, login, test } from './helpers';

const title = 'E2E Kanban ko‘chirish';
const leadName = new RegExp(title);
const stage = (page: Page, key: string) => page.locator(`[data-kanban-board] [data-stage="${key}"]`);
const leadButton = (col: Locator) =>
  col.getByRole('button', { name: leadName }).and(col.getByRole('button', { name: /kartani ochish/ }));

async function startDrag(page: Page, from: Locator, to: Locator) {
  await expect(from).toBeInViewport();
  const origin = (await from.boundingBox())!;
  const target = (await to.locator('header').boundingBox())!;
  await page.mouse.move(origin.x + origin.width / 2, origin.y + 20);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 12 });
  await expect(page.locator('[data-ghost]')).toBeVisible();
}

test('stage drop keeps the board steady, requires details where needed, and rolls back on failed save', async ({
  page,
}) => {
  await login(page);
  await page.goto('/lidlar');
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const form = page.getByRole('dialog', { name: 'Yangi lid' });
  await form.getByLabel('Mijoz ismi').fill(title);
  await form.getByLabel('Telefon').fill('97 555 70 63');
  await form.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await page.goto('/lidlar');
  const incoming = stage(page, 'new');
  const noAnswer = stage(page, 'no_answer');
  const consult = stage(page, 'consulting');
  const source = leadButton(incoming);
  const anchor = noAnswer.locator('[data-lead]').first();
  await expect(anchor).toBeVisible();
  const before = (await anchor.boundingBox())!.y;

  await startDrag(page, source, noAnswer);
  await expect(noAnswer).toHaveAttribute('data-drop-state', 'direct');
  expect((await anchor.boundingBox())!.y).toBeCloseTo(before, 0);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.locator('[data-ghost]')).toHaveCount(0);
  await expect(source).toBeVisible();

  await startDrag(page, source, consult);
  await expect(consult).toHaveAttribute('data-drop-state', 'form');
  await page.mouse.up();
  const details = page.getByRole('dialog', { name: /Maslahatlashadi/ });
  await expect(details).toBeVisible();
  await expect(leadButton(consult)).toHaveCount(0);
  await details.getByRole('button', { name: 'Bekor qilish', exact: true }).click();
  await expect(source).toBeVisible();

  let resolve!: () => void;
  const waitBeforeAbort = new Promise<void>((r) => {
    resolve = r;
  });
  let intercepted = 0;
  await page.route('**/lidlar', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    intercepted++;
    await waitBeforeAbort;
    await route.abort('failed');
  });
  await startDrag(page, source, noAnswer);
  await page.mouse.up();
  try {
    await expect(leadButton(noAnswer)).toBeVisible();
    await expect(source).toHaveCount(0);
    await expect.poll(() => intercepted).toBe(1);
  } finally {
    resolve();
  }
  await expect(page.getByRole('alert').filter({ hasText: 'Qayta urinib ko‘ring' })).toBeVisible();
  await expect(source).toBeVisible();
  await expect(leadButton(noAnswer)).toHaveCount(0);
  await page.unroute('**/lidlar');
  await startDrag(page, source, noAnswer);
  await page.mouse.up();
  await expect(page.getByRole('status').filter({ hasText: /Saqlandi.*Ko‘tarmadi/ })).toBeVisible();
  await expect(leadButton(noAnswer)).toBeVisible();
  await expect(page).toHaveURL(/\/lidlar$/);
  await page.reload();
  await expect(leadButton(noAnswer)).toBeVisible();
});

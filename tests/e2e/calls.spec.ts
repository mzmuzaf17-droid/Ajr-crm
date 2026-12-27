import { expect, login, nowTask, queueRow, stageForm, stageNow, step, test } from './helpers';
import type { Page } from '@playwright/test';

/** docs/loyiha.md, "UX tuzatish 5 (2026-12-23)": U27 calls in one place. */

const col = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

async function addLead(page: Page, name: string, phone: string) {
  await page.goto('/lidlar');
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill(name);
  await dialog.getByLabel('Telefon').fill(phone);
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page).toHaveURL(/\/lid\//);
}

test('U42 queue: the number, the call and its result are in one place, and the next client comes by itself', async ({
  page,
}) => {
  await login(page);
  await addLead(page, 'E2E Joyida Natija', '97 020 11 01');
  await addLead(page, 'E2E Joyida Kotarmadi', '97 020 11 02');
  await page.goto('/vazifalar?qongiroq=1');
  const now = nowTask(page);
  const heading = now.getByRole('heading', { level: 2 });
  const progress = async () =>
    (await page.locator('[data-day-progress]').innerText())
      .match(/(\d+) \/ (\d+)/)!
      .slice(1)
      .map(Number);
  // The first of the queue is open already.
  await expect(page.locator('[data-queue-row]').first()).toHaveAttribute('aria-current', 'true');

  await queueRow(page, 'E2E Joyida Natija').click();
  await expect(heading).toHaveText('E2E Joyida Natija');
  await expect(now.locator('[data-phone]')).toHaveText('+998 97 020 11 01');
  await expect(now.getByRole('link', { name: /qo‘ng‘iroq qilish/ })).toHaveAttribute('href', /998970201101$/);
  await now.getByRole('button', { name: /raqamini nusxalash/ }).click();
  await expect(now.getByRole('button', { name: 'Nusxalandi' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('+998970201101');

  // The result without leaving the page. Closed without saving, the client stays.
  const [done] = await progress();
  await now.getByRole('button', { name: 'Qayta aloqa' }).click();
  const dialog = page.getByRole('dialog', { name: 'E2E Joyida Natija → Qayta aloqa' });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(heading).toHaveText('E2E Joyida Natija');
  const nextName = await now
    .getByText(/^Keyingi:/)
    .locator('b')
    .innerText();
  await now.getByRole('button', { name: 'Qayta aloqa' }).click();
  await dialog.getByRole('button', { name: 'Ertaga 10:00' }).click();
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi: E2E Joyida Natija → Qayta aloqa' })).toBeVisible();
  await expect(page).toHaveURL(/\/vazifalar\?qongiroq=1$/);
  await expect(heading).toHaveText(nextName);
  await expect(col(page, 'Keyingi kunlar').locator('[data-queue-row]', { hasText: 'E2E Joyida Natija' })).toContainText(
    'ertaga 10:00',
  );
  await expect.poll(async () => (await progress())[0]).toBe(done! + 1);

  // "Ko‘tarmadi" is one press; a double press does not close the next client too.
  await queueRow(page, 'E2E Joyida Kotarmadi').click();
  await now.getByRole('button', { name: 'Ko‘tarmadi' }).dblclick();
  await expect(page.getByRole('status').filter({ hasText: 'E2E Joyida Kotarmadi → Ko‘tarmadi' })).toBeVisible();
  await expect(queueRow(page, 'E2E Joyida Kotarmadi')).toContainText('Ko‘tarmadi');
  await expect.poll(async () => (await progress())[0]).toBe(done! + 2);
});

test('U27 card opened from tasks: back to tasks, and the next call stays next after saving', async ({ page }) => {
  await login(page);
  await page.goto('/vazifalar?qongiroq=1');
  const second = await page.locator('[data-queue-row]').nth(1).locator('.truncate').first().innerText();
  await nowTask(page).getByRole('link', { name: 'Kartani ochish' }).click();
  await expect(page).toHaveURL(/\/lid\/.*from=vazifalar/);
  await expect(page.getByRole('link', { name: 'Vazifalarga qaytish' })).toHaveAttribute('href', '/vazifalar');
  await expect(page.locator('[data-calls-left]:visible')).toHaveText(/Bugun yana \d+ ta/);
  const next = page.getByRole('link', { name: /^Keyingi/ });
  await expect(next).toHaveAccessibleName(`Keyingi qo‘ng‘iroq: ${second}`);
  const href = await next.getAttribute('href');

  await step(page, 'Qayta aloqa').click();
  await stageForm(page).getByRole('button', { name: 'Ertaga 10:00' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toBeVisible();
  await expect(next).toHaveAttribute('href', href!);

  await next.click();
  await expect(page.getByRole('heading', { level: 1, name: second })).toBeVisible();
  // The first call is done, so nothing is left before this one.
  await expect(page.getByRole('link', { name: /^Oldingi qo‘ng‘iroq/ })).toHaveCount(0);
});

test('U27 phone: a task is moved with a button, and nothing slides sideways', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page);
  await page.goto('/vazifalar');
  const now = nowTask(page);
  const name = await now.getByRole('heading', { level: 2 }).innerText();
  await now.getByRole('button', { name: 'Vaqtini surish' }).click();
  const dialog = page.getByRole('dialog', { name: 'Vazifa vaqti' });
  await dialog.getByRole('button', { name: '3 kundan keyin' }).click();
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog).toBeHidden();
  await expect(col(page, 'Keyingi kunlar').locator('[data-queue-row]', { hasText: name }).first()).toBeAttached();
  // A row far down the page opens its client at the top.
  const last = page.locator('[data-queue-row]').last();
  const lastName = await last.locator('.truncate').first().innerText();
  await last.click();
  await expect(now.getByRole('heading', { level: 2 })).toHaveText(lastName);
  await expect(now.getByRole('heading', { level: 2 })).toBeInViewport();
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
});

test('U27 narrow screens: nothing is cut or overlaps in the queue and in the card header', async ({ page }) => {
  await login(page);
  for (const width of [320, 375, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/vazifalar?qongiroq=1');
    await expect(nowTask(page).getByRole('heading', { level: 2 })).toBeVisible();
    const cut = await page
      .locator('main')
      .evaluate((el) =>
        [...el.querySelectorAll<HTMLElement>('section, nav, a, button')]
          .filter((x) => x.scrollWidth > x.clientWidth + 1)
          .map((x) => x.textContent),
      );
    expect(cut, `cut on the queue at ${width}px`).toEqual([]);

    await nowTask(page).getByRole('link', { name: 'Kartani ochish' }).click();
    await expect(page.getByRole('link', { name: /^Keyingi/ })).toBeVisible();
    // The stage row scrolls on a narrow screen and a long name is shortened; everything else must be whole.
    const spill = await page.locator('[data-workspace-header="card"]').evaluate((header) =>
      [...header.querySelectorAll<HTMLElement>('nav, a, button, span')]
        .filter(
          (el) => !el.closest('[aria-label="Etaplar"]') && !el.matches('.truncate, .sr-only, .lg\\:max-2xl\\:sr-only'),
        )
        .filter((el) => el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0)
        .map((el) => el.textContent),
    );
    expect(spill, `card header at ${width}px`).toEqual([]);
  }
  // The usual laptop: all the stages fit, nothing to scroll.
  await page.setViewportSize({ width: 1366, height: 768 });
  const stages = page.getByRole('group', { name: 'Etaplar' });
  await expect.poll(() => stages.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});

test('U27 stage row: a stage that can be picked is not dimmed, the one that cannot does not react', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await page.goto('/lidlar');
  await page
    .getByRole('region', { name: 'Maslahatlashadi' })
    .getByRole('button', { name: /kartani ochish/ })
    .first()
    .click();
  await expect(stageNow(page)).toContainText('Maslahatlashadi');
  await expect(step(page, 'Ko‘tarmadi')).toBeEnabled();
  await expect(step(page, 'Ko‘tarmadi')).toHaveCSS('opacity', '1');
  await expect(step(page, 'Yangi lead')).toBeDisabled();
  await expect(step(page, 'Spam')).toBeInViewport({ ratio: 1 });
});

test('U27 buyers: the full number, with call and copy', async ({ page }) => {
  await login(page);
  await page.goto('/baza/xaridorlar');
  const row = page.locator('tbody tr').first();
  await expect(row.locator('[data-phone]')).toHaveText(/^\+998 \d\d \d{3} \d\d \d\d$/);
  await expect(row.getByRole('link', { name: /qo‘ng‘iroq qilish/ })).toBeVisible();
  await row.getByRole('button', { name: /raqamini nusxalash/ }).click();
  await expect(row.getByRole('button', { name: 'Nusxalandi' })).toBeVisible();
});

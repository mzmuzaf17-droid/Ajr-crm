import { expect, login, test } from './helpers';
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

test('U27 tasks: the number, the call and its result are on the card itself', async ({ page }) => {
  await login(page);
  await addLead(page, 'E2E Joyida Natija', '97 020 11 01');
  await addLead(page, 'E2E Joyida Kotarmadi', '97 020 11 02');
  await page.goto('/vazifalar?qongiroq=1');

  const card = page.getByRole('article').filter({ hasText: 'E2E Joyida Natija' });
  await expect(card.locator('[data-phone]')).toHaveText('+998 97 020 11 01');
  await expect(card.getByRole('link', { name: /qo‘ng‘iroq qilish/ })).toHaveAttribute('href', /998970201101$/);
  await card.getByRole('button', { name: /raqamini nusxalash/ }).click();
  await expect(card.getByRole('button', { name: 'Nusxalandi' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('+998970201101');

  // The result without leaving the page: pick, fill in the time, save.
  await card.getByRole('button', { name: 'Natija: E2E Joyida Natija' }).click();
  const dialog = page.getByRole('dialog', { name: /E2E Joyida Natija/ });
  await dialog.getByRole('button', { name: 'Qayta aloqa' }).click();
  // The pressed button is gone; the keyboard must stay inside the dialog, not fall back to the page.
  await expect.poll(() => dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await dialog.getByRole('button', { name: 'Boshqa natija' }).click();
  await expect.poll(() => dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await dialog.getByRole('button', { name: 'Qayta aloqa' }).click();
  await dialog.getByRole('button', { name: 'Ertaga 10:00' }).click();
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi: E2E Joyida Natija → Qayta aloqa' })).toBeVisible();
  await expect(page).toHaveURL(/\/vazifalar\?qongiroq=1$/);
  const moved = col(page, 'Keyingi').getByRole('article').filter({ hasText: 'E2E Joyida Natija' });
  await expect(moved).toContainText('ertaga 10:00');

  // "Ko‘tarmadi" is one press.
  await page.getByRole('button', { name: 'E2E Joyida Kotarmadi: Ko‘tarmadi' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'E2E Joyida Kotarmadi → Ko‘tarmadi' })).toBeVisible();
  await expect(page.getByRole('article').filter({ hasText: 'E2E Joyida Kotarmadi' })).toContainText(
    'Ko‘tarmadi — qayta urinish',
  );
});

test('U27 card opened from tasks: back to tasks, and the next call stays next after saving', async ({ page }) => {
  await login(page);
  await page.goto('/vazifalar?qongiroq=1');
  const overdue = col(page, 'Muddati o‘tgan').getByRole('article');
  const nameOf = (i: number) =>
    overdue
      .nth(i)
      .getByRole('link', { name: /^(?!.*qo‘ng‘iroq qilish)/ })
      .innerText();
  const second = await nameOf(1);
  await overdue
    .nth(0)
    .getByRole('link', { name: await nameOf(0), exact: true })
    .click();
  await expect(page).toHaveURL(/\/lid\/.*from=vazifalar/);
  await expect(page.getByRole('link', { name: 'Vazifalar', exact: true }).first()).toHaveAttribute(
    'href',
    '/vazifalar',
  );
  await expect(page.locator('[data-calls-left]')).toHaveText(/Bugunga yana \d+ ta/);
  const next = page.getByRole('link', { name: /^Keyingi/ });
  await expect(next).toContainText(second);
  const href = await next.getAttribute('href');

  await page.getByRole('button', { name: 'Natijani tanlash' }).first().click();
  await page.getByRole('option', { name: /Qayta aloqa/ }).click();
  await page.getByRole('button', { name: 'Ertaga 10:00' }).click();
  await page.getByRole('button', { name: 'Saqlash' }).first().click();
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
  const card = col(page, 'Muddati o‘tgan').getByRole('article').first();
  const name = (await card.getByRole('button', { name: /^Vaqtini o‘zgartirish: / }).getAttribute('aria-label'))!;
  await card.getByRole('button', { name }).click();
  const dialog = page.getByRole('dialog', { name: 'Vazifa vaqti' });
  await dialog.getByRole('button', { name: '3 kundan keyin' }).click();
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog).toBeHidden();
  await expect(col(page, 'Keyingi').getByRole('button', { name }).first()).toBeAttached();
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
});

test('U27 narrow screens: nothing is cut or overlaps on the task card and in the card header', async ({ page }) => {
  await login(page);
  for (const width of [320, 375, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/vazifalar?qongiroq=1');
    const cards = page.getByRole('article');
    await expect(cards.first()).toBeVisible();
    const cut = await cards.evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).length);
    expect(cut, `cut task cards at ${width}px`).toBe(0);

    await cards.nth(1).getByTitle('Kartani ochish').click();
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
  // The usual laptop: all six stages fit next to the queue, nothing to scroll.
  await page.setViewportSize({ width: 1366, height: 768 });
  const stages = page.getByRole('group', { name: 'Etaplar' });
  await expect.poll(() => stages.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});

test('U27 stage list: a stage that can be picked is not dimmed, and the list fits a small laptop', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await page.goto('/lidlar');
  await page
    .getByRole('region', { name: 'Maslahatlashadi' })
    .getByRole('button', { name: /kartani ochish/ })
    .first()
    .click();
  await page.getByRole('button', { name: /O‘zgartirish/ }).click();
  const option = page.getByRole('option', { name: /Ko‘tarmadi/ });
  await expect(option).toBeEnabled();
  await expect(option).toHaveCSS('opacity', '1');
  const list = page.getByRole('listbox', { name: 'Etapni tanlash' });
  expect(await list.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await expect(page.getByRole('option', { name: /Spam/ })).toBeInViewport({ ratio: 1 });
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

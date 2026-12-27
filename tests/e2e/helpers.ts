import { test as base, expect, type Locator, type Page } from '@playwright/test';

export { expect };
export const PASSWORD = 'demo12345';

/**
 * Waits until streamed content is revealed. With loading.tsx, React briefly keeps the page in a hidden
 * `<div hidden id="S:…">` next to the skeleton after `load`; text queries would see both copies.
 */
export async function settle(page: Page) {
  await page.waitForFunction(
    () => !document.querySelector('[aria-label="Yuklanmoqda"]') && !document.querySelector('div[hidden][id^="S:"]'),
  );
}

/** Same as Playwright's test, but full page loads (goto / reload) wait for the streamed page. */
export const test = base.extend({
  page: async ({ page }, provide) => {
    const goto = page.goto.bind(page);
    const reload = page.reload.bind(page);
    page.goto = async (...args) => {
      const r = await goto(...args);
      await settle(page);
      return r;
    };
    page.reload = async (...args) => {
      const r = await reload(...args);
      await settle(page);
      return r;
    };
    await provide(page);
  },
});

export async function login(page: Page, user: 'operator' | 'operator2' | 'rop' | 'admin' | 'logistika' = 'operator') {
  await page.context().clearCookies();
  await page.goto('/kirish');
  await page.getByLabel('Login').fill(user);
  await page.getByLabel('Parol').fill(PASSWORD);
  await page.getByRole('button', { name: 'Kirish' }).click();
  // The logistics has no home screen: it starts at its orders (B1.4).
  await expect(page).toHaveURL(user === 'logistika' ? /\/zakazlar$/ : /\/$/);
  await settle(page);
}

/** Adds a lead with "Yangi lid" and waits for its card. */
export async function newLeadCard(page: Page, name: string, phone: string, product?: string) {
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill(name);
  await dialog.getByLabel('Telefon').fill(phone);
  if (product) await dialog.getByLabel('Mahsulot').selectOption({ label: product });
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

// ---- the customer card (U31) ----

/** A stage button of the top row: "Qayta aloqa", "Zakaz", "Atkaz"… */
export const step = (page: Page, stage: string) =>
  page.locator('[data-workspace-header="card"] [data-step]').filter({ hasText: new RegExp(`^${stage}`) });
/** The stage the lead is in now. */
export const stageNow = (page: Page) => page.locator('[data-workspace-header="card"] [aria-current="step"]');
/** The row of answers under the stages. */
export const stageForm = (page: Page) => page.locator('[data-stage-form]');
export const talk = (page: Page) => page.getByRole('region', { name: 'Mijoz tarixi' });
export const noteBox = (page: Page) => page.getByLabel('Izoh', { exact: true });
export const composer = (page: Page) => page.locator('[data-composer]');
export const taskLines = (page: Page) => page.getByRole('region', { name: 'Vazifalar' }).locator('[data-task]');
/**
 * Only the nearest task stands above the note box: "yana 2 ta" opens the rest, until `wanted` is seen.
 * A task just saved joins the list a moment after its "Vazifa qo‘yildi", so one look is not enough.
 */
export async function allTasks(page: Page, wanted: Locator) {
  const more = page.getByRole('region', { name: 'Vazifalar' }).getByRole('button', { name: /^yana \d+ ta/ });
  await expect(async () => {
    if (await more.isVisible()) await more.click();
    await expect(wanted).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 10_000 });
}
/** "+ Vazifa": opens the short form in place of the note box, fills it in and saves. */
export async function addTask(page: Page, title: string, time = 'Ertaga') {
  await composer(page).getByRole('button', { name: 'Vazifa', exact: true }).click();
  const form = page.getByRole('form', { name: 'Yangi vazifa' });
  await form.getByRole('button', { name: time }).click();
  await form.getByLabel('Vazifa', { exact: true }).fill(title);
  await form.getByLabel('Vazifa', { exact: true }).press('Enter');
  await expect(form).toHaveCount(0);
}
export const clientPane = (page: Page) => page.getByRole('region', { name: 'Mijoz', exact: true });
export const cardTab = (page: Page, name: 'Umumiy chat' | 'Ma’lumot' | 'Kasallik skriptlari' | 'Zakazlar') =>
  page.getByRole('group', { name: 'Bo‘limlar' }).getByRole('button', { name: new RegExp(`^${name}`) });
export const orderWindow = (page: Page) => page.getByRole('dialog', { name: 'Buyurtma urish' });

export async function writeNote(page: Page, text: string) {
  await noteBox(page).fill(text);
  await noteBox(page).press('Enter');
  await expect(noteBox(page)).toHaveValue('');
}

/** Fills in the open order window and saves it. The client's own product is in the cart already. */
export async function placeOrder(
  page: Page,
  o: { product?: string; qty?: number; total?: string; address?: string } = {},
) {
  const w = orderWindow(page);
  await expect(w.getByRole('heading', { name: 'Buyurtma urish' })).toBeVisible();
  if (o.product) await w.getByRole('button', { name: `Qo‘shish: ${o.product}` }).click();
  for (let n = 1; n < (o.qty ?? 1); n++) await w.getByRole('button', { name: 'Ko‘paytirish' }).click();
  if (o.total) await w.getByLabel(/^Narxi: /).fill(o.total);
  await w.getByLabel('Manzil').fill(o.address ?? 'Toshkent, Chilonzor');
  await w.getByRole('button', { name: 'Buyurtmani saqlash' }).click();
  await expect(w).toHaveCount(0);
}

// ---- "Zakaz yo‘li" (B1.4) ----

/** The row of the order's way under the stages of the card. */
export const orderPath = (page: Page) => page.getByRole('region', { name: 'Zakaz yo‘li' });
/** One order in "Tasdiqlash" or "Zakazlar". */
export const orderRow = (page: Page, name: string) => page.locator('li[data-order]').filter({ hasText: name });

/** "Kuryerga berish": the courier and the day, then "Berish". `at` is the card's row or a row of the list. */
export async function giveToCourier(at: Locator, courier: string, day: 'Bugun' | 'Ertaga' = 'Bugun') {
  await at.getByRole('button', { name: /uryerga berish$/ }).click();
  const ask = at.locator('[data-order-question]');
  const list = ask.getByRole('combobox', { name: 'Kuryer' });
  const chip = ask.getByRole('group', { name: 'Kuryer' }).getByRole('button', { name: courier });
  await expect(list.or(chip)).toBeVisible();
  if (await list.isVisible()) await list.selectOption({ label: courier });
  else await chip.click();
  await ask.getByRole('button', { name: day, exact: true }).click();
  await ask.getByRole('button', { name: 'Berish', exact: true }).click();
}

/** The admin takes the open card's order to the courier: confirms it for the ROP and gives it for the logistics. */
export async function adminSends(page: Page, courier: string, day?: 'Bugun' | 'Ertaga') {
  const card = page.url();
  await login(page, 'admin');
  await page.goto(card);
  await orderPath(page).getByRole('button', { name: 'Tasdiqlash' }).click();
  await giveToCourier(orderPath(page), courier, day);
  await expect(orderPath(page)).toContainText('Kuryerga berildi');
}

/** "Vazifalar" (U42): the client on the right, and a row of the queue on the left. */
export const nowTask = (page: Page) => page.getByRole('region', { name: 'Hozirgi vazifa' });
export const queueRow = (page: Page, name: string) => page.locator('[data-queue-row]').filter({ hasText: name });

/** The mouse over a card of the board, until the card has come forward (U44): Playwright does not press a moving button. */
export async function overCard(card: Locator) {
  await card.hover();
  await card.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished.catch(() => {}))));
}

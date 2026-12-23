import type { Page } from '@playwright/test';
import { expect, login, test } from './helpers';

/** docs/loyiha.md, "UX tuzatish 8 (2026-12-23)": U31, the customer card laid out like the approved picture. */

async function newLeadCard(page: Page, name: string, phone: string) {
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill(name);
  await dialog.getByLabel('Telefon').fill(phone);
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

const header = (page: Page) => page.locator('[data-workspace-header="card"]');
const stages = (page: Page) => page.getByRole('group', { name: 'Etaplar' });
const history = (page: Page) => page.getByRole('region', { name: 'Mijoz tarixi' });
const boxOf = async (l: ReturnType<Page['locator']>) => (await l.boundingBox())!;

test('U31 top row: every stage as an arrow, Atkaz and Spam, the look and the place in the list on one line', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await page.goto('/lidlar?view=list&etap=callback');
  await page.locator('tbody tr').first().getByRole('link').first().click();
  await expect(stages(page)).toBeVisible();

  const steps = stages(page).getByRole('button');
  await expect(steps).toHaveCount(6);
  for (const [i, name] of [
    'Yangi lead',
    'Ko‘tarmadi',
    'Maslahatlashadi',
    'Qayta aloqa',
    'Most zakaz',
    'Zakaz',
  ].entries())
    await expect(steps.nth(i)).toContainText(name);
  await expect(stages(page).locator('[aria-current="step"]')).toHaveCount(1);
  await expect(stages(page).locator('[aria-current="step"]')).toContainText(/Qayta aloqa\s*\d+ (daq|soat|kun)/);

  for (const width of [1920, 1440, 1366]) {
    await page.setViewportSize({ width, height: 768 });
    const row = [
      page.getByRole('link', { name: 'Lidlar', exact: true }),
      steps.first(),
      steps.last(),
      page.getByRole('button', { name: 'Atkaz', exact: true }),
      page.getByRole('button', { name: 'Spam', exact: true }),
      page.getByRole('button', { name: /^Rang/ }),
      page.getByRole('link', { name: 'Ro‘yxatda keyingi' }),
    ];
    const middles: number[] = [];
    let x = -1;
    for (const l of row) {
      await expect(l).toBeInViewport({ ratio: 1 });
      const b = await boxOf(l);
      middles.push(Math.round(b.y + b.height / 2));
      expect(b.x, `order at ${width}px`).toBeGreaterThan(x);
      x = b.x;
    }
    expect(Math.max(...middles) - Math.min(...middles), `one line at ${width}px`).toBeLessThanOrEqual(2);
    expect((await boxOf(header(page))).height).toBeLessThanOrEqual(64);
    // Nothing is hidden behind a sideways scroll, and no stage name is cut.
    const cut = await stages(page).evaluate(
      (el) =>
        [el, ...Array.from(el.querySelectorAll('button'))].filter((e) => e.scrollWidth > e.clientWidth + 1).length,
    );
    expect(cut, `cut at ${width}px`).toBe(0);
  }
});

test('U31 a stage arrow opens its short form under the row; Esc closes it; saving moves the arrow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Sardor Birinchi', '97 004 31 01');
  const now = stages(page).locator('[aria-current="step"]');
  await expect(now).toContainText('Yangi lead');
  await expect(stages(page).getByRole('button', { name: /Yangi lead/ })).toBeEnabled();

  const call = stages(page).getByRole('button', { name: 'Qayta aloqa' });
  await call.click();
  const form = page.getByRole('dialog', { name: 'Qayta aloqa' });
  await expect(form).toBeInViewport({ ratio: 1 });
  expect((await boxOf(form)).y).toBeGreaterThan((await boxOf(call)).y);
  // The page below does not move while the form is open.
  const chat = (await boxOf(history(page))).y;
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);
  await expect(call).toBeFocused();
  expect((await boxOf(history(page))).y).toBe(chat);

  await call.click();
  await form.getByRole('button', { name: 'Ertaga 10:00' }).click();
  await form.getByRole('button', { name: 'Saqlash' }).click();
  await expect(form).toHaveCount(0);
  await expect(now).toContainText('Qayta aloqa');
  // The stage already passed keeps its time and a tick, and cannot be picked again.
  const first = stages(page).getByRole('button', { name: /Yangi lead/ });
  await expect(first).toContainText(/daq/);
  await expect(first).toBeDisabled();

  // Atkaz: the reasons open in the same place.
  await page.getByRole('button', { name: 'Atkaz', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Atkaz' }).getByText('Sabab', { exact: true })).toBeVisible();
  await page.getByRole('dialog', { name: 'Atkaz' }).getByRole('button', { name: 'Bekor qilish' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('U31 "Buyurtma urish" stays at the bottom of the client panel and the order shows under "Zakazlar"', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Sardor Ikkinchi', '97 004 31 02');
  const order = page.getByRole('button', { name: 'Buyurtma urish' });
  await expect(order).toBeInViewport({ ratio: 1 });
  const tabs = page.getByRole('tablist', { name: 'Bo‘limlar' });
  await expect(tabs.getByRole('tab', { name: 'Umumiy chat' })).toHaveAttribute('aria-selected', 'true');
  await tabs.getByRole('tab', { name: 'Zakazlar' }).click();
  await expect(page.getByText('Hali zakaz yo‘q')).toBeVisible();
  await tabs.getByRole('tab', { name: 'Umumiy chat' }).click();

  await order.click();
  const form = page.getByRole('dialog', { name: 'Buyurtma urish' });
  await form.getByLabel(/^Jami summa/).fill('950 000');
  await form.getByRole('button', { name: 'Zakazni tasdiqlash' }).click();
  await expect(form).toHaveCount(0);
  await expect(stages(page).locator('[aria-current="step"]')).toContainText('Zakaz');
  // Placed: the button goes; only the admin can take the order back.
  await expect(order).toHaveCount(0);
  await expect(page.getByText('Zakaz tasdiqlangan. Uni faqat admin qaytara oladi.')).toBeVisible();

  const mine = tabs.getByRole('tab', { name: /^Zakazlar/ });
  await expect(mine).toContainText('1');
  await mine.click();
  const list = page.getByRole('list', { name: 'Mijozning zakazlari' });
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).toContainText('950 000 so‘m');
  await expect(list).toContainText('× 1');
});

test('U31 chat: one column, own notes on their own colour, days as headings, one filter', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Sardor Uchinchi', '97 004 31 03');
  const url = page.url();
  await page.getByLabel('Ichki izoh').fill('Operator izohi');
  await page.getByLabel('Ichki izoh').press('Control+Enter');
  await expect(history(page).getByText('Operator izohi')).toBeVisible();
  await login(page, 'rop');
  await page.goto(url);
  await page.getByLabel('Ichki izoh').fill('ROP izohi');
  await page.getByLabel('Ichki izoh').press('Control+Enter');
  await expect(history(page).getByText('ROP izohi')).toBeVisible();

  await login(page);
  await page.goto(url);
  const mine = history(page).locator('[data-note-bubble="self"]');
  const theirs = history(page).locator('[data-note-bubble="other"]');
  await expect(mine).toContainText('Siz');
  await expect(theirs).toContainText('ROP');
  const [a, b] = [await boxOf(mine), await boxOf(theirs)];
  expect(Math.abs(a.x - b.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(a.width - b.width)).toBeLessThanOrEqual(1);
  const bg = (l: typeof mine) => l.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await bg(mine)).not.toBe(await bg(theirs));
  await expect(history(page).getByRole('heading', { level: 3, name: 'Bugun' })).toBeVisible();

  // One small filter instead of a row of tabs.
  const filter = page.getByRole('button', { name: /^Nimani ko‘rsatish/ });
  await expect(filter).toContainText('Hammasi');
  await filter.click();
  const menu = page.getByRole('menu', { name: 'Nimani ko‘rsatish' });
  await expect(menu.getByRole('menuitemradio')).toHaveCount(5);
  await menu.getByRole('menuitemradio', { name: /^Izohlar/ }).click();
  await expect(menu).toHaveCount(0);
  await expect(filter).toContainText('Izohlar');
  await expect(history(page).getByText(/Lid keldi/)).toHaveCount(0);
  await expect(mine).toBeVisible();
});

test('U31 tasks sit above the note box: late ones red, the others calm, closed with the circle', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await page.goto('/vazifalar?qongiroq=1');
  await page
    .getByRole('region', { name: 'Muddati o‘tgan' })
    .getByRole('article')
    .first()
    .getByTitle('Kartani ochish')
    .click();
  const tasks = page.getByRole('region', { name: 'Vazifalar' });
  const late = tasks.locator('[data-task][data-due="overdue"]').first();
  await expect(late).toContainText('Kechikkan:');

  const composer = page.getByRole('form', { name: 'Izoh va vazifa' });
  await composer.getByRole('button', { name: 'Vazifa qo‘yish' }).click();
  await composer.getByLabel('Vazifa turi').selectOption({ label: 'Boshqa' });
  await composer.getByRole('group', { name: 'Vazifa vaqti' }).getByRole('button', { name: 'Ertaga 10:00' }).click();
  await composer.getByLabel('Vazifa matni').fill('E2E sokin vazifa');
  await composer.getByLabel('Vazifa matni').press('Control+Enter');
  const calm = tasks.locator('[data-task]').filter({ hasText: 'E2E sokin vazifa' });
  await expect(calm).toHaveAttribute('data-due', 'later');
  const bg = (l: typeof calm) => l.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await bg(calm)).not.toBe(await bg(late));
  // Side by side on a wide screen, so two tasks take one line.
  expect(Math.abs((await boxOf(calm)).y - (await boxOf(late)).y)).toBeLessThanOrEqual(2);
  await calm.getByRole('button', { name: 'Bajarildi' }).click();
  await expect(calm).toHaveCount(0);
});

test('U31 note box: the focus shows on the whole pill, not as a box around the text', async ({ page }) => {
  await login(page);
  await newLeadCard(page, 'E2E Sardor Beshinchi', '97 004 31 07');
  const pill = page.locator('[data-composer]');
  const edge = () => pill.evaluate((el) => getComputedStyle(el).borderTopColor);
  const calm = await edge();
  await page.keyboard.press('n');
  const note = page.getByLabel('Ichki izoh');
  await expect(note).toBeFocused();
  expect(await note.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('none');
  await expect.poll(edge).not.toBe(calm);
});

test('U31 client data: a missing answer is a link that opens its own field', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Sardor To‘rtinchi', '97 004 31 04');
  const pane = page.getByRole('region', { name: 'Mijoz tafsilotlari' });
  await expect(pane.getByRole('heading', { name: /^Asosiy ma’lumotlar/ })).toBeVisible();
  await pane.getByRole('button', { name: 'Allergiya: kiritish' }).click();
  const dialog = page.getByRole('dialog', { name: 'Mijoz ma’lumoti' });
  await expect(dialog.getByLabel('Allergiya')).toBeFocused();
  await dialog.getByLabel('Allergiya').fill('Yo‘q');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(pane.getByRole('button', { name: 'Allergiya: Yo‘q' })).toBeVisible();
});

test('U31 phone: stages, then the client, then the chat; nothing slides sideways', async ({ page }) => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await login(page);
    await page.goto('/lidlar?view=list&etap=callback');
    await page.locator('a[href^="/lid/"]:visible').first().click();
    const now = stages(page).locator('[aria-current="step"]');
    // The current stage is in sight at once, although the row of stages is longer than the screen.
    await expect(now).toBeInViewport({ ratio: 0.9 });
    const y = async (l: ReturnType<Page['locator']>) => (await boxOf(l)).y;
    const order = page.getByRole('button', { name: 'Buyurtma urish' });
    const chat = page.getByRole('region', { name: 'Mijoz faoliyati' });
    const info = page.getByRole('heading', { name: /^Asosiy ma’lumotlar/ });
    expect(await y(now)).toBeLessThan(await y(order));
    expect(await y(order)).toBeLessThan(await y(chat));
    expect(await y(chat)).toBeLessThan(await y(info));
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, `${width}px`).toBeLessThanOrEqual(0);

    await page.getByRole('button', { name: 'Atkaz', exact: true }).click();
    const form = page.getByRole('dialog', { name: 'Atkaz' });
    await expect(form).toBeInViewport();
    const b = await boxOf(form);
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(width);
  }
});

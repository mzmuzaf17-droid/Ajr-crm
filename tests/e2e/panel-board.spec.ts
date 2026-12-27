import type { Locator, Page } from '@playwright/test';
import { expect, login, newLeadCard, PASSWORD, settle, stageForm, test, overCard } from './helpers';

/** docs/loyiha.md, "UX tuzatish 9 (2026-12-24)": U33 side panel, simple board, one "Xabarlar". */

const panel = (page: Page) => page.getByRole('complementary', { name: 'Yon panel' });
const operatorRow = (page: Page) => panel(page).getByRole('button', { name: /sozlamalar$/ });
const operatorMenu = (page: Page) => page.getByRole('menu', { name: 'Operator sozlamalari' });
const messages = (page: Page) => page.getByRole('button', { name: /^Xabarlar/ });
const widthOf = async (l: Locator) => Math.round((await l.boundingBox())!.width);
const board = (page: Page) => page.locator('[data-kanban-board]');
const lane = (page: Page, stage: string) => board(page).locator(`[data-stage="${stage}"]`);

test('U33 panel: the CRM name on top, folds to icons and stays so; a passing mouse opens nothing', async ({ page }) => {
  await login(page);
  const side = panel(page);
  await expect(side.getByText('AJR CRM')).toBeVisible();
  expect(await widthOf(side)).toBe(228);
  // My name is at the bottom, not on top.
  const row = (await operatorRow(page).boundingBox())!;
  const box = (await side.boundingBox())!;
  expect(box.y + box.height - (row.y + row.height)).toBeLessThanOrEqual(12);
  await expect(operatorRow(page)).toContainText('Dilnoza Karimova');

  await side.getByRole('button', { name: 'Panelni yig‘ish' }).click();
  await expect.poll(() => widthOf(side)).toBe(64);
  await expect(side.getByText('AJR CRM')).toHaveCount(0);
  const left = async () => (await page.locator('main').boundingBox())!.x;
  await expect.poll(left).toBe(88); // 64 px and 12 px of air on both sides
  await side.hover();
  await page.waitForTimeout(300);
  expect(await widthOf(side)).toBe(64);
  // The names are still there for a screen reader and as hints.
  await expect(side.getByRole('link', { name: 'Analitika' })).toHaveAttribute('title', 'Analitika');

  await page.reload();
  expect(await widthOf(side)).toBe(64);
  await side.getByRole('button', { name: 'Panelni ochish' }).click();
  await expect.poll(() => widthOf(side)).toBe(228);
  await page.reload();
  expect(await widthOf(side)).toBe(228);
});

test('U33 panel: the page slides only when I fold the panel, not when a card opens or closes', async ({ page }) => {
  await login(page);
  await page.goto('/lidlar');
  await page.evaluate(() => {
    const w = window as unknown as { slides: number };
    w.slides = 0;
    document.addEventListener('transitionrun', (e) => {
      if ((e.target as Element).matches('.ajr-shell') && e.propertyName === 'padding-left') w.slides++;
    });
  });
  const slides = () => page.evaluate(() => (window as unknown as { slides: number }).slides);
  await board(page)
    .getByRole('button', { name: /kartani ochish/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/lid\//);
  await expect(page.getByRole('region', { name: 'Mijoz', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Lidlarga qaytish' }).click();
  await expect(board(page)).toBeVisible();
  await page.waitForTimeout(250);
  expect(await slides()).toBe(0);
  await page.getByRole('button', { name: 'Panelni yig‘ish' }).click();
  await expect.poll(slides).toBe(1);
  await page.waitForTimeout(400);
  await board(page)
    .getByRole('button', { name: /kartani ochish/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/lid\//);
  await page.waitForTimeout(250);
  expect(await slides()).toBe(1);
});

test('U33 panel: what each role sees, and the month plan is the one of the rating', async ({ page }) => {
  const names = () =>
    panel(page)
      .getByRole('navigation')
      .getByRole('link')
      .evaluateAll((a) => a.map((x) => x.querySelector('span:not([data-count])')!.textContent));
  await login(page);
  expect(await names()).toEqual(['Bosh ekran', 'Lidlar', 'Buyurtmalar', 'Vazifalar', 'Analitika', 'AI agent']);
  const plan = panel(page).locator('[data-plan]');
  await expect(plan).toContainText('Oy rejasi');
  const percent = (await plan.innerText()).match(/(\d+)%/)![1]!;
  await page.goto('/?tab=reyting');
  await expect(page.locator('main [data-rank][aria-current="true"]')).toContainText(`${percent}%`);

  await login(page, 'rop');
  expect(await names()).toEqual([
    'Bosh ekran',
    'Lidlar',
    'Buyurtmalar',
    'Vazifalar',
    'Tasdiqlash',
    'Xona',
    'Arizalar',
    'Kuryerlar',
    'Analitika',
    'AI agent',
    'Reklama',
  ]);
  await expect(plan).toHaveCount(0);

  await login(page, 'admin');
  expect((await names()).at(-1)).toBe('Sozlamalar');
  await page.goto('/baza');
  await expect(panel(page).getByRole('link', { name: 'Lidlar' })).toHaveAttribute('aria-current', 'page');
});

test('U33 panel: my settings are under my name — profile, password, sign out', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await login(page);
  const menu = operatorMenu(page);
  await operatorRow(page).click();
  await expect(menu).toContainText('Operator, 1-xona');
  await expect(menu.getByRole('menuitem')).toHaveText(['Mening profilim', 'Parolni almashtirish', 'Chiqish']);
  // U41: the words can be read — the menu was white under the light words of the black panel.
  const [paper, ink] = await menu.evaluate((el) => {
    const light = (c: string) =>
      c
        .match(/\d+/g)!
        .slice(0, 3)
        .reduce((s, n) => s + Number(n), 0) / 3;
    return [light(getComputedStyle(el).backgroundColor), light(getComputedStyle(el).color)];
  });
  expect(Math.abs(ink! - paper!)).toBeGreaterThan(120);
  await expect(menu.getByRole('menuitem', { name: 'Mening profilim' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(operatorRow(page)).toBeFocused();

  await operatorRow(page).click();
  await page.locator('main').click({ position: { x: 700, y: 5 } });
  await expect(menu).toHaveCount(0);

  await operatorRow(page).click();
  await menu.getByRole('menuitem', { name: 'Parolni almashtirish' }).click();
  const dialog = page.getByRole('dialog', { name: 'Parolni almashtirish' });
  await expect(dialog.getByLabel('Hozirgi parol')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  await operatorRow(page).click();
  await menu.getByRole('menuitem', { name: 'Chiqish' }).click();
  await expect(page).toHaveURL(/\/kirish/);
});

test('U33 panel: recently opened clients, newest first; the browser keeps no names, the next person sees none', async ({
  page,
}) => {
  await login(page);
  await newLeadCard(page, 'E2E Panel Birinchi', '97 033 20 01');
  await page.goto('/');
  await newLeadCard(page, 'E2E Panel Ikkinchi', '97 033 20 02');
  await page.getByRole('link', { name: 'Lidlarga qaytish' }).click();
  const recent = page.getByRole('navigation', { name: 'Oxirgi ochilganlar' }).getByRole('link');
  await expect(recent.first()).toHaveText('E2E Panel Ikkinchi');
  await expect(recent.nth(1)).toHaveText('E2E Panel Birinchi');
  const cookie = (await page.context().cookies()).find((c) => c.name === 'ajr_recent')!;
  expect(cookie.value).toMatch(/^[0-9a-f.-]+$/);

  await recent.nth(1).click();
  await expect(page.getByRole('heading', { level: 1, name: 'E2E Panel Birinchi' })).toBeVisible();
  await page.getByRole('link', { name: 'Lidlarga qaytish' }).click();
  await expect(recent.first()).toHaveText('E2E Panel Birinchi');

  await operatorRow(page).click();
  await operatorMenu(page).getByRole('menuitem', { name: 'Chiqish' }).click();
  await expect(page).toHaveURL(/\/kirish/);
  await page.getByLabel('Login').fill('operator2');
  await page.getByLabel('Parol').fill(PASSWORD);
  await page.getByRole('button', { name: 'Kirish' }).click();
  await expect(operatorRow(page)).toContainText('Kamola');
  await expect(recent).toHaveCount(0);
});

test('U33 board: one white row on top, equal lanes, one standard card', async ({ page }) => {
  await login(page);
  await page.goto('/lidlar');
  const strip = page.locator('[data-strip]');
  expect(Math.round((await strip.boundingBox())!.height)).toBe(64);
  // Left to right: which board, search, which view, filter, messages, new lead.
  const xs = [];
  for (const l of [
    page.getByRole('navigation', { name: 'Lidlar yoki Baza' }),
    page.getByPlaceholder('Ism yoki telefon'),
    page.getByRole('group', { name: 'Ko‘rinish' }),
    page.getByRole('button', { name: 'Filtr', exact: true }),
    messages(page),
    page.getByRole('button', { name: 'Yangi lid qo‘shish' }),
  ])
    xs.push((await l.boundingBox())!.x);
  expect(xs).toEqual([...xs].sort((a, b) => a - b));

  const size = await board(page)
    .locator('[data-lead]')
    .evaluateAll((els) => [
      ...new Set(
        els.map((e) => e.getBoundingClientRect()).map((r) => `${Math.round(r.width)}x${Math.round(r.height)}`),
      ),
    ]);
  expect(size).toEqual(['220x122']);
  const lanes = await board(page)
    .locator('[data-stage]')
    .evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().width)))]);
  expect(lanes).toEqual([236]);

  // Every open card says the day and the hour the same way; a new lead is never red.
  const times = await board(page).locator('[data-due]').allInnerTexts();
  for (const t of times) expect(t.trim()).toMatch(/^\d{1,2}-[a-z]{3}, \d\d:\d\d$/);
  await expect(lane(page, 'new').getByRole('img', { name: 'Kechikkan' })).toHaveCount(0);
  await expect(lane(page, 'no_answer').getByRole('img', { name: 'Kechikkan' }).first()).toBeVisible();

  // The call button is always there; "Ko‘tarmadi" and copying come with the mouse, and the card does not grow.
  const card = lane(page, 'new').locator('[data-lead]').first();
  await page.mouse.move(700, 5);
  await expect(card.getByRole('link', { name: /qo‘ng‘iroq qilish/ })).toBeVisible();
  await expect(card.getByRole('button', { name: /Ko‘tarmadi$/ })).toBeHidden();
  await overCard(card);
  await expect(card.getByRole('button', { name: /Ko‘tarmadi$/ })).toBeVisible();
  await expect(card.getByRole('button', { name: /raqamini nusxalash/ })).toBeVisible();
  expect(Math.round((await card.boundingBox())!.height)).toBe(122);
});

test('U33 board: the bottom bar comes while a card is dragged; a drop on "Atkaz" asks the reason', async ({ page }) => {
  await login(page);
  await newLeadCard(page, 'E2E Pastki qator', '97 033 20 03');
  await page.goto('/lidlar');
  const card = board(page).locator('[data-lead]').filter({ hasText: 'E2E Pastki qator' });
  const bar = page.locator('[data-drop-bar]');
  await expect(bar).toHaveCount(0);
  const lift = async () => {
    await card.scrollIntoViewIfNeeded();
    const r = (await card.boundingBox())!;
    await page.mouse.move(r.x + 60, r.y + 30);
    await page.mouse.down();
    await page.mouse.move(r.x + 90, r.y + 50, { steps: 5 });
    await expect(bar).toBeVisible();
  };
  await lift();
  await expect(bar.locator('[data-drop]')).toHaveText(['Zakaz', 'Atkaz', 'Spam']);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(bar).toHaveCount(0);
  await expect(page).toHaveURL(/\/lidlar$/);

  await lift();
  const tile = (await bar.locator('[data-drop="refused"]').boundingBox())!;
  await page.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2, { steps: 8 });
  await page.mouse.up();
  const dialog = page.getByRole('dialog', { name: 'E2E Pastki qator → Atkaz' });
  await expect(dialog.getByRole('button', { name: 'Qimmat' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Bekor qilish' }).click();
  await expect(bar).toHaveCount(0);
  await expect(lane(page, 'new').getByText('E2E Pastki qator')).toBeVisible();
});

test('U33 "Xabarlar": messages and new leads in one list; "Hammasi o‘qildi" leaves the stages alone', async ({
  page,
}) => {
  await login(page, 'operator2');
  await newLeadCard(page, 'E2E Xabar Mijoz', '97 033 20 04');
  await page.goto('/vazifalar');
  await expect(page.getByRole('button', { name: /^(Chat|Bildirishnomalar)/ })).toHaveCount(0);
  await expect(messages(page)).toHaveAccessibleName(/, \d+ ta yangi$/);
  await messages(page).click();
  const list = page.getByRole('dialog', { name: 'Xabarlar' });
  await expect(
    list.getByRole('link', { name: /^Yangi lid \(yangi\).*E2E Xabar Mijoz qo‘ng‘iroq kutmoqda/ }),
  ).toBeVisible();

  await list.getByRole('button', { name: 'Hammasi o‘qildi' }).click();
  await expect(messages(page)).toHaveAccessibleName('Xabarlar');
  await page.reload();
  await expect(messages(page)).toHaveAccessibleName('Xabarlar');
  await messages(page).click();
  await list.getByRole('link', { name: /E2E Xabar Mijoz/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'E2E Xabar Mijoz' })).toBeVisible();
  await page.goto('/lidlar');
  await expect(lane(page, 'new').getByText('E2E Xabar Mijoz')).toBeVisible();
});

test('U33 phone: the menu under the thumb, one stage at a time, search on demand', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    locale: 'uz-UZ',
    timezoneId: 'Asia/Tashkent',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  try {
    await login(page);
    const menu = page.getByRole('navigation', { name: 'Asosiy menyu' });
    await expect(menu.getByRole('link')).toHaveCount(4);
    await expect(panel(page)).toHaveCount(0);
    await menu.getByRole('link', { name: /Lidlar/ }).click();
    await expect(page).toHaveURL(/\/lidlar$/);
    await settle(page);

    const tabs = page.getByRole('group', { name: 'Etaplar' });
    await expect(tabs.getByRole('button')).toHaveCount(9);
    await expect(board(page).locator('[data-stage]:visible')).toHaveCount(1);
    // Under a finger "Ko‘tarmadi" is always there (in every stage it can be pressed in).
    const quick = (await lane(page, 'new')
      .getByRole('button', { name: /Ko‘tarmadi$/ })
      .first()
      .boundingBox())!;
    expect(Math.min(quick.width, quick.height)).toBeGreaterThanOrEqual(44);
    await tabs.getByRole('button', { name: /^Ko‘tarmadi/ }).click();
    await expect(lane(page, 'no_answer')).toBeVisible();
    await expect(lane(page, 'new')).toBeHidden();
    const card = lane(page, 'no_answer').locator('[data-lead]').first();
    for (const target of [
      card.getByRole('link', { name: /qo‘ng‘iroq qilish/ }),
      tabs.getByRole('button').first(),
      menu.getByRole('link').first(),
      messages(page),
    ]) {
      const b = (await target.boundingBox())!;
      expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
    }
    // The chosen stage is kept; the board ends above the menu.
    await page.reload();
    await settle(page);
    await expect(tabs.getByRole('button', { name: /^Ko‘tarmadi/ })).toHaveAttribute('aria-pressed', 'true');
    const b = (await board(page).boundingBox())!;
    expect(b.y + b.height).toBeLessThanOrEqual((await menu.boundingBox())!.y);

    const search = page.getByPlaceholder('Ism yoki telefon');
    await expect(search).toBeHidden();
    await page.getByRole('button', { name: 'Qidiruv va filtr' }).click();
    await expect(search).toBeFocused();
    await page.getByRole('button', { name: 'Filtr', exact: true }).click();
    const pop = (await page.getByRole('dialog', { name: 'Filtr' }).boundingBox())!;
    expect(pop.x).toBeGreaterThanOrEqual(0);
    expect(pop.x + pop.width).toBeLessThanOrEqual(390);
    await page.keyboard.press('Escape');

    await messages(page).click();
    const list = (await page.getByRole('dialog', { name: 'Xabarlar' }).boundingBox())!;
    expect(list.x).toBe(8);
    expect(list.width).toBe(374);
    await page.keyboard.press('Escape');

    await menu.getByRole('button', { name: 'Yana' }).click();
    const more = page.getByRole('dialog', { name: 'Yana' });
    for (const n of ['AI agent', 'Mening profilim']) await expect(more.getByRole('link', { name: n })).toBeVisible();
    await expect(more.getByRole('button', { name: 'Chiqish' })).toBeVisible();
    await more.getByRole('link', { name: 'Mening profilim' }).click();
    await expect(page).toHaveURL(/\/profil$/);
    await expect(more).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  } finally {
    await context.close();
  }
});

test('U33 phone: a held card goes to another stage through the row of stages', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    locale: 'uz-UZ',
    timezoneId: 'Asia/Tashkent',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  try {
    await login(page);
    await newLeadCard(page, 'E2E Barmoq Mijoz', '97 033 20 05');
    await page.goto('/lidlar');
    await settle(page);
    const card = board(page).locator('[data-lead]').filter({ hasText: 'E2E Barmoq Mijoz' });
    await card.scrollIntoViewIfNeeded();
    const from = (await card.boundingBox())!;
    const to = (await page.locator('[data-drop="no_answer"]').first().boundingBox())!;
    const cdp = await context.newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const [x, y] = [from.x + 120, from.y + 40];
    await touch('touchStart', x, y);
    await expect(page.locator('[data-drop-bar]')).toBeVisible();
    for (let i = 1; i <= 8; i++)
      await touch('touchMove', x + ((to.x + 40 - x) * i) / 8, y + ((to.y + to.height / 2 - y) * i) / 8);
    await touch('touchEnd');
    await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Ko‘tarmadi');
    await page
      .getByRole('group', { name: 'Etaplar' })
      .getByRole('button', { name: /^Ko‘tarmadi/ })
      .click();
    await expect(lane(page, 'no_answer').getByText('E2E Barmoq Mijoz')).toBeVisible();
    await expect(stageForm(page)).toHaveCount(0);
  } finally {
    await context.close();
  }
});

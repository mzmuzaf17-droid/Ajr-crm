import type { APIRequestContext, Page } from '@playwright/test';
import { expect, login, test } from './helpers';

/** 18.4 (B4.4): the ROP chooses how new leads are given out; the admin binds an ad to a room. */
const card = (page: Page) =>
  page.locator('section').filter({ has: page.getByRole('heading', { name: 'Yangi lidlarni taqsimlash' }) });

const arrives = async (request: APIRequestContext, phone: string) => {
  const r = await request.post('/api/inbound/demo-website?token=demo-token', { data: { name: 'Taqsimot', phone } });
  expect(r.ok()).toBe(true);
};

async function choose(page: Page, label: string) {
  await card(page).getByRole('radio', { name: label }).check();
  const save = card(page).getByRole('button', { name: 'Saqlash' });
  if (await save.isEnabled()) {
    await save.click();
    await expect(card(page).getByRole('status')).toContainText('Saqlandi');
  }
}

test('ROP: by result — one lead each, the rest wait; the numbers can be changed; back to by hand', async ({
  page,
  request,
}) => {
  await login(page, 'rop');
  await page.goto('/xona');
  await expect(card(page).getByRole('radio', { name: 'Qo‘lda' })).toBeChecked();
  await expect(card(page)).toContainText('Hozir ROP qo‘lda beradi');
  try {
    await card(page).getByRole('radio', { name: 'Samaradorlikka qarab' }).check();
    await expect(card(page).getByLabel('Bir martada, ta lid')).toHaveValue('4');
    await expect(card(page).getByLabel('Keyingisi uchun zakaz, so‘m')).toHaveValue('2 500 000');

    await card(page).getByLabel('Bir martada, ta lid').fill('0');
    await card(page).getByRole('button', { name: 'Saqlash' }).click();
    await expect(card(page).getByRole('alert')).toHaveText('Lid soni 1 dan 100 gacha bo‘lsin');

    await card(page).getByLabel('Bir martada, ta lid').fill('1');
    await card(page).getByLabel('Keyingisi uchun zakaz, so‘m').fill('500000');
    await choose(page, 'Samaradorlikka qarab');
    const row = (name: string) => card(page).getByRole('row').filter({ hasText: name });
    await expect(row('Dilnoza Karimova')).toContainText('0 / 1');
    await expect(row('Dilnoza Karimova')).toContainText('yana 1 ta lid oladi');

    for (const n of [1, 2, 3]) await arrives(request, `+99893700440${n}`);
    await page.reload();
    await expect(card(page).getByRole('cell', { name: '1 / 1' })).toHaveCount(2);
    await expect(row('Dilnoza Karimova')).toContainText('yana 500 000 so‘m kerak');

    // The third lead waited; a bigger number gives it out at once.
    await card(page).getByLabel('Bir martada, ta lid').fill('2');
    await card(page).getByRole('button', { name: 'Saqlash' }).click();
    await expect(card(page).getByRole('status')).toHaveText('Saqlandi. Kutib turgan 1 ta lid berildi');
    await expect(card(page).getByRole('cell', { name: '2 / 2' })).toHaveCount(1);

    // The history of the card says why the operator has it.
    await page.goto('/lidlar?view=list&q=937004401');
    await page
      .getByRole('link', { name: /Taqsimot/ })
      .first()
      .click();
    await expect(page.getByText('Samaradorlik bo‘yicha taqsimlandi').first()).toBeVisible();
  } finally {
    await page.goto('/xona');
    await choose(page, 'Qo‘lda');
  }
  await expect(card(page)).toContainText('Hozir: ROP qo‘lda beradi');
});

test('ROP: an operator who is off gets no new lead until back at work', async ({ page, request }) => {
  await login(page, 'rop');
  await page.goto('/xona');
  const row = (name: string) => card(page).getByRole('row').filter({ hasText: name });
  const dayOff = card(page).getByRole('button', { name: 'Dilnoza Karimova: dam berish' });
  const back = card(page).getByRole('button', { name: 'Dilnoza Karimova: ishga qaytdi' });
  const count = async (name: string) =>
    Number(/(\d+) ta/.exec(await row(name).getByRole('cell').nth(1).innerText())![1]);
  try {
    await choose(page, 'Avtomatik');
    const had = await count('Dilnoza Karimova');
    await dayOff.click();
    await card(page).getByRole('button', { name: 'Bekor' }).click();
    await dayOff.click();
    // Today is offered; one press is enough.
    await card(page).getByLabel('Dilnoza Karimova: oxirgi dam kuni').press('Enter');
    await expect(row('Dilnoza Karimova')).toContainText('Bugun dam');

    for (const n of [1, 2, 3]) await arrives(request, `+99893700450${n}`);
    await page.reload();
    await expect(row('Dilnoza Karimova')).toContainText('Bugun dam');
    expect(await count('Dilnoza Karimova')).toBe(had);

    await back.click();
    await expect(dayOff).toBeVisible();
  } finally {
    if (await back.isVisible()) await back.click();
    await choose(page, 'Qo‘lda');
  }
});

test('the card fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await login(page, 'rop');
  await page.goto('/xona');
  await card(page).getByRole('radio', { name: 'Samaradorlikka qarab' }).check();
  const box = (await card(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
});

test('admin: an ad is bound to a room and stays bound', async ({ page }) => {
  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const room = page.getByLabel('Instagram forma: lidlar qaysi xonaga tushadi');
  await expect(room).toHaveValue('');
  await room.selectOption({ label: '1-xona' });
  await expect(room).toBeEnabled();
  await page.reload();
  await expect(room.locator('option:checked')).toHaveText('1-xona');
  await room.selectOption('');
  await expect(room).toBeEnabled();
  await page.reload();
  await expect(room).toHaveValue('');
});

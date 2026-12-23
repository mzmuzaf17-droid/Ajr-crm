// B3.2 and B3.3 (docs/loyiha.md 17): forbidden promises warn while a note is typed; ready answers on the lead card.
import { expect, login, test } from './helpers';
import type { Page } from '@playwright/test';

const shots = process.env.SHOTS_DIR;
/** No sideways scroll in every look and on both desktop sizes. `ready` puts the screen in place after a reload. */
async function fits(page: Page, what: string, ready: () => Promise<void>) {
  for (const scheme of ['light', 'asal', 'dark'] as const) {
    await page.evaluate((s) => localStorage.setItem('theme', s), scheme);
    for (const size of [
      { width: 1366, height: 768 },
      { width: 1920, height: 1080 },
    ]) {
      await page.setViewportSize(size);
      await page.reload();
      await ready();
      const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(wide, `${what} ${scheme} ${size.width}`).toBe(false);
      if (shots) await page.screenshot({ path: `${shots}/${what}-${scheme}-${size.width}.png` });
    }
  }
}

async function newLead(page: Page, name: string, phone: string, product: string) {
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill(name);
  await dialog.getByLabel('Telefon').fill(phone);
  await dialog.getByLabel('Mahsulot').selectOption({ label: product });
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

test('B3.2: a forbidden promise in a note warns at once, the note is still saved; the admin edits the list', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const box = page.getByRole('region', { name: 'Taqiqlangan va’dalar' });
  await expect(box.getByText('100% kafolat')).toBeVisible();
  await box.getByRole('button', { name: 'So‘z qo‘shish' }).click();
  const dialog = page.getByRole('dialog', { name: /taqiqlangan so‘z/i });
  await dialog.getByLabel('So‘z yoki ibora').fill('DORI');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Bu so‘z ro‘yxatda bor');
  await dialog.getByLabel('So‘z yoki ibora').fill('bir kunda tuzal');
  await dialog.getByLabel('Operatorga maslahat (ixtiyoriy)').fill('E2E: muddat aytmang');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog).toBeHidden();
  await expect(box.getByText('bir kunda tuzal')).toBeVisible();

  await login(page);
  await newLead(page, 'E2E Vada Mijoz', '97 555 88 41', 'AJR Sedana Men');
  const note = page.getByRole('textbox', { name: 'Ichki izoh' });
  const composer = page.getByRole('form', { name: 'Izoh va vazifa' });
  const warn = composer.getByRole('status', { name: 'Taqiqlangan va’da' });
  await note.fill('Bu dori emas dedim, dorixonada yo‘q');
  await expect(warn).toBeEmpty();
  const text = 'Bir kunda tuzalasiz, 100% kafolat dedim';
  await note.fill(text);
  await expect(warn).toContainText('“Bir kunda tuzalasiz”. E2E: muddat aytmang');
  await expect(warn).toContainText('“100% kafolat”');
  // The unsent note is a draft, so it is still there after each reload.
  await fits(page, 'karta-vada', () => expect(warn).toContainText('100% kafolat'));

  await page.setViewportSize({ width: 1366, height: 768 });
  await composer.getByRole('button', { name: /Saqlash|Yuborish/ }).click();
  await expect(note).toHaveValue('');
  await expect(warn).toBeEmpty();
  await expect(page.getByText(text).first()).toBeVisible();

  // The same warning in a stage form.
  await page.getByRole('button', { name: /O‘zgartirish/ }).click();
  await page.getByRole('option', { name: /^Zakaz/ }).click();
  await page.getByLabel('Izoh (ixtiyoriy)').fill('davolaydi dedim');
  await expect(page.getByText('Mijozga va’da qilmang: “davolaydi”.')).toBeVisible();

  await login(page, 'admin');
  await page.goto('/sozlamalar');
  await box.getByRole('button', { name: 'bir kunda tuzal: tahrirlash' }).click();
  await dialog.getByRole('button', { name: 'O‘chirish' }).click();
  await dialog.getByRole('button', { name: 'Rostdan o‘chirilsinmi?' }).click();
  await expect(dialog).toBeHidden();
  await expect(box.getByText('bir kunda tuzal')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('B3.3: the admin writes answers to objections; the card shows those of its product and the general ones', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const box = page.getByRole('region', { name: 'E’tirozlar va javoblar' });
  await box.getByRole('button', { name: 'E’tiroz qo‘shish' }).click();
  const dialog = page.getByRole('dialog', { name: /e’tiroz/i });
  await dialog.getByLabel('Mahsulot').selectOption({ label: 'AJR Sedana Omega' });
  await dialog.getByLabel('Mijoz nima deydi').fill('E2E: hidi yoqmaydi');
  await dialog.getByLabel('Operator nima deb javob beradi').fill('E2E: bu dori');
  await expect(dialog.getByText('Mijozga va’da qilmang: “dori”.')).toBeVisible();
  await dialog.getByLabel('Operator nima deb javob beradi').fill('E2E: kapsulada hid yo‘q\nikkinchi qator');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog).toBeHidden();
  await expect(box.getByRole('region', { name: 'AJR Sedana Omega' })).toContainText('E2E: hidi yoqmaydi');
  await fits(page, 'sozlamalar', () => box.scrollIntoViewIfNeeded());

  await login(page);
  await page.setViewportSize({ width: 1366, height: 768 });
  await newLead(page, 'E2E Etiroz Mijoz', '97 555 88 42', 'AJR Sedana Omega');
  const list = page.locator('[data-objections]');
  const answer = list.getByText('E2E: kapsulada hid yo‘q');
  const open = async () => {
    await list.getByText('E’tirozlarga javob').click();
    await list.getByText('E2E: hidi yoqmaydi').click();
    await expect(answer).toBeVisible();
  };
  await expect(answer).toBeHidden();
  await open();
  // The product's own answer is first, then the general ones; another product's answer is not here.
  await expect(list.locator('li summary')).toHaveText([
    'E2E: hidi yoqmaydi',
    'O‘ylab ko‘raman',
    'Kuryerga ishonmayman',
  ]);
  await expect(list.getByText('Qimmat ekan')).toHaveCount(0);
  await fits(page, 'karta-etiroz', open);
  expect(errors).toEqual([]);
});

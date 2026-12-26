import { expect, login, test } from './helpers';

/** 18.3: an application that gave no lead is seen by the ROP, corrected and turned into a lead. */
test('the ROP turns a failed application into a lead, or takes it off the list', async ({ page, request }) => {
  const send = (data: object) => request.post('/api/inbound/demo-website?token=demo-token', { data });
  const answer = { ism: 'Jurnal Mijoz', telefon_raqamingiz: '97 555 10 20', kasallik: 'maxfiy javob' };
  expect((await send(answer)).status()).toBe(422);
  expect((await send(answer)).status()).toBe(422);
  expect((await send({ name: 'Jurnal Keraksiz', phone: '12' })).status()).toBe(422);

  // Typed to the bot as a text: an application too.
  const typed = await request.post('/api/inbound/demo-telegram?token=demo-token', {
    data: { update_id: 91, message: { text: 'Jurnal Bot 97 555 10 21', chat: { id: 1 } } },
  });
  expect(await typed.json()).toEqual({ ok: true, status: 'kept' });

  await login(page, 'rop');
  await page.getByRole('link', { name: /Arizalar/ }).click();
  await expect(page).toHaveURL(/\/arizalar/);
  const row = page.getByRole('listitem').filter({ hasText: 'telefon_raqamingiz' });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Telefon topilmadi');
  await expect(row).toContainText('2 marta kelgan');
  await expect(page.getByText('maxfiy javob')).toHaveCount(0);

  const other = page.getByRole('listitem').filter({ has: page.locator('input[value="Jurnal Keraksiz"]') });
  await expect(other).toContainText('Telefon noto‘g‘ri');
  await other.getByRole('button', { name: 'Keraksiz' }).click();
  await other.getByRole('button', { name: 'Ha, o‘chirilsin' }).click();
  await expect(other).toHaveCount(0);

  // The number found in an unknown field is already in its place; a wrong one is refused and nothing is lost.
  await expect(row.getByLabel('Telefon')).toHaveValue('+998 97 555 10 20');
  await row.getByLabel('Telefon').fill('97 555');
  await row.getByRole('button', { name: 'Lid ochish' }).click();
  await expect(row.getByRole('alert')).toContainText('Telefon raqami noto‘g‘ri');
  await row.getByLabel('Telefon').fill('97 555 10 20');
  await row.getByLabel('Ism').fill('Jurnal Mijoz');
  await row.getByRole('button', { name: 'Lid ochish' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Lid ochildi: Jurnal Mijoz' })).toBeVisible();
  await expect(row).toHaveCount(0);

  const bot = page.getByRole('listitem').filter({ hasText: 'Telegram botga matn qilib yozilgan' });
  await expect(bot.getByLabel('Telefon')).toHaveValue('+998 97 555 10 21');

  // The accepted one is in the list below; the card opens from the message.
  await expect(page.getByRole('table', { name: 'Oxirgi qabul qilingan arizalar' })).toContainText('97 555 10 20');
  await page.getByRole('link', { name: 'Kartani ochish' }).click();
  await expect(page).toHaveURL(/\/lid\//);
  await expect(page.getByText('Jurnal Mijoz').first()).toBeVisible();
});

test('an operator has no "Arizalar"', async ({ page }) => {
  await login(page);
  await expect(page.getByRole('link', { name: /Arizalar/ })).toHaveCount(0);
  await page.goto('/arizalar');
  await expect(page.getByRole('heading', { name: 'Arizalar' })).toHaveCount(0);
});

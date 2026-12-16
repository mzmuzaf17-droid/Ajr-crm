// Backend plan step 11: the admin makes an API key; /api/v1 works with it and stops after "Bekor qilish".
import { expect, login, test } from './helpers';

test('API key: search and add leads, then revoke', async ({ page, request }) => {
  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const card = page.locator('section').filter({ hasText: 'API kalitlar' });
  await card.getByLabel('Kalit nomi').fill('E2E API');
  await card.getByLabel('Kim nomidan').selectOption({ label: 'Muzaffar (admin) (Admin)' });
  await card.getByRole('button', { name: 'Kalit yaratish' }).click();
  const key = await card.locator('code').filter({ hasText: /^ajr_/ }).innerText();
  const auth = { authorization: `Bearer ${key}` };

  expect((await request.get('/api/v1/leads?q=998')).status()).toBe(401);
  expect((await request.get('/api/v1/leads?q=ab', { headers: auth })).status()).toBe(400);
  const made = await request.post('/api/v1/leads', {
    headers: auth,
    data: { full_name: 'E2E API mijoz', phone: '+998935558811' },
  });
  expect(made.status()).toBe(201);
  const lead = (await made.json()).data.id as string;
  const orders = await request.get(`/api/v1/orders?lead=${lead}`, { headers: auth });
  expect(orders.status()).toBe(200);
  expect((await orders.json()).data).toEqual([]);
  const found = await request.get('/api/v1/leads?q=E2E API mijoz', { headers: auth });
  expect((await found.json()).data).toEqual([
    expect.objectContaining({ full_name: 'E2E API mijoz', phone: '+998935558811' }),
  ]);

  await card.getByRole('button', { name: 'Bekor qilish: E2E API' }).click();
  await expect(card.getByRole('button', { name: 'Bekor qilish: E2E API' })).toHaveCount(0);
  expect((await request.get('/api/v1/leads?q=E2E', { headers: auth })).status()).toBe(401);
});

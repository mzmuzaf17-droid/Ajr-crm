// Backend plan step 8: the admin takes export away from ROP; ROP loses the button and the file.
import { expect, login, test } from './helpers';

test('admin turns ROP export off and on again', async ({ page, browser }) => {
  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const box = page.getByLabel('ROP: Excel eksport');
  await expect(box).toBeChecked();
  await box.click();
  await expect(box).not.toBeChecked();

  const rop = await browser.newPage();
  await login(rop, 'rop');
  await rop.goto('/lidlar');
  await expect(rop.getByRole('link', { name: /Excel eksport/ })).toHaveCount(0);
  expect((await rop.request.get('/api/eksport')).status()).toBe(403);

  await page.reload();
  await page.getByLabel('ROP: Excel eksport').click();
  await expect(page.getByLabel('ROP: Excel eksport')).toBeChecked();
  expect((await rop.request.get('/api/eksport')).status()).toBe(200);
  await rop.close();
});

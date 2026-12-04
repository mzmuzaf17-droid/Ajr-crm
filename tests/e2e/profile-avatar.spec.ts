import sharp from 'sharp';
import { expect, login, test } from './helpers';

test('profile photo upload, replace, reload, and remove', async ({ page }) => {
  const picture = (color: string) =>
    sharp({ create: { width: 30, height: 30, channels: 3, background: color } })
      .png()
      .toBuffer();
  await login(page);
  await page.goto('/profil');
  const fileInput = page.locator('input[type="file"][accept*="image/webp"]');
  await expect(page.getByRole('button', { name: 'Rasm qo‘yish' })).toBeVisible();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Rasm qo‘yish' }).click(),
  ]);
  await chooser.setFiles({ name: 'sinov.png', mimeType: 'image/png', buffer: await picture('teal') });
  const photo = page.getByRole('img', { name: 'Profil rasmi' });
  await expect(photo).toBeVisible();
  const first = await photo.getAttribute('src');
  await page.reload();
  await expect(photo).toHaveAttribute('src', first!);

  await fileInput.setInputFiles({ name: 'ikkinchi.png', mimeType: 'image/png', buffer: await picture('purple') });
  await expect(photo).not.toHaveAttribute('src', first!);
  await fileInput.setInputFiles({ name: 'buzilgan.png', mimeType: 'image/png', buffer: Buffer.from('invalid') });
  await expect(page.getByRole('alert').filter({ hasText: 'Rasmni ochib bo‘lmadi' })).toBeVisible();
  await page.getByRole('button', { name: 'Olib tashlash' }).click();
  await expect(photo).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Rasm qo‘yish' })).toBeVisible();
});

// B3.1 (docs/loyiha.md 17): the admin writes caution rules; the card and the order form warn from the questionnaire.
import { expect, login, test } from './helpers';

test('B3.1: caution rules from Sozlamalar warn on the card and in the order form, and never block the order', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const shots = process.env.SHOTS_DIR;
  const fits = async (what: string) => {
    for (const scheme of ['light', 'dark'] as const) {
      await page.evaluate((s) => localStorage.setItem('theme', s), scheme);
      await page.reload();
      for (const size of [
        { width: 1366, height: 768 },
        { width: 1920, height: 1080 },
      ]) {
        await page.setViewportSize(size);
        const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        expect(wide, `${what} ${scheme} ${size.width}`).toBe(false);
        if (shots) {
          await page
            .getByRole('region', { name: /Ehtiyot/ })
            .first()
            .scrollIntoViewIfNeeded();
          await page.screenshot({ path: `${shots}/${what}-${scheme}-${size.width}.png` });
        }
      }
    }
  };

  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const box = page.getByRole('region', { name: 'Ehtiyot qoidalari' });
  await box.getByRole('button', { name: 'AJR Sedana Men: ehtiyot qoidalari' }).click();
  const rules = page.getByRole('dialog', { name: /Ehtiyot qoidalari/ });
  await rules.getByLabel('Surunkali kasalligi bo‘lsa').fill('E2E: avval shifokoridan so‘rasin');
  await rules.getByLabel('Yosh: dan').fill('60');
  await rules.getByLabel('Yosh: gacha').fill('18');
  await rules.getByRole('button', { name: 'Saqlash' }).click();
  await expect(rules.getByRole('alert')).toContainText('Yosh chegarasi noto‘g‘ri');
  await rules.getByLabel('Yosh: dan').fill('18');
  await rules.getByLabel('Yosh: gacha').fill('60');
  await rules.getByRole('button', { name: 'Saqlash' }).click();
  await expect(rules).toBeHidden();
  await expect(box.getByText('surunkali kasallik, 18–60 yosh')).toBeVisible();
  await fits('sozlamalar');

  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Ehtiyot Mijoz');
  await dialog.getByLabel('Telefon').fill('97 555 77 31');
  await dialog.getByLabel('Mahsulot').selectOption({ label: 'AJR Sedana Men' });
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Ehtiyot Mijoz' })).toBeVisible();

  const card = page.url();

  // The questions were not asked yet.
  const warn = page.getByRole('region', { name: 'Ehtiyot bo‘ling' });
  await expect(warn).toContainText('Mijozdan so‘rang: surunkali kasallik, yosh');

  await page.getByRole('button', { name: 'Tahrirlash' }).click();
  const info = page.getByRole('dialog', { name: 'Mijoz ma’lumoti' });
  await info.getByLabel('Yoshi').fill('67');
  await info.getByLabel('Surunkali kasallik').fill('qandli diabet');
  await info.getByRole('button', { name: 'Saqlash' }).click();
  await expect(info).toBeHidden();
  await expect(warn).toContainText('Surunkali kasallik: qandli diabet');
  await expect(warn).toContainText('AJR Sedana Men: E2E: avval shifokoridan so‘rasin');
  await expect(warn).toContainText('Yosh: 67');
  await expect(warn).not.toContainText('Mijozdan so‘rang');
  await fits('karta');

  // An order can also be confirmed from Vazifalar and from the Lidlar board: the same warning there.
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/vazifalar?qongiroq=1');
  await page.getByRole('button', { name: 'Natija: E2E Ehtiyot Mijoz' }).click();
  const result = page.getByRole('dialog', { name: /E2E Ehtiyot Mijoz/ });
  await result.getByRole('button', { name: 'Zakaz', exact: true }).click();
  await expect(result.getByRole('region', { name: 'Ehtiyot bo‘ling' })).toContainText('qandli diabet');
  if (shots) await page.screenshot({ path: `${shots}/vazifalar-dark-1366.png` });
  await page.goto('/lidlar?q=E2E+Ehtiyot');
  await page
    .locator('[data-lead]')
    .filter({ hasText: 'E2E Ehtiyot Mijoz' })
    .dragTo(page.getByRole('region', { name: 'Zakaz', exact: true }));
  const board = page.getByRole('dialog', { name: /E2E Ehtiyot Mijoz/ });
  await expect(board.getByRole('region', { name: 'Ehtiyot bo‘ling' })).toContainText('qandli diabet');
  await page.goto(card);

  // The order form follows the chosen product: no rule for another one, only the general advice.
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.getByRole('button', { name: /O‘zgartirish/ }).click();
  await page.getByRole('option', { name: /^Zakaz/ }).click();
  const inForm = page.locator('form').getByRole('region', { name: 'Ehtiyot bo‘ling' });
  await expect(inForm).toContainText('avval shifokoridan so‘rasin');
  await page.getByLabel('1-mahsulot').selectOption({ label: 'AJR Sedana Kids' });
  await expect(inForm).toContainText('Qoida yozilmagan. Avval shifokor bilan maslahatlashsin.');
  await expect(inForm).not.toContainText('Yosh: 67');
  await page.getByLabel('1-mahsulot').selectOption({ label: 'AJR Sedana Men' });
  if (shots) await page.screenshot({ path: `${shots}/zakaz-dark-1366.png` });

  // A warning, not a block.
  await page.getByLabel(/Jami summa/).fill('400000');
  await page.getByRole('button', { name: 'Zakazni tasdiqlash' }).click();
  await expect(page.locator('[data-stage-trigger]')).toContainText('Zakaz');
  await expect(warn).toContainText('qandli diabet');
  expect(errors).toEqual([]);
});

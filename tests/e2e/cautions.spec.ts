// B3.1 (docs/loyiha.md 17): the admin writes caution rules; the card and the order form warn from the questionnaire.
import { clientPane, expect, login, newLeadCard, orderWindow, placeOrder, stageNow, step, test } from './helpers';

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
        if (shots) await page.screenshot({ path: `${shots}/${what}-${scheme}-${size.width}.png` });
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
  await newLeadCard(page, 'E2E Ehtiyot Mijoz', '97 555 77 31', 'AJR Sedana Men');
  const pane = clientPane(page);
  const warn = orderWindow(page).getByRole('note', { name: 'Ehtiyot bo‘ling' });
  const close = async () => {
    await orderWindow(page).getByRole('button', { name: 'Yopish' }).click();
    await expect(orderWindow(page)).toHaveCount(0);
  };

  // The questions were not asked yet: the order window says what to ask first.
  await step(page, 'Zakaz').click();
  await expect(warn).toContainText('Avval so‘rang:');
  await expect(warn).toContainText(/surunkali kasallik/i);
  await close();

  await pane.getByRole('button', { name: 'Kiritish: Yoshi, jinsi' }).click();
  await pane.getByLabel('Yoshi, jinsi').fill('67, erkak');
  await pane.getByLabel('Yoshi, jinsi').press('Enter');
  await expect(pane.getByRole('button', { name: '67, erkak' })).toBeVisible();
  await pane.getByRole('button', { name: 'Kiritish: Surunkali kasallik' }).click();
  await pane.getByLabel('Surunkali kasallik').fill('qandli diabet');
  await pane.getByLabel('Surunkali kasallik').press('Enter');
  // On the card a risky answer carries a sign with the reason.
  await expect(pane.getByRole('img', { name: /avval shifokoridan so‘rasin/ })).toBeVisible();
  await fits('karta');

  // The order window follows the chosen product: no rule for another one, only the general advice.
  await page.setViewportSize({ width: 1366, height: 768 });
  await step(page, 'Zakaz').click();
  await expect(warn).toContainText('Surunkali kasallik: qandli diabet');
  await expect(warn).toContainText('AJR Sedana Men: E2E: avval shifokoridan so‘rasin');
  await expect(warn).toContainText('Yosh: 67');
  const w = orderWindow(page);
  await w.getByRole('button', { name: 'Olib tashlash: AJR Sedana Men' }).click();
  await w.getByRole('button', { name: 'Qo‘shish: AJR Sedana Kids' }).click();
  await expect(warn).toContainText('Avval shifokor bilan maslahatlashsin.');
  await expect(warn).not.toContainText('Yosh: 67');
  await w.getByRole('button', { name: 'Qo‘shish: AJR Sedana Men' }).click();
  await w.getByRole('button', { name: 'Olib tashlash: AJR Sedana Kids' }).click();
  await expect(warn).toContainText('Yosh: 67');
  if (shots) await page.screenshot({ path: `${shots}/zakaz-dark-1366.png` });

  // A warning, not a block.
  await placeOrder(page, { total: '400000' });
  await expect(stageNow(page)).toContainText('Zakaz');
  expect(errors).toEqual([]);
});

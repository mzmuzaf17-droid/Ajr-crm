import { expect, test } from '@playwright/test';
import { login, USERS } from './helpers';

// S23 (D-39): operator window v2 — home, shell, search, tasks, Uzbek dates, dark theme.

test('home: next lead first; the call button logs an attempt (AC-150)', async ({ page }) => {
  await login(page, USERS.dilnoza);
  await expect(page).toHaveURL(/\/$/);
  const hero = page.getByTestId('next-lead');
  await expect(hero).toContainText('Keyingi lid');
  await expect(page.getByTestId('today-kpis')).toContainText('Bugungi qo‘ng‘iroq urinishlari');
  const kpi = page.getByTestId('today-kpis').locator('div').first().locator('dd');
  const before = Number(await kpi.textContent());
  await hero.getByRole('link', { name: 'Qo‘ng‘iroq qilish' }).evaluate((a: HTMLAnchorElement) => {
    a.addEventListener('click', (e) => e.preventDefault(), { once: true });
    a.click();
  });
  await expect(kpi).toHaveText(String(before + 1));
  await page.screenshot({ path: 'test-results/ui/bosh-sahifa.png' });
  await hero.getByRole('link', { name: /Kartochkani ochish/ }).click();
  await expect(page.getByRole('group', { name: 'Etaplar' })).toBeVisible();
});

test('labeled menu collapses and remembers; user menu has theme and sign out (AC-151, AC-155)', async ({ page }) => {
  await login(page, USERS.dilnoza);
  const nav = page.getByRole('navigation', { name: 'Asosiy menyu' });
  await expect(nav.getByRole('link', { name: 'Vazifalarim' })).toBeVisible();
  await expect(nav.getByText('Ish', { exact: true })).toBeVisible();
  await nav.getByRole('button', { name: 'Menyuni yig‘ish' }).click();
  await expect(nav.getByText('Ish', { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(nav.getByRole('button', { name: 'Menyuni ochish' })).toBeVisible();
  await nav.getByRole('button', { name: 'Menyuni ochish' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await nav.getByRole('button', { name: /^Foydalanuvchi menyusi/ }).click();
  await page.getByRole('button', { name: 'Yorug‘ mavzu' }).click();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await nav.getByRole('button', { name: /^Foydalanuvchi menyusi/ }).click();
  await page.getByRole('button', { name: 'Tungi mavzu' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await nav.getByRole('button', { name: /^Foydalanuvchi menyusi/ }).click();
  await expect(page.getByRole('link', { name: 'Parolni o‘zgartirish' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Chiqish' })).toBeVisible();
});

test('Ctrl+K finds my lead by the last 4 digits and opens it (AC-152)', async ({ page }) => {
  await login(page, USERS.dilnoza);
  const masked = (await page.getByTestId('next-lead').getByText(/\+998 \d\d \*\*\* \d\d \d\d/).textContent())!;
  const last4 = masked.replace(/\D/g, '').slice(-4);
  await page.keyboard.press('Control+k');
  const box = page.getByRole('dialog', { name: 'Qidiruv' });
  await box.getByLabel('Qidiruv so‘zi').fill(last4);
  await expect(box.getByRole('option').first()).toContainText(masked.trim());
  await page.screenshot({ path: 'test-results/ui/qidiruv.png' });
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/lid\//);
  await page.keyboard.press('Control+k');
  await box.getByLabel('Qidiruv so‘zi').fill('Bunday ism yoq');
  await expect(box.getByText('Hech narsa topilmadi.', { exact: false })).toBeVisible();
});

test('tasks: groups, move with the Uzbek calendar, done, week view (AC-153, AC-154)', async ({ page }) => {
  await login(page, USERS.dilnoza);
  await page.getByRole('link', { name: 'Vazifalarim' }).click();
  const first = page.getByTestId('task').first();
  const name = (await first.getByRole('link').textContent())!;
  await first.getByRole('button', { name: 'Ko‘chirish' }).click();
  await first.getByRole('button', { name: 'Yangi kun' }).click();
  const cal = page.getByRole('dialog', { name: 'Sana tanlash' });
  await expect(cal).toContainText(/Yanvar|Fevral|Mart|Aprel|May|Iyun|Iyul|Avgust|Sentabr|Oktabr|Noyabr|Dekabr/);
  await expect(cal).toContainText('Du');
  await cal.getByRole('button', { name: 'Keyingi oy' }).click();
  await cal.getByRole('button', { name: /^10\.\d\d\.\d{4}$/ }).click();
  await expect(first.getByRole('button', { name: 'Yangi kun' })).toContainText(/^10\.\d\d\.\d{4}$/);
  await first.getByLabel('Soat').selectOption({ index: 2 });
  await first.getByRole('button', { name: 'Ko‘chirishni saqlash' }).click();
  await expect(page.getByTestId('tasks-later').getByRole('link', { name })).toBeVisible();
  await page.screenshot({ path: 'test-results/ui/vazifalar.png', fullPage: true });

  const row = page.getByTestId('task').filter({ hasText: name }).first();
  await row.getByRole('button', { name: 'Bajarildi' }).click();
  await expect(page.getByTestId('task').filter({ hasText: name })).toHaveCount(0);

  await page.getByRole('tab', { name: 'Hafta' }).click();
  await expect(page.getByTestId('week')).toContainText('Dushanba');
  await page.getByRole('link', { name: 'Keyingi hafta ›' }).click();
  await expect(page).toHaveURL(/hafta=\d{4}-\d{2}-\d{2}/);
});

test('list filter dates use the Uzbek picker, not the browser field (AC-154)', async ({ page }) => {
  await login(page, USERS.dilnoza);
  await page.goto('/mijozlar?v=royxat');
  await expect(page.locator('input[type="date"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Kelgan sana: dan' }).click();
  await page.getByRole('dialog', { name: 'Sana tanlash' }).getByRole('button', { name: 'Bugun' }).click();
  await page.getByRole('button', { name: 'Filtrlash' }).click();
  await expect(page).toHaveURL(/dan=\d{4}-\d{2}-\d{2}/);
});

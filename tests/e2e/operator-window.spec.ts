import { expect, test } from '@playwright/test';
import { login, USERS } from './helpers';

// S18 operator window (D-37): search, saved filters, ‹ › by filter, kanban totals and time, tags.

test('search narrows the list and the total (AC-100)', async ({ page }) => {
  await login(page, USERS.kamola);
  await page.goto('/mijozlar?v=royxat');
  const all = Number(await page.getByTestId('total').textContent());
  const firstName = (await page.locator('tbody tr a').first().textContent())!.trim();
  await page.getByLabel('Qidiruv').fill(firstName.split(' ')[0]!);
  await page.getByRole('button', { name: 'Filtrlash' }).click();
  await expect(page).toHaveURL(/q=/);
  const found = Number(await page.getByTestId('total').textContent());
  expect(found).toBeGreaterThan(0);
  expect(found).toBeLessThan(all);
  for (const name of await page.locator('tbody tr a').allTextContents()) expect(name).toContain(firstName.split(' ')[0]!);
  await page.getByLabel('Qidiruv').fill('Bunday ism yoq');
  await page.getByRole('button', { name: 'Filtrlash' }).click();
  await expect(page.getByText('Bu filtr bo‘yicha lid topilmadi')).toBeVisible();
});

test('save a filter, apply it in one click, delete it (AC-101)', async ({ page }) => {
  await login(page, USERS.kamola);
  await page.goto('/mijozlar?v=royxat&etap=new');
  await page.getByRole('button', { name: /Saqlangan filtrlar/ }).click();
  await page.getByLabel('Joriy filtr nomi').fill('Yangilarim');
  await page.getByRole('button', { name: 'Saqlash', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Yangilarim' })).toBeVisible();
  await page.goto('/mijozlar?v=royxat');
  await page.getByRole('button', { name: /Saqlangan filtrlar · 1/ }).click();
  await page.getByRole('link', { name: 'Yangilarim' }).click();
  await expect(page).toHaveURL(/etap=new/);
  await expect(page.getByLabel('Etap')).toHaveValue('new');
  await page.getByRole('button', { name: /Saqlangan filtrlar/ }).click();
  await page.getByRole('button', { name: '“Yangilarim” filtrini o‘chirish' }).click();
  await expect(page.getByRole('link', { name: 'Yangilarim' })).toHaveCount(0);
});

test('‹ › in the card follow the list filter and order (AC-102)', async ({ page }) => {
  await login(page, USERS.kamola);
  await page.goto('/mijozlar?v=royxat&etap=new');
  const total = Number(await page.getByTestId('total').textContent());
  const links = page.locator('tbody tr a');
  const second = await links.nth(1).getAttribute('href');
  await links.first().click();
  await expect(page.getByText(new RegExp(`^1 / ${total}$`))).toBeVisible();
  await page.getByRole('link', { name: 'Keyingi lid' }).click();
  await expect(page).toHaveURL(new RegExp(second!.split('?')[0]!));
  await expect(page.getByText(new RegExp(`^2 / ${total}$`))).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Mijozlarim' }).click();
  await expect(page).toHaveURL(/v=royxat/);
  await expect(page).toHaveURL(/etap=new/);
});

test('kanban shows column money and time in stage (AC-103, AC-104)', async ({ page }) => {
  await login(page, USERS.dilnoza);
  await page.goto('/mijozlar?v=kanban');
  const ordered = page.getByRole('region', { name: 'Buyurtma chiqarildi' });
  await expect(ordered.getByTestId('column-sum')).toContainText(/[1-9][\d\s]*\sso‘m/);
  await expect(page.getByRole('region', { name: 'Yo‘qotildi' }).getByTestId('column-sum')).toHaveCount(0);
  await expect(page.getByText(/^Etapda: \d+ (daq|soat|kun)$/).first()).toBeVisible();
  await page.screenshot({ path: 'test-results/ui/kanban-s18.png' });
});

test('admin adds a tag; operator tags a lead and filters by it (AC-105)', async ({ page }) => {
  await login(page, USERS.admin);
  await page.goto('/sozlamalar?bolim=teglar');
  await page.getByLabel('Teg nomi').last().fill('Sinov tegi');
  await page.getByRole('button', { name: 'Qo‘shish' }).click();
  await expect(page.getByText('Saqlandi')).toBeVisible();

  await login(page, USERS.kamola);
  await page.goto('/mijozlar?v=royxat');
  await page.locator('tbody tr a').first().click();
  await page.getByRole('button', { name: /^(\+ Teg|Teglar)$/ }).click();
  await page.getByRole('checkbox', { name: 'Sinov tegi' }).click();
  await page.getByRole('button', { name: 'Teglarni saqlash' }).click();
  await expect(page.getByLabel(/^Teglar: .*Sinov tegi/).first()).toBeVisible();
  await expect(page.getByText(/Teglar: .*Sinov tegi/).last()).toBeVisible();
  const leadUrl = page.url().split('?')[0]!;
  await page.screenshot({ path: 'test-results/ui/lid-teg.png' });

  await page.goto('/mijozlar?v=royxat');
  await page.getByLabel('Teg', { exact: true }).selectOption({ label: 'Sinov tegi' });
  await page.getByRole('button', { name: 'Filtrlash' }).click();
  await expect(page.getByTestId('total')).toHaveText('1');
  expect(leadUrl).toContain((await page.locator('tbody tr a').first().getAttribute('href'))!.split('?')[0]!);
});

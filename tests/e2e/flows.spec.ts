import { expect, test } from '@playwright/test';
import { login, USERS } from './helpers';

test('login: wrong password is rejected, no account probing (AC-02)', async ({ page }) => {
  await page.goto('/kirish');
  await page.getByLabel('Telefon').fill(USERS.dilnoza);
  await page.getByLabel('Parol').fill('wrong-password');
  await page.getByRole('button', { name: 'Kirish' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Telefon yoki parol noto‘g‘ri' })).toBeVisible();
});

test('operator: queue, masked phones, kanban and list (AC-30, AC-31)', async ({ page }) => {
  await login(page, USERS.dilnoza);
  // S23 (AC-150): the operator starts on the home page; the queue is under "Mijozlarim".
  await expect(page.getByTestId('next-lead')).toBeVisible();
  await page.getByRole('link', { name: 'Mijozlarim' }).click();
  await expect(page).toHaveURL(/mijozlar/);
  await expect(page.getByText('Keyingi lid', { exact: true })).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/\+998 9\d \d{3} \d{2} \d{2}/);
  await page.screenshot({ path: 'test-results/ui/navbat.png' });
  await page.getByRole('tab', { name: 'Kanban' }).click();
  await expect(page.getByRole('region', { name: 'Buyurtma chiqarildi' })).toBeVisible();
  await page.screenshot({ path: 'test-results/ui/kanban.png' });
  await page.getByRole('tab', { name: 'Ro‘yxat' }).click();
  await expect(page.getByText(/Jami:/)).toBeVisible();
});

test('operator: open lead card, call attempt, callback requires time (AC-32, AC-33)', async ({ page }) => {
  await login(page, USERS.dilnoza);
  await page.goto('/mijozlar?v=navbat');
  await page.getByRole('link', { name: 'Ochish' }).click();
  await expect(page.getByRole('group', { name: 'Etaplar' })).toBeVisible();
  await page.screenshot({ path: 'test-results/ui/lid-kartochkasi.png', fullPage: true });
  const attempts = page.getByTestId('attempts');
  const before = Number((await attempts.textContent())?.match(/(\d+) ta/)?.[1] ?? 0);
  await page.getByRole('link', { name: 'Qo‘ng‘iroq qilish' }).evaluate((a: HTMLAnchorElement) => {
    a.addEventListener('click', (e) => e.preventDefault(), { once: true });
    a.click();
  });
  await expect(attempts).toContainText(`${before + 1} ta`);
  await page.getByRole('button', { name: /Qayta qo‘ng‘iroq/ }).first().click();
  const submit = page.getByRole('button', { name: 'Qayta qo‘ng‘iroqqa o‘tkazish' });
  await expect(submit).toBeDisabled();
  await page.screenshot({ path: 'test-results/ui/etap-qayta.png' });
});

test('manager: room panel shows unassigned, pending orders and operators (AC-20 UI)', async ({ page }) => {
  await login(page, USERS.manager);
  await expect(page).toHaveURL(/xona/);
  await expect(page.getByRole('heading', { name: 'Taqsimlanmagan lidlar' })).toBeVisible();
  await expect(page.getByText('Eski mijoz').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tasdiq kutayotgan buyurtmalar' })).toBeVisible();
  await page.screenshot({ path: 'test-results/ui/rahbar-paneli.png', fullPage: true });
});

test('director: read-only report and all leads', async ({ page }) => {
  await login(page, USERS.director);
  await expect(page).toHaveURL(/hisobot/);
  await expect(page.getByText('M4 · Tasdiqlangan summa')).toBeVisible();
  await page.goto('/lidlar');
  await expect(page.getByTestId('total')).not.toHaveText('0');
  await page.goto('/sozlamalar');
  await expect(page).not.toHaveURL(/sozlamalar/);
});

test('admin: settings and roomless leads', async ({ page }) => {
  await login(page, USERS.admin);
  await page.goto('/sozlamalar?bolim=mahsulotlar');
  await expect(page.getByText('Narxlar 1 dona uchun')).toBeVisible();
  await page.goto('/xonasiz');
  await expect(page.getByRole('button', { name: 'Xonaga yuborish' }).first()).toBeVisible();
});

test('operator cannot open another operator’s lead (AC-03)', async ({ page, request }) => {
  await login(page, USERS.kamola);
  await page.goto('/mijozlar?v=royxat');
  const href = await page.locator('table a[href^="/lid/"]').first().getAttribute('href');
  await login(page, USERS.dilnoza);
  const res = await page.goto(href!);
  expect(res?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Topilmadi' })).toBeVisible();
  void request;
});

test('webhook: wrong token 401, Tilda test 200, real lead created (AC-10, AC-12, AC-18)', async ({ request }) => {
  const url = '/api/inbound/demo-room2-tilda-key-000000001';
  expect((await request.post(url, { form: { Name: 'X', Phone: '901234567', token: 'bad' } })).status()).toBe(401);
  expect((await request.post(url, { form: { test: 'test', token: 'demo-token' } })).status()).toBe(200);
  const ok = await request.post(url, { form: { Name: 'Sinov Mijoz', Phone: '+998 97 765 43 21', tranid: `e2e-${Date.now()}`, token: 'demo-token' } });
  expect(ok.status()).toBe(200);
  expect((await ok.json()).status).toBe('created');
});

test('login is locked after 10 wrong passwords for a phone', async ({ page }) => {
  await page.goto('/kirish');
  for (let i = 0; i < 10; i++) {
    await page.getByLabel('Telefon').fill('905555555');
    await page.getByLabel('Parol').fill(`wrong-${i}`);
    await page.getByRole('button', { name: 'Kirish' }).click();
    await expect(page.getByRole('button', { name: 'Kirish' })).toBeEnabled();
    await expect(page.getByRole('alert').filter({ hasText: /noto‘g‘ri/ })).toBeVisible();
  }
  await page.getByLabel('Telefon').fill('905555555');
  await page.getByLabel('Parol').fill('demo12345');
  await page.getByRole('button', { name: 'Kirish' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Juda ko‘p noto‘g‘ri urinish' })).toBeVisible();
});

test('lead card ‹ › follow the operator queue order (AC-42)', async ({ page }) => {
  await login(page, USERS.kamola);
  await page.goto('/mijozlar');
  await page.getByRole('tab', { name: 'Ro‘yxat' }).click();
  await page.getByRole('tab', { name: 'Navbat' }).click();
  await page.getByRole('link', { name: 'Ochish' }).click();
  await expect(page).toHaveURL(/\/lid\//);
  const first = page.url();
  await expect(page.getByText(/^1 \/ \d+$/)).toBeVisible();
  await page.getByRole('link', { name: 'Keyingi lid' }).click();
  await expect(page).not.toHaveURL(first);
  await expect(page.getByText(/^2 \/ \d+$/)).toBeVisible();
  await page.getByRole('link', { name: 'Oldingi lid' }).click();
  await expect(page).toHaveURL(first);
  await expect(page.getByText(/^1 \/ \d+$/)).toBeVisible();
});

test('kanban: dropping on "Qayta qo‘ng‘iroq" opens the time dialog; cancel keeps the stage (AC-44)', async ({ page }) => {
  await login(page, USERS.kamola);
  await page.goto('/mijozlar');
  await page.getByRole('tab', { name: 'Kanban' }).click();
  const from = page.getByRole('region', { name: 'Yangi' }).getByRole('link').first();
  const href = await from.getAttribute('href');
  await from.dragTo(page.getByRole('region', { name: 'Qayta qo‘ng‘iroq' }));
  await expect(page).toHaveURL(new RegExp(`${href!.split('?')[0]}\\?etap=callback`));
  await expect(page.getByRole('button', { name: 'Qayta qo‘ng‘iroqqa o‘tkazish' })).toBeVisible();
  await page.getByRole('button', { name: 'Bekor qilish' }).click();
  await expect(page.getByRole('button', { name: 'Qayta qo‘ng‘iroqqa o‘tkazish' })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Etaplar' }).locator('[aria-current="step"]')).toContainText('Yangi');
  await page.goto('/mijozlar');
  await page.getByRole('tab', { name: 'Kanban' }).click();
  await expect(page.getByRole('region', { name: 'Yangi' }).locator(`a[href^="${href!.split('?')[0]}?"]`)).toBeVisible();
});

test('clicking a notification opens its lead and marks it read (AC-52)', async ({ page }) => {
  await login(page, USERS.dilnoza);
  const bell = page.getByRole('button', { name: /^Bildirishnomalar, o‘qilmagan: \d+$/ });
  await expect(bell).not.toHaveAccessibleName('Bildirishnomalar, o‘qilmagan: 0');
  const before = Number((await bell.getAttribute('aria-label'))!.match(/(\d+)$/)![1]);
  await bell.click();
  // Same-kind notifications are grouped (AC-116): open the groups first.
  for (const g of await page.getByRole('button', { name: /^\d+ ta: / }).all()) await g.click();
  // "N ta yangi lid sizga biriktirildi" opens the queue, not one lead: pick a lead notification.
  const item = page
    .locator('li button')
    .filter({ has: page.getByLabel('O‘qilmagan') })
    .filter({ hasNotText: 'ta yangi lid sizga biriktirildi' })
    .first();
  await item.click();
  await expect(page).toHaveURL(/\/lid\//);
  await expect(page.getByRole('button', { name: `Bildirishnomalar, o‘qilmagan: ${before - 1}` })).toBeVisible();
});

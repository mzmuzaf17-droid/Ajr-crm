import { test as base, expect, type Page } from '@playwright/test';

export { expect };
export const PASSWORD = 'demo12345';

/**
 * Waits until streamed content is revealed. With loading.tsx, React briefly keeps the page in a hidden
 * `<div hidden id="S:…">` next to the skeleton after `load`; text queries would see both copies.
 */
export async function settle(page: Page) {
  await page.waitForFunction(
    () => !document.querySelector('[aria-label="Yuklanmoqda"]') && !document.querySelector('div[hidden][id^="S:"]'),
  );
}

/** Same as Playwright's test, but full page loads (goto / reload) wait for the streamed page. */
export const test = base.extend({
  page: async ({ page }, provide) => {
    const goto = page.goto.bind(page);
    const reload = page.reload.bind(page);
    page.goto = async (...args) => {
      const r = await goto(...args);
      await settle(page);
      return r;
    };
    page.reload = async (...args) => {
      const r = await reload(...args);
      await settle(page);
      return r;
    };
    await provide(page);
  },
});

export async function login(
  page: Page,
  user: 'operator' | 'operator2' | 'rop' | 'admin' | 'logistika' | 'kuryer' | 'buxgalter' = 'operator',
) {
  await page.context().clearCookies();
  await page.goto('/kirish');
  await page.getByLabel('Login').fill(user);
  await page.getByLabel('Parol').fill(PASSWORD);
  await page.getByRole('button', { name: 'Kirish' }).click();
  await expect(page).toHaveURL(['operator', 'operator2', 'rop', 'admin'].includes(user) ? /\/$/ : /\/buyurtmalar$/);
  await settle(page);
}

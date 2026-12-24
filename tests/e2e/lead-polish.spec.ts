import {
  clientPane,
  composer,
  expect,
  login,
  newLeadCard,
  noteBox,
  stageForm,
  stageNow,
  step,
  talk,
  test,
  writeNote,
} from './helpers';

/** docs/loyiha.md, "UX tuzatish 3 (2026-12-19)": U24 lead card and board. */

test('U24 card: a short talk sits by the note box, the saved notice floats and goes away', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Silliq karta', '97 555 24 01');

  // A short talk is anchored at the bottom, right above the task line and the note box.
  const box = (await talk(page).boundingBox())!;
  const last = (await talk(page).locator('section').last().boundingBox())!;
  expect(box.y + box.height - (last.y + last.height)).toBeLessThan(48);

  // "Saqlandi" floats over the page: nothing on the left moves, and it goes away by itself.
  const top = async () =>
    (await clientPane(page)
      .getByRole('heading', { name: /^Asosiy/ })
      .boundingBox())!.y;
  const before = await top();
  await step(page, 'Ko‘tarmadi').click();
  const saved = page.getByRole('status').filter({ hasText: 'Saqlandi' });
  await expect(saved).toContainText('Ko‘tarmadi');
  expect(await top()).toBe(before);
  await expect(saved).toHaveCount(0, { timeout: 8000 });
});

test('U24 card: the note box grows with the text and shrinks after saving', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Izoh qulay', '97 555 24 02');
  const note = noteBox(page);
  const height = async () => (await composer(page).boundingBox())!.height;
  const empty = await height();
  expect(empty).toBeLessThanOrEqual(56);
  // Shift+Enter is a new line, Enter saves.
  await note.fill('1-qator');
  for (let n = 2; n <= 5; n++) {
    await note.press('Shift+Enter');
    await note.pressSequentially(`${n}-qator`);
  }
  await expect(note).toHaveValue('1-qator\n2-qator\n3-qator\n4-qator\n5-qator');
  await expect.poll(height).toBeGreaterThan(empty + 40);
  expect(await height()).toBeLessThanOrEqual(190);
  await note.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Izoh saqlandi' })).toBeVisible();
  await expect.poll(height).toBeLessThanOrEqual(56);
  await writeNote(page, 'Yana bitta');
  await expect(talk(page).locator('[data-note-bubble="own"]')).toHaveCount(2);
});

test('U24 board: one search, the saved notice floats without moving the board', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Silliq doska', '97 555 24 03');
  await page.goto('/lidlar');

  // The board has its own search box; the second (global) search icon is not repeated here. Ctrl+K still works.
  await expect(page.getByRole('button', { name: 'Qidirish (Ctrl K)' })).toHaveCount(0);
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog', { name: 'Lid qidirish' })).toBeVisible();
  await page.keyboard.press('Escape');

  const board = page.locator('[data-kanban-board]');
  const y = (await board.boundingBox())!.y;
  const card = page.locator('[data-lead]').filter({ hasText: 'E2E Silliq doska' });
  await card.hover();
  await card.getByRole('button', { name: 'E2E Silliq doska: Ko‘tarmadi' }).click();
  const saved = page.getByRole('status').filter({ hasText: 'Saqlandi' });
  await expect(saved).toContainText('Ko‘tarmadi');
  expect((await board.boundingBox())!.y).toBe(y);
  await expect(saved).toHaveCount(0, { timeout: 8000 });
});

test('U24 card: key 2 right after a result opens a working row, even when the page refresh is slow', async ({
  page,
}) => {
  await login(page);
  await newLeadCard(page, 'E2E Sekin yangilanish', '97 004 61 88');
  // On a slow machine the refresh after a save can hang; the card must not wait for it.
  await page.route('**/lid/**', async (route) => {
    const r = route.request();
    if (r.method() === 'GET' && r.headers()['rsc']) await new Promise((ok) => setTimeout(ok, 15_000));
    await route.fallback().catch(() => {});
  });
  await step(page, 'Ko‘tarmadi').click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Ko‘tarmadi');
  await expect(stageNow(page)).toContainText('Ko‘tarmadi');

  await page.keyboard.press('2');
  const tomorrow = stageForm(page).getByRole('button', { name: 'Ertaga 10:00' });
  await expect(tomorrow).toBeEnabled({ timeout: 3000 });
  await tomorrow.click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Qayta aloqa');
  await expect(stageNow(page)).toContainText('Qayta aloqa');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

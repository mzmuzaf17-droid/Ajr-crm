import { expect, login, test } from './helpers';

/** U33 (docs/loyiha.md): lanes of one width. A whole lane stands at the left edge; the one at the right may be cut,
    so it is seen that the board goes on. */

test('desktop Kanban: equal lanes, a whole one at the left edge, the final lane whole after scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 648 });
  await login(page);
  const board = page.getByRole('region', { name: 'Kanban ustunlari' });
  const layout = () =>
    board.evaluate((el) => {
      const viewport = el.getBoundingClientRect();
      const lanes = Array.from(el.querySelectorAll<HTMLElement>(':scope > [data-stage]'));
      const visible = lanes.filter((lane) => {
        const r = lane.getBoundingClientRect();
        return r.right > viewport.left + 2 && r.left < viewport.right - 2;
      });
      const clipped = visible.filter((lane) => {
        const r = lane.getBoundingClientRect();
        return r.left < viewport.left - 2 || r.right > viewport.right + 2;
      });
      return {
        first: visible[0]?.dataset.stage,
        last: visible.at(-1)?.dataset.stage,
        final: lanes.at(-1)?.dataset.stage,
        visible: visible.length,
        widths: [...new Set(lanes.map((lane) => Math.round(lane.getBoundingClientRect().width)))],
        cut: clipped.length,
        /** the lane at the left edge starts right there */
        aligned: Math.abs(visible[0]!.getBoundingClientRect().left - viewport.left) <= 2,
        atEnd: el.scrollLeft >= el.scrollWidth - el.clientWidth - 2,
        x: el.scrollLeft,
      };
    });

  for (const route of ['/lidlar', '/baza']) {
    for (const width of [1024, 1280, 1366, 1440, 1920]) {
      await page.setViewportSize({ width, height: 648 });
      await page.goto(route);
      await expect(board).toBeVisible();
      await expect.poll(layout).toMatchObject({ x: 0, aligned: true, widths: [236] });
      expect((await layout()).cut).toBeLessThanOrEqual(1);
      expect((await layout()).visible).toBeGreaterThanOrEqual({ 1024: 3, 1280: 5, 1366: 5, 1440: 5, 1920: 7 }[width]!);

      await board.focus();
      const first = (await layout()).first;
      await page.keyboard.press('ArrowRight');
      await expect.poll(async () => (await layout()).first).not.toBe(first);
      await expect.poll(async () => (await layout()).aligned).toBe(true);

      await board.evaluate((el) => {
        el.scrollLeft = el.scrollWidth;
      });
      await expect.poll(layout).toMatchObject({ atEnd: true });
      const end = await layout();
      expect(end.last).toBe(end.final);
      await expect(board.locator(`[data-stage="${end.final}"]`)).toBeInViewport({ ratio: 0.99 });
    }
  }
});

test('releasing a right-button Kanban pan leaves a whole lane at the left edge', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 648 });
  await login(page);
  await page.goto('/lidlar');
  const board = page.getByRole('region', { name: 'Kanban ustunlari' });
  const r = (await board.boundingBox())!;
  await page.mouse.move(r.x + 470, r.y + 18);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(r.x + 125, r.y + 18, { steps: 12 });
  await expect(board).toHaveAttribute('data-panning', '');
  await page.mouse.up({ button: 'right' });
  await expect(board).not.toHaveAttribute('data-panning', '');
  await expect
    .poll(() =>
      board.evaluate((el) => {
        const left = el.getBoundingClientRect().left;
        return Math.min(...Array.from(el.children, (lane) => Math.abs(lane.getBoundingClientRect().left - left)));
      }),
    )
    .toBeLessThanOrEqual(2);
  expect(await board.evaluate((el) => el.scrollLeft)).toBeGreaterThan(150);
});

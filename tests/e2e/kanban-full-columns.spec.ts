import { expect, login, test } from './helpers';

test('desktop Kanban shows whole lanes, including Buyurtma and the final lane after scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 648 });
  await login(page);
  const board = page.getByRole('region', { name: 'Kanban ustunlari' });
  const layout = () => board.evaluate((el) => {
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
      clipped: clipped.map((lane) => lane.dataset.stage),
      atEnd: el.scrollLeft >= el.scrollWidth - el.clientWidth - 2,
      x: el.scrollLeft,
    };
  });

  for (const route of ['/lidlar', '/baza']) {
    for (const width of [1024, 1280, 1366, 1440, 1920]) {
      await page.setViewportSize({ width, height: 648 });
      await page.goto(route);
      await expect(board).toBeVisible();
      await expect.poll(layout).toMatchObject({ x: 0, clipped: [] });
      expect((await layout()).visible).toBeGreaterThanOrEqual(width === 1024 ? 3 : 4);
      if (width === 1366) expect((await layout()).visible).toBeGreaterThanOrEqual(5);

      await board.focus();
      const first = (await layout()).first;
      await page.keyboard.press('ArrowRight');
      await expect.poll(async () => (await layout()).first).not.toBe(first);
      await expect.poll(async () => (await layout()).clipped).toEqual([]);

      await board.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
      await expect.poll(layout).toMatchObject({ atEnd: true, clipped: [] });
      const end = await layout();
      expect(end.last).toBe(end.final);
      const order = board.getByRole('region', { name: 'Buyurtma', exact: true });
      if (await order.count()) await expect(order).toBeInViewport({ ratio: 0.99 });
    }
  }
});

test('releasing a right-button Kanban pan leaves whole lanes on screen', async ({ page }) => {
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
  await expect.poll(() => board.evaluate((el) => {
    const viewport = el.getBoundingClientRect();
    return Array.from(el.children).filter((lane) => {
      const r = lane.getBoundingClientRect();
      return r.right > viewport.left + 2 && r.left < viewport.right - 2
        && (r.left < viewport.left - 2 || r.right > viewport.right + 2);
    }).length;
  })).toBe(0);
  expect(await board.evaluate((el) => el.scrollLeft)).toBeGreaterThan(150);
});

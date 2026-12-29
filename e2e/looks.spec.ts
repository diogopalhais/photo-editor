import { expect, type Page, test } from '@playwright/test';
import { makePhoto, openPhoto } from './helpers.ts';

const start = async (page: Page) => {
  await page.goto('/');
  await openPhoto(page, await makePhoto(page, 600, 400));
  await expect(page.locator('#editor')).toBeVisible();
};
const style = (page: Page, name: string) => page.locator('#styles').getByRole('button', { name, exact: true }).click();
const film = (page: Page, name: string) => page.locator('#films').getByRole('button', { name, exact: true });
const variant = (page: Page, name: string) => page.locator('#variants').getByRole('button', { name, exact: true });
const pressed = ['aria-pressed', 'true'] as const;

test('every popular film loads and changes the photo in its own way', async ({ page }) => {
  await start(page);
  const films = page.locator('#films [data-film]');
  await expect(films).toHaveCount(28); // 27 films and None
  const seen = new Set<string>();
  for (const tile of await films.all()) {
    await tile.click();
    await expect(tile).toHaveAttribute(...pressed);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    seen.add((await page.locator('#canvas').screenshot()).toString('base64'));
  }
  expect(seen.size).toBe(28);
});

test('every look of the collection can be loaded', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { FILMS, loadLook } = await import('/src/looks/looks.ts' as string);
    let count = 0;
    for (const { looks } of FILMS)
      for (const look of looks) {
        const cube = await loadLook(look);
        if (cube.data.length === cube.size ** 3 * 3 && cube.data.every((v: number) => v >= 0 && v <= 1)) count++;
      }
    return count;
  });
  expect(result).toBe(301); // 289 from Film-Luts, 7 from spektrafilm and 5 of our own
});

test('variants keep the slider values, and another film resets them', async ({ page }) => {
  await start(page);
  await film(page, 'Portra 400').click();
  await expect(variant(page, 'Normal')).toHaveAttribute(...pressed);
  await page.locator('#grain').fill('77');
  await variant(page, 'plus plus').click();
  await expect(variant(page, 'plus plus')).toHaveAttribute(...pressed);
  await expect(film(page, 'Portra 400')).toHaveAttribute(...pressed);
  await expect(page.locator('#grain')).toHaveValue('77');
  await film(page, 'Tri-X 400').click();
  await expect(page.locator('#grain')).toHaveValue('55');
  await film(page, 'Gold 200').click();
  await expect(page.locator('#variants button')).toHaveCount(0);
});

test('a film with a new look keeps the earlier one as a variant', async ({ page }) => {
  await start(page);
  await film(page, '400H').click();
  await expect(variant(page, 'Normal')).toHaveAttribute(...pressed);
  await expect(page.locator('#variants button')).toHaveText(['Normal', 'Earlier −', 'Earlier', 'Earlier +', 'Earlier + +']);
  await variant(page, 'Earlier').click();
  await expect(variant(page, 'Earlier')).toHaveAttribute(...pressed);
});

test('favourites keep the exact variant after a reload, and can be removed', async ({ page }) => {
  await start(page);
  await style(page, 'Favourites');
  await expect(page.locator('#films')).toContainText('No favourites yet');
  await style(page, 'Negative');
  await film(page, 'Superia 400').click();
  await variant(page, 'plus').click();
  await expect(variant(page, 'plus')).toHaveAttribute(...pressed);
  const favourite = page.getByRole('button', { name: 'Favourite', exact: true });
  await favourite.click();
  await expect(favourite).toHaveAttribute(...pressed);

  await page.reload();
  await openPhoto(page, await makePhoto(page, 300, 200));
  await style(page, 'Favourites');
  await film(page, 'Superia 400 +').click();
  await expect(variant(page, 'plus')).toHaveAttribute(...pressed);
  await favourite.click();
  await expect(page.locator('#films')).toContainText('No favourites yet');
});

test('a black and white film gives a photo and grain without colour', async ({ page }) => {
  await page.goto('/');
  const spread = await page.evaluate(async () => {
    const { Renderer, FULL_VIEW } = await import('/src/render/renderer.ts' as string);
    const { FILMS, loadLook, mainLook } = await import('/src/looks/looks.ts' as string);
    const cube = await loadLook(mainLook(FILMS.find((f: { mono: boolean }) => f.mono)));
    const c = new OffscreenCanvas(64, 64).getContext('2d')!;
    c.fillStyle = '#c84';
    c.fillRect(0, 0, 64, 64);
    const renderer = new Renderer(document.createElement('canvas'));
    renderer.setPhoto(await createImageBitmap(c.canvas));
    const edit = { cube, strength: 1, grain: 1, mono: true, halation: 0, view: FULL_VIEW, viewWidth: 64 };
    const d = renderer.read(edit, 64, 64).data as Uint8ClampedArray;
    let worst = 0;
    for (let i = 0; i < d.length; i += 4) worst = Math.max(worst, Math.max(d[i]!, d[i + 1]!, d[i + 2]!) - Math.min(d[i]!, d[i + 1]!, d[i + 2]!));
    return worst;
  });
  expect(spread).toBeLessThanOrEqual(4);
});

test('a film that cannot load gives a message, and works on the next try', async ({ page }) => {
  let blocked = true;
  await page.route(/\/negative[^/]*\.bin$/, (route) => (blocked ? route.abort() : route.continue()));
  await start(page);
  await film(page, 'Portra 160').click();
  await expect(page.locator('#message')).toContainText('Kodak Portra 160 could not be loaded');
  await expect(film(page, 'Negative 01')).toHaveAttribute(...pressed);
  blocked = false;
  await film(page, 'Portra 160').click();
  await expect(film(page, 'Portra 160')).toHaveAttribute(...pressed);
});

test('no film name is cut in any style', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  for (const name of ['Popular', 'Negative', 'Slide', 'Black & white', 'Instant', 'Fuji digital', 'Cinema print']) {
    await style(page, name);
    const cut = await page.locator('#films button').evaluateAll((all) =>
      all.filter((e) => e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight).map((e) => e.textContent),
    );
    expect(cut, name).toEqual([]);
  }
});

test('on a narrow screen, the mouse wheel scrolls the films sideways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  await page.locator('#films').hover();
  await page.mouse.wheel(0, 300);
  await expect.poll(() => page.locator('#films').evaluate((e) => e.scrollLeft)).toBeGreaterThan(200);
});

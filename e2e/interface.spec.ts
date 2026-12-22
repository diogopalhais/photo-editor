import { expect, test } from '@playwright/test';
import { makePhoto, openPhoto } from './helpers.ts';

const background = (element: Element) => getComputedStyle(element).backgroundColor;

test('hover keeps the selected tool and the main button readable', async ({ page }) => {
  await page.goto('/');
  await openPhoto(page, await makePhoto(page, 300, 200));
  const tab = page.getByRole('navigation').getByRole('button', { name: 'Export' });
  await tab.click();
  await tab.hover();
  await expect.poll(() => tab.evaluate(background)).toBe('rgb(61, 61, 57)');
  const save = page.getByRole('button', { name: 'Save photo' });
  await save.hover();
  await expect.poll(() => save.evaluate(background)).toBe('rgb(255, 255, 255)');
});

for (const [width, height] of [[320, 640], [390, 844], [1280, 800]] as const)
  test(`fits a ${width} px screen in every tool`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await openPhoto(page, await makePhoto(page, 900, 1600), `${'a-very-long-file-name-'.repeat(4)}.png`);
    for (const name of ['Crop', 'Adjust', 'Look', 'Export']) {
      await page.getByRole('navigation').getByRole('button', { name }).click();
      const fits = await page.evaluate(() => {
        const inside = [...document.querySelectorAll('header, #frame, #controls, nav')].every((e) => {
          const r = e.getBoundingClientRect();
          return r.left >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5;
        });
        // Nothing may push a panel sideways, or cover a value.
        const panel = document.querySelector('.panel:not([hidden])')!;
        const straight = panel.scrollWidth <= panel.clientWidth && panel.scrollLeft === 0;
        const clear = [...panel.querySelectorAll('.value')].every((e) => e.scrollWidth <= Math.max(e.clientWidth, 0) || !e.clientWidth);
        return inside && straight && clear && document.querySelector('#stage')!.clientHeight > 100;
      });
      expect(fits, name).toBe(true);
    }
  });

test('the preview comes back after the graphics context is lost', async ({ page }) => {
  await page.goto('/');
  await openPhoto(page, await makePhoto(page, 300, 200));
  await expect(page.locator('#editor')).toBeVisible();
  await page.evaluate(() => {
    const gl = document.querySelector<HTMLCanvasElement>('#canvas')!.getContext('webgl2')!;
    const extension = gl.getExtension('WEBGL_lose_context')!;
    extension.loseContext();
    setTimeout(() => extension.restoreContext(), 300);
  });
  await expect(page.locator('#message')).toContainText('preview stopped');
  await expect(page.locator('#message')).toBeHidden();
  await page.getByRole('navigation').getByRole('button', { name: 'Export' }).click();
  await expect(page.locator('#size')).toHaveText(/KB/);
});

for (const [width, height] of [[390, 844], [844, 390], [1280, 800]] as const)
  test(`the photo stays in place in every tool at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await openPhoto(page, await makePhoto(page, 900, 600));
    const places = new Set<string>();
    for (const name of ['Look', 'Crop', 'Adjust', 'Export']) {
      await page.getByRole('navigation').getByRole('button', { name }).click();
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      places.add(JSON.stringify(await page.locator('#canvas').boundingBox()));
    }
    expect(places.size).toBe(1);
  });

for (const [width, height] of [[320, 640], [390, 844], [1104, 621], [1280, 800]] as const)
  test(`every film name fits in its tile at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await openPhoto(page, await makePhoto(page, 300, 200));
    await expect(page.locator('#films [data-film]')).toHaveCount(26);
    for (const tab of await page.locator('#styles button').all()) {
      await tab.click();
      const outside = await page.locator('#films button').evaluateAll((tiles) =>
        tiles.filter((tile) => tile.querySelector('span')!.getBoundingClientRect().bottom > tile.getBoundingClientRect().bottom).map((tile) => tile.textContent),
      );
      expect(outside, (await tab.textContent())!).toEqual([]);
    }
  });

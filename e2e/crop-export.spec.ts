import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { makePhoto, openPhoto, withOrientation } from './helpers.ts';

const tool = (page: Page, name: string) => page.getByRole('navigation').getByRole('button', { name }).click();
const setRange = (page: Page, id: string, value: string) => page.locator(id).fill(value);

async function save(page: Page): Promise<{ name: string; bytes: Buffer }> {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save photo' }).click()]);
  return { name: download.suggestedFilename(), bytes: readFileSync(await download.path()) };
}

/** Decodes a saved file in the browser and returns its size and some pixels. */
const decode = (page: Page, bytes: Buffer, points: [number, number][]) =>
  page.evaluate(
    async ([base64, at]) => {
      const blob = await (await fetch(`data:application/octet-stream;base64,${base64}`)).blob();
      const bitmap = await createImageBitmap(blob);
      const c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
      c.drawImage(bitmap, 0, 0);
      return {
        size: [bitmap.width, bitmap.height],
        pixels: at.map(([x, y]) => [...c.getImageData(x * (bitmap.width - 1), y * (bitmap.height - 1), 1, 1).data.slice(0, 3)]),
      };
    },
    [bytes.toString('base64'), points] as const,
  );

test('crops to a shape, turns the photo and saves the result', async ({ page }) => {
  await page.goto('/');
  await openPhoto(page, await makePhoto(page, 900, 600));
  await page.getByRole('button', { name: 'None' }).click();
  await tool(page, 'Crop');
  await page.getByRole('button', { name: 'Rotate 90°' }).click();
  await tool(page, 'Export');
  await expect(page.locator('#dimensions')).toHaveText('600 × 900');
  // The red block of the test photo starts at the top left. A clockwise turn moves it to the top right.
  const turned = await decode(page, (await save(page)).bytes, [[0.95, 0.05], [0.05, 0.05]]);
  expect(turned.size).toEqual([600, 900]);
  expect(turned.pixels[0]![0]).toBeGreaterThan(230);
  expect(turned.pixels[0]![2]).toBeLessThan(30);
  expect(turned.pixels[1]![2]).toBeGreaterThan(40);

  await tool(page, 'Crop');
  await page.getByRole('button', { name: '1:1' }).click();
  await tool(page, 'Export');
  await expect(page.locator('#dimensions')).toHaveText('600 × 600');
  await tool(page, 'Crop');
  await page.getByRole('button', { name: 'Reset' }).click();
  await tool(page, 'Export');
  await expect(page.locator('#dimensions')).toHaveText('900 × 600');
});

test('crops by drag and by keyboard', async ({ page }) => {
  await page.goto('/');
  await openPhoto(page, await makePhoto(page, 1000, 500));
  await tool(page, 'Crop');
  // The photo is laid out again in the next frame after the tool changes.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const frame = (await page.locator('#frame').boundingBox())!;
  await page.mouse.move(frame.x + frame.width - 2, frame.y + frame.height - 2);
  await page.mouse.down();
  await page.mouse.move(frame.x + frame.width / 2 - 2, frame.y + frame.height / 2 - 2, { steps: 4 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Right edge' }).focus();
  await page.keyboard.press('Shift+ArrowRight');
  await tool(page, 'Export');
  const [w, h] = (await page.locator('#dimensions').textContent())!.split(' × ').map(Number);
  expect(Math.abs(w! - 550)).toBeLessThanOrEqual(3);
  expect(Math.abs(h! - 250)).toBeLessThanOrEqual(3);
});

test('shows the real file size, and quality, side and type change the file', async ({ page }) => {
  await page.goto('/');
  await openPhoto(page, await makePhoto(page, 1600, 1200), 'a.b.png');
  await tool(page, 'Export');
  const size = page.locator('#size');
  await expect(size).toHaveText(/KB|MB/);
  const high = await save(page);
  expect(high.name).toBe('a.b-edited.jpg');
  const shown = (await size.textContent())!;
  expect(shown.replace(/\D/g, '')).toBe(high.bytes.length < 1e6 ? String(Math.round(high.bytes.length / 1000)) : (high.bytes.length / 1e6).toFixed(1).replace('.', ''));

  await setRange(page, '#quality', '40');
  await expect(size).toHaveText(/KB|MB/);
  const low = await save(page);
  expect(low.bytes.length).toBeLessThan(high.bytes.length);

  await setRange(page, '#side', '800');
  await page.getByRole('button', { name: 'WebP' }).click();
  const webp = await save(page);
  expect(webp.name).toBe('a.b-edited.webp');
  expect(webp.bytes.subarray(8, 12).toString()).toBe('WEBP');
  expect((await decode(page, webp.bytes, [])).size).toEqual([800, 600]);
});

test('the saved file has no metadata', async ({ page }) => {
  await page.goto('/');
  await openPhoto(page, withOrientation(await makePhoto(page, 400, 200, 'image/jpeg'), 6), 'p.jpg', 'image/jpeg');
  await tool(page, 'Export');
  const { bytes } = await save(page);
  expect(bytes.includes('Exif')).toBe(false);
  expect((await decode(page, bytes, [])).size).toEqual([200, 400]);
});

test('saves a 48-megapixel photo at full size', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await openPhoto(page, await makePhoto(page, 8064, 6048, 'image/jpeg'), 'large.jpg', 'image/jpeg');
  await tool(page, 'Export');
  await expect(page.locator('#dimensions')).toHaveText('8064 × 6048', { timeout: 20_000 });
  const start = Date.now();
  await expect(page.locator('#size')).toHaveText(/MB|KB|No file/, { timeout: 60_000 });
  console.log(`48 MP: ${await page.locator('#size').textContent()} after ${Date.now() - start} ms`);
  await expect(page.locator('#size')).toHaveText(/MB|KB/);
});

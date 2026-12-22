import { expect, test } from '@playwright/test';

// These tests call the renderer directly, so no image compression hides a difference.
const RENDERER = '/src/render/renderer.ts';

test('an identity LUT leaves pixels unchanged within rounding', async ({ page }) => {
  await page.goto('/');
  const worst = await page.evaluate(async (path) => {
    const { Renderer, FULL_VIEW } = await import(path);
    const size = 17;
    const data = new Float32Array(size ** 3 * 3);
    for (let i = 0; i < size ** 3; i++)
      data.set([i % size, Math.floor(i / size) % size, Math.floor(i / size / size)].map((v) => v / (size - 1)), i * 3);
    const source = new ImageData(256, 64);
    for (let i = 0; i < source.data.length; i += 4) {
      const [x, y] = [(i / 4) % 256, Math.floor(i / 4 / 256)];
      source.data.set([x, y * 4, 255 - x, 255], i);
    }
    const renderer = new Renderer(document.createElement('canvas'));
    renderer.setPhoto(await createImageBitmap(source));
    const cube = { title: '', size, data, domainMin: [0, 0, 0], domainMax: [1, 1, 1] };
    const edit = { cube, strength: 1, grain: 0, halation: 0, view: FULL_VIEW, viewWidth: 256 };
    const out = renderer.read(edit, 256, 64).data as Uint8ClampedArray;
    return out.reduce((max, v, i) => Math.max(max, Math.abs(v - source.data[i]!)), 0);
  }, RENDERER);
  expect(worst).toBeLessThanOrEqual(1);
});

test('the preview matches the export', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async (path) => {
    const { Renderer, FULL_VIEW } = await import(path);
    const { FILMS, loadLook, mainLook } = await import('/src/looks/looks.ts' as string);
    const look = mainLook(FILMS[0]);
    await loadLook(look);
    const [W, H, w, h] = [2400, 1600, 600, 400];
    const photo = new OffscreenCanvas(W, H);
    const c = photo.getContext('2d')!;
    const g = c.createLinearGradient(0, 0, W, H);
    for (const [i, colour] of ['#5786ce', '#fff', '#616547', '#101010'].entries()) g.addColorStop(i / 3, colour);
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    const canvas = document.createElement('canvas');
    const renderer = new Renderer(canvas);
    renderer.setPhoto(await createImageBitmap(photo));
    const edit = { cube: look.cube, strength: 1, grain: 0.45, halation: 0.4, view: FULL_VIEW, viewWidth: W };
    const full = renderer.read(edit, W, H).data as Uint8ClampedArray;
    renderer.draw(edit, w, h);
    const flat = new OffscreenCanvas(w, h).getContext('2d')!;
    flat.drawImage(canvas, 0, 0);
    const preview = flat.getImageData(0, 0, w, h).data;

    // Compare average colours of 100 x 100 tiles of the export with 25 x 25 tiles of the preview.
    const mean = (d: Uint8ClampedArray, width: number, x: number, y: number, n: number, ch: number) => {
      let sum = 0;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) sum += d[((y + j) * width + x + i) * 4 + ch]!;
      return sum / n / n;
    };
    let worst = 0;
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 24; x++)
        for (let ch = 0; ch < 3; ch++)
          worst = Math.max(worst, Math.abs(mean(full, W, x * 100, y * 100, 100, ch) - mean(preview, w, x * 25, y * 25, 25, ch)));

    // Grain strength: spread around the mean, after the export is reduced to the preview's size.
    const spread = (pick: (x: number, y: number) => number) => {
      const v: number[] = [];
      for (let y = 0; y < 25; y++) for (let x = 0; x < 25; x++) v.push(pick(x + 100, y + 200));
      const m = v.reduce((a, b) => a + b) / v.length;
      return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
    };
    return {
      worst,
      grainPreview: spread((x, y) => preview[(y * w + x) * 4 + 1]!),
      grainExport: spread((x, y) => mean(full, W, x * 4, y * 4, 4, 1)),
    };
  }, RENDERER);
  expect(result.worst).toBeLessThan(2);
  expect(result.grainPreview / result.grainExport).toBeGreaterThan(0.6);
  expect(result.grainPreview / result.grainExport).toBeLessThan(1.7);
});

import { expect, type Page, test } from '@playwright/test';
import { makePhoto, openPhoto } from './helpers.ts';

/** Renders a grey ramp (x = 0 to 255), and returns the red, green and blue values of one row. */
const ramp = (page: Page, adjust: Record<string, number>) =>
  page.evaluate(async (change) => {
    const { Renderer, FULL_VIEW } = await import('/src/render/renderer.ts' as string);
    const { NEUTRAL } = await import('/src/render/adjust.ts' as string);
    const source = new ImageData(256, 1);
    for (let x = 0; x < 256; x++) source.data.set([x, x, x, 255], x * 4);
    const renderer = new Renderer(document.createElement('canvas'));
    renderer.setPhoto(await createImageBitmap(source));
    const edit = { cube: null, strength: 1, grain: 0, mono: false, halation: 0, view: FULL_VIEW, viewWidth: 256, adjust: { ...NEUTRAL, ...change } };
    const d = renderer.read(edit, 256, 1).data as Uint8ClampedArray;
    return Array.from({ length: 256 }, (_, x) => [d[x * 4]!, d[x * 4 + 1]!, d[x * 4 + 2]!]);
  }, adjust);

test('each tone control moves its own range, and tones never change order', async ({ page }) => {
  await page.goto('/');
  const base = await ramp(page, {});
  expect(base.every(([r], x) => Math.abs(r! - x) <= 1)).toBe(true);
  const [dark, middle, bright] = [50, 128, 205];
  const shift = async (adjust: Record<string, number>) => {
    const row = await ramp(page, adjust);
    for (let x = 1; x < 256; x++) expect(row[x]![1]!, JSON.stringify(adjust)).toBeGreaterThanOrEqual(row[x - 1]![1]! - 1);
    return [dark, middle, bright].map((x) => row[x]![1]! - x) as [number, number, number];
  };
  for (const id of ['brightness', 'contrast', 'highlights', 'midtones', 'shadows', 'fade', 'shadowTone', 'lightTone']) for (const v of [-100, 100]) await shift({ [id]: v });

  expect((await shift({ brightness: 50 })).every((d) => d > 10)).toBe(true);
  const shadows = await shift({ shadows: 100 });
  expect(shadows[0]).toBeGreaterThan(3 * shadows[2]);
  const highlights = await shift({ highlights: -100 });
  expect(-highlights[2]).toBeGreaterThan(20);
  expect(Math.abs(highlights[0])).toBeLessThanOrEqual(1);
  const midtones = await shift({ midtones: 50 });
  expect(midtones[1]).toBeGreaterThan(midtones[2]);
  const contrast = await shift({ contrast: 50 });
  expect(contrast[0]).toBeLessThan(-5);
  expect(contrast[2]).toBeGreaterThan(5);
});

test('warmth and tint change colour but keep brightness', async ({ page }) => {
  await page.goto('/');
  const [r, g, b] = (await ramp(page, { warmth: 60 }))[128]!;
  expect(r! - b!).toBeGreaterThan(20);
  expect(Math.abs(g! - 128)).toBeLessThan(12);
  const tint = (await ramp(page, { tint: 60 }))[128]!;
  expect(tint[0]! - tint[1]!).toBeGreaterThan(8);
});

test('fade lifts black, and toning colours only its own range', async ({ page }) => {
  await page.goto('/');
  const faded = await ramp(page, { fade: 100 });
  expect(faded[0]![1]).toBeGreaterThan(45);
  expect(faded[255]![1]).toBeLessThan(250);
  const blueness = ([r, , b]: number[]) => b! - r!;
  const cool = await ramp(page, { shadowTone: -100 });
  expect(blueness(cool[50]!)).toBeGreaterThan(30);
  expect(Math.abs(blueness(cool[230]!))).toBeLessThan(5);
  const warm = await ramp(page, { lightTone: 100 });
  expect(blueness(warm[205]!)).toBeLessThan(-25);
  expect(Math.abs(blueness(warm[25]!))).toBeLessThan(5);
  for (const row of [cool, warm]) expect(Math.abs(row[128]![0]! * 0.2126 + row[128]![1]! * 0.7152 + row[128]![2]! * 0.0722 - 128)).toBeLessThan(3);
});

test('halation gets much stronger and wider above 40', async ({ page }) => {
  await page.goto('/');
  const red = await page.evaluate(async () => {
    const { Renderer, FULL_VIEW } = await import('/src/render/renderer.ts' as string);
    const c = new OffscreenCanvas(512, 512).getContext('2d')!;
    c.fillStyle = '#222';
    c.fillRect(0, 0, 512, 512);
    c.fillStyle = '#fff';
    c.fillRect(226, 226, 60, 60);
    const renderer = new Renderer(document.createElement('canvas'));
    renderer.setPhoto(await createImageBitmap(c.canvas));
    return [0, 0.4, 1].map((halation) => {
      const d = renderer.read({ cube: null, strength: 1, grain: 0, mono: false, halation, view: FULL_VIEW, viewWidth: 512 }, 512, 512).data;
      return [290, 310].map((x) => d[(256 * 512 + x) * 4]!); // 4 and 24 pixels from the light
    });
  });
  const [off, normal, full] = red as [number[], number[], number[]];
  expect(normal[0]! - off[0]!).toBeGreaterThan(20);
  expect(full[0]! - off[0]!).toBeGreaterThan(1.8 * (normal[0]! - off[0]!));
  expect(normal[1]! - off[1]!).toBeLessThan(6);
  expect(full[1]! - off[1]!).toBeGreaterThan(20);
});

test('red lights glow, the glow stays red with 800T, and it has no colour with a black and white film', async ({ page }) => {
  await page.goto('/');
  const [red, tungsten, mono] = await page.evaluate(async () => {
    const { Renderer, FULL_VIEW } = await import('/src/render/renderer.ts' as string);
    const { FILMS, loadLook, mainLook } = await import('/src/looks/looks.ts' as string);
    const cube = await loadLook(mainLook(FILMS.find((f: { id: string }) => f.id === '800t')));
    // The colour that halation adds 6 pixels from a light, on black.
    const glow = async (light: string, edit: object) => {
      const c = new OffscreenCanvas(512, 512).getContext('2d')!;
      c.fillRect(0, 0, 512, 512);
      c.fillStyle = light;
      c.fillRect(236, 236, 40, 40);
      const renderer = new Renderer(document.createElement('canvas'));
      renderer.setPhoto(await createImageBitmap(c.canvas));
      const at = (halation: number) => {
        const all = { cube: null, strength: 1, grain: 0, mono: false, halation, view: FULL_VIEW, viewWidth: 512, ...edit };
        return [...renderer.read(all, 512, 512).data.slice((256 * 512 + 282) * 4, (256 * 512 + 282) * 4 + 3)] as number[];
      };
      const off = at(0);
      return at(1).map((v, i) => v - off[i]!);
    };
    return [await glow('#f00', {}), await glow('#fff', { cube }), await glow('#fff', { mono: true })];
  });
  expect(red![0]).toBeGreaterThan(60);
  expect(tungsten![0]).toBeGreaterThan(100);
  expect(tungsten![0]).toBeGreaterThan(2 * tungsten![2]!);
  expect(mono![0]).toBeGreaterThan(40);
  expect(Math.max(...mono!) - Math.min(...mono!)).toBeLessThanOrEqual(1);
});

test('adjustments work without a film, reset, and do not pass to the next photo', async ({ page }) => {
  await page.goto('/');
  await openPhoto(page, await makePhoto(page, 300, 200));
  await page.locator('#films').getByRole('button', { name: 'None' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Adjust' }).click();
  const picture = async () => {
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    return (await page.locator('#canvas').screenshot()).toString('base64');
  };
  const before = await picture();
  const reset = page.locator('#reset-adjust');
  await expect(reset).toBeHidden();
  for (const id of ['brightness', 'saturation', 'vignette', 'blur']) {
    await page.locator(`#${id}`).fill('60');
    expect(await picture()).not.toBe(before);
    await page.locator(`#${id}`).dblclick();
    await expect(page.locator(`#${id}`)).toHaveValue('0');
  }
  await page.locator('#shadows').fill('-40');
  await expect(page.locator('label', { hasText: 'Shadows' })).toContainText('−40');
  await reset.click();
  expect(await picture()).toBe(before);
  await page.locator('#warmth').fill('30');
  await openPhoto(page, await makePhoto(page, 200, 300), 'next.png');
  await expect(page.locator('#name')).toHaveText('next.png');
  await expect(page.locator('#warmth')).toHaveValue('0');
});

test('edge blur softens the corners, keeps the middle sharp, and follows the crop', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { Renderer, FULL_VIEW } = await import('/src/render/renderer.ts' as string);
    const { NEUTRAL } = await import('/src/render/adjust.ts' as string);
    const source = new ImageData(400, 400);
    for (let i = 0; i < 160000; i++) {
      const v = Math.floor((i % 400) / 4) % 2 ? 200 : 60; // stripes, 4 pixels wide
      source.data.set([v, v, v, 255], i * 4);
    }
    const renderer = new Renderer(document.createElement('canvas'));
    renderer.setPhoto(await createImageBitmap(source));
    /** Difference between the lightest and the darkest pixel of a 16-pixel line. */
    const contrast = (blur: number, x: number, y: number, frame?: object) => {
      const edit = { cube: null, strength: 1, grain: 0, mono: false, halation: 0, view: FULL_VIEW, viewWidth: 400, adjust: { ...NEUTRAL, blur }, frame };
      const d = renderer.read(edit, 400, 400).data as Uint8ClampedArray;
      const line = Array.from({ length: 16 }, (_, i) => d[(y * 400 + x + i) * 4]!);
      return Math.max(...line) - Math.min(...line);
    };
    const crop = { x: 0, y: 0, w: 0.5, h: 0.5 };
    return {
      off: contrast(0, 10, 10), corner: contrast(100, 10, 10), middle: contrast(100, 192, 192),
      cropCorner: contrast(100, 180, 190, crop), cropMiddle: contrast(100, 92, 100, crop),
    };
  });
  expect(result.off).toBeGreaterThan(130);
  expect(result.corner).toBeLessThan(35);
  expect(result.middle).toBe(result.off);
  expect(result.cropCorner).toBeLessThan(90);
  expect(result.cropMiddle).toBe(result.off);
});

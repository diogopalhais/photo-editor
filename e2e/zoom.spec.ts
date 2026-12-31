import { expect, type Page, test } from '@playwright/test';
import { makePhoto, openPhoto } from './helpers.ts';

const start = async (page: Page) => {
  await page.goto('/');
  await openPhoto(page, await makePhoto(page, 3000, 2000));
  await expect(page.locator('#editor')).toBeVisible();
  await expect(page.locator('#zoom')).toHaveText(/%/);
};
const middle = async (page: Page) => {
  const box = (await page.locator('#stage').boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
const picture = async (page: Page) => {
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  return (await page.locator('#canvas').screenshot()).toString('base64');
};

test('a zoomed part has the same pixels as the whole photo', async ({ page }) => {
  await page.goto('/');
  const largest = await page.evaluate(async () => {
    const { Renderer } = await import('/src/render/renderer.ts' as string);
    const { NEUTRAL } = await import('/src/render/adjust.ts' as string);
    const { viewMatrix, FULL } = await import('/src/crop/geometry.ts' as string);
    const { part } = await import('/src/zoom.ts' as string);
    const c = new OffscreenCanvas(400, 400).getContext('2d')!;
    c.fillStyle = '#456';
    c.fillRect(0, 0, 400, 400);
    c.fillStyle = '#fff';
    c.fillRect(90, 90, 40, 40);
    const bitmap = await createImageBitmap(c.canvas);
    const renderer = new Renderer(document.createElement('canvas'));
    renderer.setPhoto(bitmap);
    const edit = { cube: null, strength: 1, grain: 0.5, mono: false, halation: 0.8, adjust: { ...NEUTRAL, vignette: 60, blur: 50, fade: 20 } };
    const draw = (area: object, side: number) => {
      const { crop, frame } = part(FULL, area);
      const view = viewMatrix(bitmap, { turns: 0, angle: 0, crop });
      return renderer.read({ ...edit, view, frame, viewWidth: side }, side, side).data as Uint8ClampedArray;
    };
    const whole = draw(FULL, 400);
    const zoomed = draw({ x: 0, y: 0.25, w: 0.5, h: 0.5 }, 200);
    let worst = 0;
    for (let y = 0; y < 200; y++)
      for (let x = 0; x < 800; x++) worst = Math.max(worst, Math.abs(zoomed[y * 800 + x]! - whole[(y + 100) * 1600 + x]!));
    return worst;
  });
  expect(largest).toBeLessThanOrEqual(2);
});

test('double click, the button and the Z key change between the whole photo and 100%', async ({ page }) => {
  await start(page);
  const zoom = page.locator('#zoom');
  const fit = (await zoom.textContent())!;
  const whole = await picture(page);
  const { x, y } = await middle(page);
  await page.mouse.dblclick(x, y);
  await expect(zoom).toHaveText('100%');
  await page.mouse.dblclick(x, y);
  await expect(zoom).toHaveText(fit);
  await zoom.click();
  await expect(zoom).toHaveText('100%');
  await page.keyboard.press('z');
  await expect(zoom).toHaveText(fit);
  expect(await picture(page)).toBe(whole);

  // Crop always shows the whole photo.
  await page.keyboard.press('z');
  await page.keyboard.press('c');
  await expect(zoom).toBeHidden();
  await page.keyboard.press('l');
  await expect(zoom).toHaveText(fit);
});

test('a drag, the wheel and the arrow keys move a zoomed photo, and a hold still compares', async ({ page }) => {
  await start(page);
  await page.keyboard.press('z');
  await expect(page.locator('#zoom')).toHaveText('100%');
  const compare = page.locator('#compare');
  const { x, y } = await middle(page);
  let last = await picture(page);
  const changed = async () => {
    const next = await picture(page);
    expect(next).not.toBe(last);
    last = next;
  };
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 120, y + 60, { steps: 4 });
  await page.waitForTimeout(250);
  await expect(compare).toHaveAttribute('aria-pressed', 'false');
  await page.mouse.up();
  await changed();
  await page.mouse.wheel(150, 0);
  await changed();
  await page.keyboard.press('ArrowRight');
  await changed();
  await page.mouse.down();
  await expect(compare).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.up();
  await expect(compare).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#undo')).toHaveAttribute('aria-disabled', 'true'); // zoom is not an edit
});

test('two fingers zoom the photo', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can send two fingers.');
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await start(page);
  const percent = async () => parseInt((await page.locator('#zoom').textContent())!, 10);
  const before = await percent();
  const { x, y } = await middle(page);
  const client = await context.newCDPSession(page);
  const touch = (type: string, apart?: number) =>
    client.send('Input.dispatchTouchEvent', {
      type: type as 'touchStart',
      touchPoints: apart ? [{ x: x - apart, y, id: 0 }, { x: x + apart, y, id: 1 }] : [],
    });
  await touch('touchStart', 30);
  for (const apart of [40, 50, 60]) await touch('touchMove', apart);
  await touch('touchEnd');
  await expect.poll(async () => Math.abs((await percent()) / before - 2)).toBeLessThan(0.2);
  await expect(page.locator('#compare')).toHaveAttribute('aria-pressed', 'false');
  await page.touchscreen.tap(x, y);
  await page.touchscreen.tap(x, y);
  await expect.poll(percent).toBe(before);
  await context.close();
});

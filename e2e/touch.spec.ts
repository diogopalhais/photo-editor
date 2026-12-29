import { expect, type Page, test } from '@playwright/test';
import { makePhoto, openPhoto } from './helpers.ts';

const start = async (page: Page) => {
  await page.goto('/');
  await openPhoto(page, await makePhoto(page, 600, 400));
  await expect(page.locator('#editor')).toBeVisible();
};

test('holding the photo shows the original', async ({ page }) => {
  await start(page);
  const compare = page.locator('#compare');
  const box = (await page.locator('#canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(compare).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#original')).toBeVisible();
  await page.mouse.move(2, 2); // the finger can leave the photo
  await expect(compare).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.up();
  await expect(compare).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#original')).toBeHidden();
});

test.describe('on a touch screen', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('a slider moves from anywhere on it, without a jump, and a tap on the track sets it', async ({ page }) => {
    await start(page);
    const input = page.locator('#strength');
    await input.fill('50');
    const label = (await page.locator('label:has(#strength)').boundingBox())!;
    const track = (await input.boundingBox())!;
    expect(label.height).toBeGreaterThanOrEqual(44);

    // Start on the name, far from the thumb.
    await page.mouse.move(label.x + 8, label.y + 8);
    await page.mouse.down();
    await page.mouse.move(label.x + 11, label.y + 8);
    await expect(input).toHaveValue('50');
    await page.mouse.move(label.x + 8 + 4 + (track.width - 20) / 4, label.y + 8, { steps: 4 });
    await page.mouse.up();
    expect(Math.abs(Number(await input.inputValue()) - 75)).toBeLessThanOrEqual(2);
    await expect(page.locator('label:has(#strength) .value')).toHaveText(await input.inputValue());

    await page.touchscreen.tap(track.x + track.width / 2, track.y + track.height / 2);
    expect(Math.abs(Number(await input.inputValue()) - 50)).toBeLessThanOrEqual(2);
    await page.touchscreen.tap(label.x + 8, label.y + 6);
    expect(Math.abs(Number(await input.inputValue()) - 50)).toBeLessThanOrEqual(2);
  });
});

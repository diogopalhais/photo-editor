import { expect, type Page, test } from '@playwright/test';
import { makePhoto, openPhoto } from './helpers.ts';

const start = async (page: Page) => {
  await page.goto('/');
  await openPhoto(page, await makePhoto(page, 900, 600));
  await expect(page.locator('#editor')).toBeVisible();
};
const tool = (page: Page, name: string) => page.getByRole('navigation').getByRole('button', { name }).click();
const undo = (page: Page) => page.getByRole('button', { name: 'Undo' });
const redo = (page: Page) => page.getByRole('button', { name: 'Redo' });

test('undo and redo restore sliders, films, the crop and a reset', async ({ page }) => {
  await start(page);
  await expect(undo(page)).toHaveAttribute('aria-disabled', 'true');
  const film = (name: string) => page.locator('#films').getByRole('button', { name, exact: true });
  await film('Gold 200').click();
  await expect(film('Gold 200')).toHaveAttribute('aria-pressed', 'true');
  await expect(undo(page)).toHaveAttribute('aria-disabled', 'false');
  await tool(page, 'Adjust');
  await page.locator('#warmth').fill('30');
  await page.waitForTimeout(500); // one step for each pause
  await page.locator('#fade').fill('20');
  await page.waitForTimeout(500);
  await page.locator('#reset-adjust').click();
  await expect(page.locator('#warmth')).toHaveValue('0');

  await undo(page).click();
  await expect(page.locator('#warmth')).toHaveValue('30');
  await expect(page.locator('#fade')).toHaveValue('20');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('#fade')).toHaveValue('0');
  await undo(page).click();
  await expect(page.locator('#warmth')).toHaveValue('0');
  await undo(page).click();
  await tool(page, 'Look');
  await expect(film('Negative 01')).toHaveAttribute('aria-pressed', 'true');
  await expect(undo(page)).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(film('Gold 200')).toHaveAttribute('aria-pressed', 'true');

  // A new change removes the steps that were undone, and a new photo starts again.
  await tool(page, 'Crop');
  await page.getByRole('button', { name: '1:1' }).click();
  await expect(redo(page)).toHaveAttribute('aria-disabled', 'true');
  await undo(page).click();
  await expect(page.locator('#facts')).toHaveText('900 × 600 · 3:2');
  await openPhoto(page, await makePhoto(page, 300, 200), 'next.png');
  await expect(page.locator('#name')).toHaveText('next.png');
  await expect(undo(page)).toHaveAttribute('aria-disabled', 'true');
});

test('one drag of a slider is one step', async ({ page }) => {
  await start(page);
  const box = (await page.locator('#strength').boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width - 8, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, y, { steps: 3 });
  await page.waitForTimeout(600);
  await page.mouse.move(box.x + box.width * 0.4, y, { steps: 3 });
  await page.mouse.up();
  await expect(page.locator('#strength')).not.toHaveValue('100');
  await undo(page).click();
  await expect(page.locator('#strength')).toHaveValue('100');
  await expect(undo(page)).toHaveAttribute('aria-disabled', 'true');
});

test('shapes, swap and flip show in the information below the photo', async ({ page }) => {
  await start(page);
  await tool(page, 'Crop');
  const facts = page.locator('#facts');
  await expect(page.locator('#swap')).toBeHidden();
  await page.getByRole('button', { name: 'XPan' }).click();
  await expect(facts).toHaveText('900 × 600 → 900 × 332 · 65:24');
  await page.getByRole('button', { name: '3:2' }).click();
  await expect(facts).toHaveText('900 × 600 · 3:2');
  await page.getByRole('button', { name: 'Swap' }).click();
  await expect(facts).toHaveText('900 × 600 → 400 × 600 · 2:3');
  await expect(page.getByRole('button', { name: '2:3' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Reset' }).click();

  // tests/geometry.test.ts checks the mirror image. This checks the button and the keys.
  await page.keyboard.press('f');
  const shot = async () => {
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    return (await page.locator('#canvas').screenshot()).toString('base64');
  };
  const flipped = await shot();
  await page.keyboard.press('f');
  const normal = await shot();
  expect(flipped).not.toBe(normal);
  await page.keyboard.press('c');
  await expect(page.locator('#flip')).toBeVisible();
});

import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { makePhoto, openPhoto, withOrientation } from './helpers.ts';

test('opens a photo, applies Negative 01 and saves a JPEG', async ({ page }) => {
  await page.goto('/');
  await openPhoto(page, await makePhoto(page, 900, 600), 'holiday.png');
  await expect(page.locator('#name')).toHaveText('holiday.png');
  await expect(page.getByRole('button', { name: 'Negative 01' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Export' }).click();
  await expect(page.locator('#dimensions')).toContainText('900 × 600');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save photo' }).click()]);
  expect(download.suggestedFilename()).toBe('holiday-edited.jpg');
  expect(readFileSync(await download.path()).subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
});

test('applies the orientation of a phone photo', async ({ page }) => {
  await page.goto('/');
  await openPhoto(page, withOrientation(await makePhoto(page, 800, 400, 'image/jpeg'), 6), 'phone.jpg', 'image/jpeg');
  await page.getByRole('button', { name: 'Export' }).click();
  await expect(page.locator('#dimensions')).toContainText('400 × 800');
});

test('explains files that it cannot open', async ({ page }) => {
  await page.goto('/');
  await openPhoto(page, Buffer.from('not a photo'), 'broken.jpg', 'image/jpeg');
  await expect(page.getByRole('status')).toContainText('could not be opened');
  await openPhoto(page, Buffer.from('not a photo'), 'IMG_1.HEIC', 'image/heic');
  await expect(page.getByRole('status')).toContainText('HEIC');
  await expect(page.locator('#empty')).toBeVisible();
});

test('adds a .cube file as a look, and rejects a bad one', async ({ page }) => {
  await page.goto('/');
  await openPhoto(page, await makePhoto(page, 300, 200));
  await expect(page.locator('#editor')).toBeVisible();
  const cube = (text: string) => page.locator('#cube-input').setInputFiles({ name: 'mine.cube', mimeType: 'text/plain', buffer: Buffer.from(text) });
  await cube('LUT_3D_SIZE 2\n0 0 0');
  await expect(page.getByRole('status')).toContainText('needs 8');
  await cube(`LUT_3D_SIZE 2\n${'0 0 1\n'.repeat(8)}`);
  await expect(page.getByRole('button', { name: 'mine' })).toHaveAttribute('aria-pressed', 'true');
});

test('opens a 48-megapixel photo or gives a clear error', async ({ page }) => {
  await page.goto('/');
  await openPhoto(page, await makePhoto(page, 8064, 6048, 'image/jpeg'), 'large.jpg', 'image/jpeg');
  await expect(page.locator('#name').or(page.getByRole('status'))).toHaveText(/large\.jpg|too large|reduced/, { timeout: 40_000 });
});

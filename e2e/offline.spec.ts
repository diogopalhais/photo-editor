import { expect, type Page, test } from '@playwright/test';
import { makePhoto, openPhoto } from './helpers.ts';

test.use({ baseURL: 'http://localhost:5181' });

const ready = (page: Page) => page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
const savedLooks = (page: Page) => page.evaluate(async () => (await (await caches.open('photo-editor-looks')).keys()).length);
const film = (page: Page, name: string) => page.locator('#films').getByRole('button', { name, exact: true });

test('the manifest and its icons are complete', async ({ page, request }) => {
  await page.goto('/');
  const manifest = await (await request.get((await page.locator('link[rel=manifest]').getAttribute('href'))!)).json();
  expect(manifest).toMatchObject({ name: 'Photo editor', start_url: './', scope: './', display: 'standalone' });
  for (const { src, sizes } of manifest.icons) {
    const size = await page.evaluate(async (url) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      return `${image.naturalWidth}x${image.naturalHeight}`;
    }, src);
    expect(size, src).toBe(sizes);
  }
});

test('opens, edits and saves without a connection', async ({ page, context }) => {
  await page.goto('/');
  await ready(page);
  await openPhoto(page, await makePhoto(page, 600, 400));
  await film(page, 'Portra 400').click();
  await expect(film(page, 'Portra 400')).toHaveAttribute('aria-pressed', 'true');
  expect(await savedLooks(page)).toBe(1);

  await context.setOffline(true);
  await page.goto('/?from=home');
  await openPhoto(page, await makePhoto(page, 600, 400));
  await expect(film(page, 'Negative 01')).toHaveAttribute('aria-pressed', 'true');
  await film(page, 'Portra 400').click();
  await expect(film(page, 'Portra 400')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('navigation').getByRole('button', { name: 'Export' }).click();
  for (const format of ['JPEG', 'WebP']) {
    await page.getByRole('button', { name: format }).click();
    await expect(page.locator('#size')).toHaveText(/KB/);
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save photo' }).click()]);
    expect(await download.failure()).toBeNull();
  }
});

test('an installed app saves every look, and other sites on the domain keep their data', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => caches.open('another-site'));
  await ready(page);
  expect(await savedLooks(page)).toBe(0);
  await page.evaluate(() => dispatchEvent(new Event('appinstalled')));
  await expect.poll(() => savedLooks(page)).toBe(10); // 6 packs and 4 of our own looks
  expect(await page.evaluate(() => caches.has('another-site'))).toBe(true);
});

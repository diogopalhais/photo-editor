/** Makes the app icons from public/icon.svg. Run it with `pnpm icons` after a change to the drawing. */
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const folder = new URL('../public/', import.meta.url);
const drawing = `data:image/svg+xml;base64,${readFileSync(new URL('icon.svg', folder)).toString('base64')}`;
const BACKGROUND = 'linear-gradient(#f6e7cd, #e9cfa6)';

/** `corner` and `margin` are parts of the size. Systems that cut the icon to their own shape get a full square. */
const ICONS = [
  { name: 'icon-192.png', size: 192, roll: 0.66, corner: 0.22, margin: 0.04 },
  { name: 'icon-512.png', size: 512, roll: 0.66, corner: 0.22, margin: 0.04 },
  { name: 'icon-maskable-512.png', size: 512, roll: 0.54, corner: 0, margin: 0 },
  { name: 'apple-touch-icon.png', size: 180, roll: 0.64, corner: 0, margin: 0 },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const { name, size, roll, corner, margin } of ICONS) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0"><div style="position:fixed;inset:${size * margin}px;border-radius:${size * corner}px;background:${BACKGROUND}"></div>
<img src="${drawing}" style="position:fixed;inset:0;margin:auto;width:${size * roll}px;height:${size * roll}px">`);
  await page.locator('img').evaluate((image: HTMLImageElement) => image.decode());
  writeFileSync(new URL(name, folder), await page.screenshot({ omitBackground: true }));
}
await browser.close();

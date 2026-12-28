/** Makes the app icons from public/icon.svg. Run it with `pnpm icons` after a change to the drawing. */
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const folder = new URL('../public/', import.meta.url);
const source = `data:image/svg+xml;base64,${readFileSync(new URL('icon.svg', folder)).toString('base64')}`;
const BACKGROUND = '#000';

/** `drawing`, `corner` and `margin` are parts of the size. Systems that cut the icon to their own shape get a full square. */
const ICONS = [
  { name: 'icon-192.png', size: 192, drawing: 0.69, corner: 0.22, margin: 0.04 },
  { name: 'icon-512.png', size: 512, drawing: 0.69, corner: 0.22, margin: 0.04 },
  { name: 'icon-maskable-512.png', size: 512, drawing: 0.63, corner: 0, margin: 0 },
  { name: 'apple-touch-icon.png', size: 180, drawing: 0.74, corner: 0, margin: 0 },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const { name, size, drawing, corner, margin } of ICONS) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0"><div style="position:fixed;inset:${size * margin}px;border-radius:${size * corner}px;background:${BACKGROUND}"></div>
<img src="${source}" style="position:fixed;inset:0;margin:auto;width:${size * drawing}px;height:${size * drawing}px">`);
  await page.locator('img').evaluate((image: HTMLImageElement) => image.decode());
  writeFileSync(new URL(name, folder), await page.screenshot({ omitBackground: true }));
}
await browser.close();

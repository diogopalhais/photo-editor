import type { Page } from '@playwright/test';

/** Makes a test photo in the browser: gradients, plus a red block in the top left corner. */
export async function makePhoto(page: Page, width: number, height: number, type = 'image/png'): Promise<Buffer> {
  const base64 = await page.evaluate(
    async ([w, h, t]) => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const c = canvas.getContext('2d')!;
      const sky = c.createLinearGradient(0, 0, w, h);
      for (const [i, colour] of ['#5786ce', '#e6e5e4', '#616547', '#101010'].entries()) sky.addColorStop(i / 3, colour);
      c.fillStyle = sky;
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#f00';
      c.fillRect(0, 0, w / 4, h / 4);
      const blob = await new Promise<Blob>((done) => canvas.toBlob((b) => done(b!), t, 0.95));
      return new Promise<string>((done) => {
        const reader = new FileReader();
        reader.onload = () => done((reader.result as string).split(',')[1]!);
        reader.readAsDataURL(blob);
      });
    },
    [width, height, type] as const,
  );
  return Buffer.from(base64, 'base64');
}

/** Adds an EXIF orientation tag to a JPEG, as phones do. */
export function withOrientation(jpeg: Buffer, orientation: number): Buffer {
  const exif = Buffer.from([
    0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0,
  ]);
  return Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)]);
}

export async function openPhoto(page: Page, buffer: Buffer, name = 'photo.png', mimeType = 'image/png'): Promise<void> {
  await page.locator('#photo-input').setInputFiles({ name, mimeType, buffer });
}

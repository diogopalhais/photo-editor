export interface Photo {
  name: string;
  bitmap: ImageBitmap;
  /** True when the photo was made smaller to fit the graphics limit of this device. */
  reduced: boolean;
}

/** Decodes a photo with its orientation applied. Throws an Error whose message can be shown to the user. */
export async function openPhoto(file: File, maxSide: number): Promise<Photo> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { premultiplyAlpha: 'none' });
  } catch {
    const heic = /\.hei[cf]$/i.test(file.name) || /hei[cf]/.test(file.type);
    throw new Error(
      heic
        ? 'This browser cannot open HEIC photos. Open it in Safari, or export it as JPEG first.'
        : 'This file could not be opened. Choose a JPEG, PNG or WebP photo.',
    );
  }
  const longest = Math.max(bitmap.width, bitmap.height);
  if (longest <= maxSide) return { name: file.name, bitmap, reduced: false };
  const k = maxSide / longest;
  const small = await createImageBitmap(bitmap, {
    resizeWidth: Math.round(bitmap.width * k),
    resizeHeight: Math.round(bitmap.height * k),
    resizeQuality: 'high',
    premultiplyAlpha: 'none',
  });
  bitmap.close();
  return { name: file.name, bitmap: small, reduced: true };
}

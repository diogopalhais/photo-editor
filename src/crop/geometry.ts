/**
 * Crop geometry. The "frame" is the photo after 90-degree turns. Straightening rotates the photo inside the frame
 * (and the mirror image, when it is flipped) and enlarges it just enough to leave no empty corners, so every crop inside the frame is valid.
 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Geometry {
  /** Clockwise quarter turns, 0 to 3. */
  turns: number;
  /** Mirrored left to right, after the turns. */
  flipped?: boolean;
  /** Straighten angle in degrees, clockwise. */
  angle: number;
  /** Crop inside the frame, from 0 to 1. */
  crop: Rect;
}

export interface Size {
  width: number;
  height: number;
}

/** Which edges a drag moves: -1 = left or top, 1 = right or bottom, 0 = neither. */
export interface Handle {
  x: number;
  y: number;
}

export const FULL: Rect = { x: 0, y: 0, w: 1, h: 1 };
const MIN = 0.05;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export const frameSize = (photo: Size, turns: number): Size =>
  turns % 2 ? { width: photo.height, height: photo.width } : { width: photo.width, height: photo.height };

function zoom({ width, height }: Size, angle: number): number {
  const a = (Math.abs(angle) * Math.PI) / 180;
  return Math.cos(a) + Math.max(width / height, height / width) * Math.sin(a);
}

/** Size of the crop in photo pixels, so an export never enlarges the photo. */
export function cropSize(photo: Size, { turns, angle, crop }: Geometry): Size {
  const frame = frameSize(photo, turns);
  const k = 1 / zoom(frame, angle);
  return {
    width: Math.max(1, Math.round(crop.w * frame.width * k)),
    height: Math.max(1, Math.round(crop.h * frame.height * k)),
  };
}

/** Column-major matrix from a position in the output (0 to 1) to a position in the photo (0 to 1). */
export function viewMatrix(photo: Size, { turns, flipped, angle, crop }: Geometry): number[] {
  const frame = frameSize(photo, turns);
  const k = 1 / zoom(frame, angle);
  const a = (-angle * Math.PI) / 180;
  const cos = Math.cos(a) * k;
  const sin = Math.sin(a) * k;
  const map = (px: number, py: number): [number, number] => {
    const x = (crop.x + px * crop.w - 0.5) * frame.width;
    const y = (crop.y + py * crop.h - 0.5) * frame.height;
    let u = x * cos - y * sin;
    let v = x * sin + y * cos;
    if (flipped) u = -u;
    for (let i = 0; i < turns % 4; i++) [u, v] = [v, -u];
    return [u / photo.width + 0.5, v / photo.height + 0.5];
  };
  const [ox, oy] = map(0, 0);
  const [xx, xy] = map(1, 0);
  const [yx, yy] = map(0, 1);
  return [xx - ox, xy - oy, 0, yx - ox, yy - oy, 0, ox, oy, 1];
}

/** The largest crop with this shape, as near as possible to the centre of `near`. `shape` is w / h in frame units. */
export function fitCrop(shape: number, near: Rect = FULL): Rect {
  const w = Math.min(1, shape);
  const h = Math.min(1, 1 / shape);
  return { x: clamp(near.x + near.w / 2 - w / 2, 0, 1 - w), y: clamp(near.y + near.h / 2 - h / 2, 0, 1 - h), w, h };
}

export const moveCrop = (crop: Rect, dx: number, dy: number): Rect => ({
  ...crop,
  x: clamp(crop.x + dx, 0, 1 - crop.w),
  y: clamp(crop.y + dy, 0, 1 - crop.h),
});

/** Moves the edges of `handle`. The opposite edges stay. A fixed `shape` works with corner handles only. */
export function resizeCrop(crop: Rect, handle: Handle, dx: number, dy: number, shape: number | null): Rect {
  const roomX = handle.x < 0 ? crop.x + crop.w : 1 - crop.x;
  const roomY = handle.y < 0 ? crop.y + crop.h : 1 - crop.y;
  let w = handle.x ? clamp(crop.w + dx * handle.x, MIN, roomX) : crop.w;
  let h = handle.y ? clamp(crop.h + dy * handle.y, MIN, roomY) : crop.h;
  if (shape) {
    // Follow the direction that moved most.
    const byX = dx * handle.x;
    const byY = dy * handle.y * shape;
    const wanted = crop.w + (Math.abs(byX) > Math.abs(byY) ? byX : byY);
    w = Math.min(Math.max(wanted, MIN, MIN * shape), roomX, roomY * shape);
    h = w / shape;
  }
  return { x: handle.x < 0 ? crop.x + crop.w - w : crop.x, y: handle.y < 0 ? crop.y + crop.h - h : crop.y, w, h };
}

/** Where the crop goes when the photo turns 90 degrees clockwise. */
export const turnCrop = ({ x, y, w, h }: Rect): Rect => ({ x: 1 - y - h, y: x, w: h, h: w });

/** Where the crop goes when the photo is mirrored left to right. */
export const flipCrop = (crop: Rect): Rect => ({ ...crop, x: 1 - crop.x - crop.w });

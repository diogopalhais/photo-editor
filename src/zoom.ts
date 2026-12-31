import type { Rect, Size } from './crop/geometry.ts';

export interface Point { x: number; y: number }

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * The part of the photo that fits on the stage. `content` is the size of the whole photo on screen, and `centre` is
 * the position (0 to 1) in the middle of the stage. Returns the size to draw and the visible part, never past an edge.
 */
export function visible(stage: Size, content: Size, centre: Point): Size & { area: Rect } {
  const axis = (room: number, length: number, middle: number) => {
    const size = Math.max(1, Math.floor(Math.min(room, length)));
    const part = length <= room ? 1 : size / length;
    return { size, part, start: clamp(middle - part / 2, 0, 1 - part) };
  };
  const x = axis(stage.width, content.width, centre.x);
  const y = axis(stage.height, content.height, centre.y);
  return { width: x.size, height: y.size, area: { x: x.start, y: y.start, w: x.part, h: y.part } };
}

/** The crop that shows only `area` of `crop`, and where the whole crop is inside it, for the vignette and edge blur. */
export const part = (crop: Rect, area: Rect): { crop: Rect; frame: Rect } => ({
  crop: { x: crop.x + area.x * crop.w, y: crop.y + area.y * crop.h, w: crop.w * area.w, h: crop.h * area.h },
  frame: { x: -area.x / area.w, y: -area.y / area.h, w: 1 / area.w, h: 1 / area.h },
});

interface Gestures {
  zoomed(): boolean;
  /** The photo is held still, or released. */
  hold(on: boolean): void;
  /** Double tap or double click. Points are positions on the page. */
  toggle(at: Point): void;
  pan(dx: number, dy: number): void;
  scale(by: number, at: Point): void;
}

const HOLD_AFTER = 180;
const SLOP = 6;

/** Hold to compare, double tap to zoom, pinch or Ctrl + wheel to zoom, and drag or wheel to move a zoomed photo. */
export function photoGestures(element: HTMLElement, on: Gestures): void {
  const pointers = new Map<number, Point>();
  let start: Point = { x: 0, y: 0 };
  let timer = 0;
  let holding = false;
  /** The pointer moved too far for a tap. */
  let moved = false;
  let panning = false;
  let lastTap = { x: 0, y: 0, time: -Infinity };

  const hold = (next: boolean) => {
    clearTimeout(timer);
    if (next !== holding) on.hold(next);
    holding = next;
  };
  const pair = () => {
    const [a, b] = [...pointers.values()] as [Point, Point];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  };

  element.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || pointers.size === 2) return;
    element.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      hold(false);
      moved = panning = true;
      return;
    }
    start = { x: event.clientX, y: event.clientY };
    moved = panning = false;
    timer = window.setTimeout(() => hold(true), HOLD_AFTER);
  });

  element.addEventListener('pointermove', (event) => {
    const last = pointers.get(event.pointerId);
    if (!last) return;
    const now = { x: event.clientX, y: event.clientY };
    if (pointers.size === 2) {
      const before = pair();
      pointers.set(event.pointerId, now);
      const after = pair();
      on.pan(after.x - before.x, after.y - before.y);
      on.scale(after.distance / before.distance, after);
      return;
    }
    pointers.set(event.pointerId, now);
    if (!moved && Math.hypot(now.x - start.x, now.y - start.y) > SLOP) {
      moved = true;
      if (on.zoomed() && !holding) {
        panning = true;
        clearTimeout(timer);
      }
    }
    if (panning) on.pan(now.x - last.x, now.y - last.y);
  });

  const end = (event: PointerEvent) => {
    if (!pointers.delete(event.pointerId) || pointers.size) return;
    const tap = event.type === 'pointerup' && !holding && !moved;
    hold(false);
    if (!tap) return;
    const near = Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 24;
    if (near && event.timeStamp - lastTap.time < 350) {
      lastTap.time = -Infinity;
      on.toggle({ x: event.clientX, y: event.clientY });
    } else lastTap = { x: event.clientX, y: event.clientY, time: event.timeStamp };
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) element.addEventListener(type, end);

  // Browsers report a pinch on a trackpad as a wheel with the Ctrl key.
  element.addEventListener('wheel', (event) => {
    if (event.ctrlKey) on.scale(Math.exp(-clamp(event.deltaY, -50, 50) * 0.01), { x: event.clientX, y: event.clientY });
    else if (on.zoomed()) on.pan(-event.deltaX, -event.deltaY);
    else return;
    event.preventDefault();
  }, { passive: false });
}

import { type Handle, moveCrop, type Rect, resizeCrop } from './geometry.ts';

interface Options {
  /** The element over the photo that has the size of the frame. */
  frame: HTMLElement;
  get(): Rect;
  /** Fixed width / height in frame units, or null when the shape is free. */
  shape(): number | null;
  set(crop: Rect): void;
}

const HANDLES: [string, Handle][] = [
  ['Top edge', { x: 0, y: -1 }],
  ['Right edge', { x: 1, y: 0 }],
  ['Bottom edge', { x: 0, y: 1 }],
  ['Left edge', { x: -1, y: 0 }],
  ['Top left corner', { x: -1, y: -1 }],
  ['Top right corner', { x: 1, y: -1 }],
  ['Bottom right corner', { x: 1, y: 1 }],
  ['Bottom left corner', { x: -1, y: 1 }],
];
const KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** The crop rectangle: drag it or its handles, or focus a part and use the arrow keys (Shift for larger steps). */
export function createCropBox({ frame, get, shape, set }: Options): { show(crop: Rect, fixed: boolean): void } {
  const clip = document.createElement('div');
  clip.className = 'crop-clip';
  const shade = document.createElement('div');
  shade.className = 'crop-shade';
  clip.append(shade);
  const box = document.createElement('div');
  box.className = 'crop-box';

  const part = (label: string, className: string, change: (start: Rect, dx: number, dy: number) => Rect) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.setAttribute('aria-label', label);
    let drag: { id: number; x: number; y: number; start: Rect } | null = null;
    button.addEventListener('pointerdown', (event) => {
      if (drag || event.button !== 0) return;
      button.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, start: get() };
    });
    button.addEventListener('pointermove', (event) => {
      if (event.pointerId !== drag?.id) return;
      const { width, height } = frame.getBoundingClientRect();
      set(change(drag.start, (event.clientX - drag.x) / width, (event.clientY - drag.y) / height));
    });
    for (const type of ['pointerup', 'pointercancel'] as const)
      button.addEventListener(type, (event) => {
        if (event.pointerId === drag?.id) drag = null;
      });
    button.addEventListener('keydown', (event) => {
      const key = KEYS[event.key];
      if (!key) return;
      event.preventDefault();
      const step = event.shiftKey ? 0.05 : 0.005;
      set(change(get(), key[0] * step, key[1] * step));
    });
    return button;
  };

  box.append(part('Crop area. Use the arrow keys to move it.', 'crop-move', moveCrop));
  for (const [label, handle] of HANDLES) {
    const kind = handle.x && handle.y ? 'corner' : 'edge';
    const button = part(label, `crop-${kind}`, (start, dx, dy) => resizeCrop(start, handle, dx, dy, shape()));
    button.dataset.x = String(handle.x);
    button.dataset.y = String(handle.y);
    box.append(button);
  }
  frame.append(clip, box);

  return {
    show(crop, fixed) {
      for (const element of [shade, box])
        Object.assign(element.style, {
          left: `${crop.x * 100}%`,
          top: `${crop.y * 100}%`,
          width: `${crop.w * 100}%`,
          height: `${crop.h * 100}%`,
        });
      for (const edge of box.querySelectorAll<HTMLElement>('.crop-edge')) edge.hidden = fixed;
    },
  };
}

import { describe, expect, it } from 'vitest';
import { cropSize, FULL, fitCrop, flipCrop, moveCrop, type Rect, resizeCrop, turnCrop, viewMatrix } from '../src/crop/geometry.ts';

const photo = { width: 3000, height: 2000 };
const at = (m: number[], x: number, y: number) => [m[0]! * x + m[3]! * y + m[6]!, m[1]! * x + m[4]! * y + m[7]!];
const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 6));
const inside = ({ x, y, w, h }: Rect) => {
  for (const v of [x, y, w, h, 1 - x - w, 1 - y - h]) expect(v).toBeGreaterThanOrEqual(-1e-9);
};

describe('view', () => {
  it('is the identity when nothing changed', () => {
    close(viewMatrix(photo, { turns: 0, angle: 0, crop: FULL }), [1, 0, 0, 0, 1, 0, 0, 0, 1]);
    expect(cropSize(photo, { turns: 0, angle: 0, crop: FULL })).toEqual(photo);
  });
  it('turns clockwise: the top left of the photo goes to the top right', () => {
    close(at(viewMatrix(photo, { turns: 1, angle: 0, crop: FULL }), 1, 0), [0, 0]);
    close(at(viewMatrix(photo, { turns: 2, angle: 0, crop: FULL }), 1, 1), [0, 0]);
    close(at(viewMatrix(photo, { turns: 3, angle: 0, crop: FULL }), 0, 1), [0, 0]);
    expect(cropSize(photo, { turns: 1, angle: 0, crop: FULL })).toEqual({ width: 2000, height: 3000 });
  });
  it('straightens clockwise: the middle of the right edge shows a higher part of the photo', () => {
    expect(at(viewMatrix(photo, { turns: 0, angle: 10, crop: FULL }), 1, 0.5)[1]).toBeLessThan(0.5);
  });
  it('never shows an area outside the photo', () => {
    for (let turns = 0; turns < 4; turns++)
      for (let angle = -15; angle <= 15; angle += 2.5)
        for (const corner of [[0, 0], [1, 0], [0, 1], [1, 1]] as const)
          for (const v of at(viewMatrix(photo, { turns, angle, crop: FULL }), corner[0], corner[1])) {
            expect(v).toBeGreaterThanOrEqual(-1e-9);
            expect(v).toBeLessThanOrEqual(1 + 1e-9);
          }
  });
  it('keeps the same photo area when the crop turns with the photo', () => {
    const crop = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 };
    const before = at(viewMatrix(photo, { turns: 0, angle: 0, crop }), 0, 0);
    close(at(viewMatrix(photo, { turns: 1, angle: 0, crop: turnCrop(crop) }), 1, 0), before);
  });
});

describe('flip', () => {
  const crop = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 };
  it('shows the exact mirror image, also when the photo is turned, straightened and cropped', () => {
    for (let turns = 0; turns < 4; turns++) {
      const before = viewMatrix(photo, { turns, angle: 7, crop });
      const after = viewMatrix(photo, { turns, angle: -7, crop: flipCrop(crop), flipped: true });
      for (const [x, y] of [[0, 0], [0.2, 0.7], [1, 1]] as const) close(at(after, 1 - x, y), at(before, x, y));
    }
  });
  it('a clockwise turn of a flipped photo takes one turn back', () => {
    const before = at(viewMatrix(photo, { turns: 1, angle: 0, crop, flipped: true }), 0, 0);
    close(at(viewMatrix(photo, { turns: 0, angle: 0, crop: turnCrop(crop), flipped: true }), 1, 0), before);
  });
});

describe('crop', () => {
  it('fits the largest crop of a shape', () => {
    const crop = fitCrop(0.5);
    expect(crop).toEqual({ x: 0.25, y: 0, w: 0.5, h: 1 });
    expect(fitCrop(0.5, { x: 0.9, y: 0, w: 0.1, h: 1 }).x).toBe(0.5);
  });
  it('stops at the edges when it moves', () => {
    expect(moveCrop({ x: 0.5, y: 0.5, w: 0.4, h: 0.4 }, 1, -1)).toEqual({ x: 0.6, y: 0, w: 0.4, h: 0.4 });
  });
  it('stays inside the frame and keeps its shape and opposite corner for any drag', () => {
    const start = { x: 0.2, y: 0.3, w: 0.4, h: 0.2 };
    for (const shape of [null, 2])
      for (const x of [-1, 1])
        for (const y of [-1, 1])
          for (const dx of [-2, -0.1, 0, 0.1, 2])
            for (const dy of [-2, -0.1, 0, 0.1, 2]) {
              const crop = resizeCrop(start, { x, y }, dx, dy, shape);
              inside(crop);
              expect(Math.min(crop.w, crop.h)).toBeGreaterThanOrEqual(0.05 - 1e-9);
              if (shape) expect(crop.w / crop.h).toBeCloseTo(shape, 6);
              expect(x < 0 ? crop.x + crop.w : crop.x).toBeCloseTo(x < 0 ? 0.6 : 0.2, 6);
              expect(y < 0 ? crop.y + crop.h : crop.y).toBeCloseTo(y < 0 ? 0.5 : 0.3, 6);
            }
  });
});

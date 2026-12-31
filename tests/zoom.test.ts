import { expect, it } from 'vitest';
import { FULL } from '../src/crop/geometry.ts';
import { part, visible } from '../src/zoom.ts';

const stage = { width: 400, height: 300 };

it('shows everything when the photo fits', () => {
  expect(visible(stage, { width: 400, height: 200 }, { x: 0.9, y: 0.9 })).toEqual({ width: 400, height: 200, area: FULL });
});

it('uses the whole stage when the photo is larger, and stops at the edges', () => {
  const at = (x: number, y: number) => visible(stage, { width: 1600, height: 600 }, { x, y }).area;
  expect(at(0.5, 0.5)).toEqual({ x: 0.375, y: 0.25, w: 0.25, h: 0.5 });
  expect(at(0, 2)).toEqual({ x: 0, y: 0.5, w: 0.25, h: 0.5 });
});

it('gives the part of a crop, and the place of the crop in that part', () => {
  const { crop, frame } = part({ x: 0.2, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0.25, w: 0.25, h: 0.5 });
  expect(crop).toEqual({ x: 0.45, y: 0.25, w: 0.125, h: 0.5 });
  expect(frame).toEqual({ x: -2, y: -0.5, w: 4, h: 2 });
});

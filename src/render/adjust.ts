/** Light, colour and edge controls. They go from -100 to 100, except fade and edge blur, which start at 0. 0 changes nothing. */
export const ADJUSTMENTS = [
  ['brightness', 'Brightness'],
  ['contrast', 'Contrast'],
  ['highlights', 'Highlights'],
  ['midtones', 'Midtones'],
  ['shadows', 'Shadows'],
  ['fade', 'Fade'],
  ['warmth', 'Warmth'],
  ['tint', 'Tint'],
  ['saturation', 'Saturation'],
  ['shadowTone', 'Shadow tone'],
  ['lightTone', 'Light tone'],
  ['vignette', 'Vignette'],
  ['blur', 'Edge blur'],
] as const;

export type Adjustment = (typeof ADJUSTMENTS)[number][0];
export type Adjust = Record<Adjustment, number>;

export const NEUTRAL: Readonly<Adjust> = Object.freeze(
  Object.fromEntries(ADJUSTMENTS.map(([id]) => [id, 0])) as Adjust,
);

export const isNeutral = (adjust: Adjust): boolean => ADJUSTMENTS.every(([id]) => adjust[id] === 0);

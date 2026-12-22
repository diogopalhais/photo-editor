/**
 * Colour model for our own film looks. It runs only at build time: scripts/make-looks.ts samples each recipe
 * into a .cube file. Input and output are sRGB values from 0 to 1.
 */
export type Rgb = [number, number, number];

export interface Recipe {
  /** Light multiplier per channel. Changes white balance, such as for tungsten film in daylight. */
  gain: Rgb;
  /** Length of the film toe per channel: higher values give darker shadows in that channel. */
  toe: Rgb;
  /** Change of each channel in blue areas, such as skies. */
  sky: Rgb;
  /** Change of each channel in green and yellow leaves. */
  foliage: Rgb;
  /** Change of each channel in reds, oranges and skin. */
  warm: Rgb;
  /** Colour that shadows move towards, and how far. */
  shadow: Rgb;
  shadowMix: number;
  /** Change of each channel in highlights. */
  highlight: Rgb;
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v: number) => {
  const c = Math.min(1, Math.max(0, v));
  return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
};
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const density = (v: number) => -Math.log10(v + 0.004);
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Film toe: darkens below `toe` and leaves bright values almost unchanged. */
const expose = (x: number, toe: number) => (x <= 0 ? 0 : (x / (1 + (toe / x) ** 1.5)) * (1 + toe ** 1.5));

export function develop(recipe: Recipe, input: Rgb): Rgb {
  let c = input.map((v, i) => toLinear(v) * recipe.gain[i]!) as Rgb;

  // Colour separation, measured as density (log light). 0 for greys.
  const [dr, dg, db] = c.map(density) as Rgb;
  const sky = smoothstep(0.08, 0.75, dr - db);
  const foliage = smoothstep(0.05, 0.6, db - dg) * (1 - smoothstep(0.02, 0.3, dg - dr));
  const warm = smoothstep(0.05, 0.5, dg - dr);
  c = c.map((v, i) => v * (1 + recipe.sky[i]! * sky + recipe.foliage[i]! * foliage + recipe.warm[i]! * warm)) as Rgb;

  c = c.map((v, i) => expose(v, recipe.toe[i]!)) as Rgb;
  c[2] += 0.03 * c[1]; // the blue layer takes a little light from green, so yellows keep some detail

  const y = luma(c);
  const dark = recipe.shadowMix * (1 - smoothstep(0, 0.07, y));
  c = c.map((v, i) => v + (y * recipe.shadow[i]! - v) * dark) as Rgb;

  const light = smoothstep(0.3, 1, luma(c));
  return c.map((v, i) => toSrgb(v * (1 + recipe.highlight[i]! * light))) as Rgb;
}

const NEGATIVE_01: Recipe = {
  gain: [1, 1, 1],
  toe: [0.05, 0.092, 0.14],
  sky: [-0.24, 0.12, -0.16],
  foliage: [0, -0.15, -0.15],
  warm: [0, 0, 0],
  shadow: [1.12, 0.98, 0.9],
  shadowMix: 0.5,
  highlight: [0, -0.03, -0.1],
};

/** File name -> recipe. These are made by eye, and are not measured from the real films. */
export const RECIPES: Record<string, Recipe> = {
  'negative-01': NEGATIVE_01,
  // Warm and sunny: golden highlights, rich reds and yellows, soft shadows.
  'gold-200': {
    gain: [1.1, 1.0, 0.84],
    toe: [0.022, 0.034, 0.05],
    sky: [-0.12, 0.06, -0.12],
    foliage: [0.12, -0.04, -0.25],
    warm: [0.1, -0.03, -0.2],
    shadow: [1.15, 0.98, 0.84],
    shadowMix: 0.4,
    highlight: [0, -0.02, -0.12],
  },
  // Stronger colour and contrast than Gold, closer to neutral.
  'ultramax-400': {
    gain: [1.05, 1.0, 0.94],
    toe: [0.045, 0.055, 0.06],
    sky: [-0.3, 0, 0.02],
    foliage: [0, 0.03, -0.35],
    warm: [0.14, -0.12, -0.25],
    shadow: [1.0, 1.0, 1.02],
    shadowMix: 0.3,
    highlight: [0, -0.01, -0.05],
  },
  // Cool and clean: fresh greens, slightly green shadows.
  'c200': {
    gain: [0.97, 1.02, 0.98],
    toe: [0.045, 0.034, 0.045],
    sky: [-0.2, 0.06, -0.02],
    foliage: [-0.14, 0.05, -0.12],
    warm: [0.04, -0.03, 0.02],
    shadow: [0.88, 1.05, 0.95],
    shadowMix: 0.45,
    highlight: [0, 0, -0.03],
  },
  // Tungsten film: daylight turns blue, and warm lamps look neutral. Teal shadows.
  '800t': {
    gain: [0.8, 0.98, 1.34],
    toe: [0.05, 0.035, 0.03],
    sky: [-0.2, 0.05, 0],
    foliage: [-0.12, 0, 0.05],
    warm: [0.12, -0.04, 0],
    shadow: [0.78, 1.04, 1.25],
    shadowMix: 0.5,
    highlight: [0, 0, -0.04],
  },
};

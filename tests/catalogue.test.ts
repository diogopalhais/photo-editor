import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import spektrafilm from '../src/looks/spektrafilm/looks.json';
import type { Catalogue } from '../src/looks/catalogue.ts';

const folder = new URL('../src/looks/film-luts/', import.meta.url);
const { size, styles }: Catalogue = JSON.parse(readFileSync(new URL('catalogue.json', folder), 'utf8'));
const films = styles.flatMap((style) => style.films);

it('has a unique id for every look, and unique names within a brand and style', () => {
  const ids = films.flatMap((film) => film.variants.map((v) => v.id));
  expect(ids).toHaveLength(289);
  expect(new Set(ids).size).toBe(ids.length);
  for (const style of styles) {
    const names = style.films.map((film) => `${film.brand} ${film.name}`);
    expect(new Set(names).size).toBe(names.length);
  }
});

it.each(styles.map((style) => [style.name, style] as const))('the %s pack has every look', (_, style) => {
  const file = readFileSync(new URL(`packs/${style.id}.bin`, folder));
  const table = size ** 3 * 3 * 2;
  const indexes = style.films.flatMap((film) => film.variants.map((v) => v.index)).sort((a, b) => a - b);
  expect(indexes).toEqual(indexes.map((_, i) => i));
  expect(file.length).toBe(indexes.length * table);
  // White must stay brighter than black in every look, except in those that show a negative.
  for (const film of style.films)
    for (const { id, index } of film.variants) {
      if (/negative/.test(id)) continue;
      const green = (i: number) => file.readUInt16LE(index * table + i * 6 + 2);
      expect(green(size ** 3 - 1), id).toBeGreaterThan(green(0) + 20000);
    }
});

it('the spektrafilm pack keeps the brightness of greys in every look', () => {
  const file = readFileSync(new URL('../src/looks/spektrafilm/looks.bin', import.meta.url));
  const n = spektrafilm.size;
  expect(file.length).toBe(n ** 3 * 6 * spektrafilm.films.length);
  for (const [index, { id }] of spektrafilm.films.entries()) {
    const green = (step: number) => file.readUInt16LE((index * n ** 3 + step * (n * n + n + 1)) * 6 + 2) / 65535;
    expect(green(0), id).toBeLessThan(0.1);
    expect(Math.abs(green((n - 1) / 2) - 0.5), id).toBeLessThan(0.05);
    expect(green(n - 1), id).toBeGreaterThan(0.92);
  }
});

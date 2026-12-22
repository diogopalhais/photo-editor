import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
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

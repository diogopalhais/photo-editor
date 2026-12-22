// Writes our own looks to src/looks/own/*.cube. Run it with `pnpm looks` after you change src/looks/film.ts.
import { writeFileSync } from 'node:fs';
import { develop, RECIPES } from '../src/looks/film.ts';

const SIZE = 33;
const at = (i: number) => i / (SIZE - 1);
for (const [name, recipe] of Object.entries(RECIPES)) {
  const lines = [`TITLE "${name}"`, `LUT_3D_SIZE ${SIZE}`];
  for (let b = 0; b < SIZE; b++)
    for (let g = 0; g < SIZE; g++)
      for (let r = 0; r < SIZE; r++)
        lines.push(develop(recipe, [at(r), at(g), at(b)]).map((v) => v.toFixed(5)).join(' '));
  writeFileSync(new URL(`../src/looks/own/${name}.cube`, import.meta.url), `${lines.join('\n')}\n`);
}

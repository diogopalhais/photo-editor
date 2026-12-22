import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseCube } from '../src/looks/cube.ts';

const rows = (n: number) => Array.from({ length: n ** 3 }, () => '0.1 0.2 0.3').join('\n');

describe('parseCube', () => {
  it('reads the header, comments and values in file order', () => {
    const cube = parseCube(`\uFEFF# note\r\nTITLE "My look"\r\nLUT_3D_SIZE 2\r\nDOMAIN_MIN 0 0 0\r\nDOMAIN_MAX 2 2 2\r\n1e-1 -0.5 .25\r\n${rows(2).split('\n').slice(1).join('\r\n')}\r\n`);
    expect(cube).toMatchObject({ title: 'My look', size: 2, domainMax: [2, 2, 2] });
    expect([...cube.data.slice(0, 3)].map((v) => +v.toFixed(3))).toEqual([0.1, -0.5, 0.25]);
    expect(cube.data).toHaveLength(24);
  });
  it.each([
    ['a 1D LUT', 'LUT_1D_SIZE 4', /1D/],
    ['no size', '0 0 0', /not a 3D/],
    ['other text', 'hello', /not a 3D/],
    ['too few rows', 'LUT_3D_SIZE 2\n0 0 0', /1 colours, but needs 8/],
    ['too many rows', `LUT_3D_SIZE 2\n${rows(2)}\n0 0 0`, /more colours/],
    ['a bad number', 'LUT_3D_SIZE 2\n0 x 0', /Line 2/],
    ['a huge size', 'LUT_3D_SIZE 999', /between 2 and 65/],
    ['an empty range', `LUT_3D_SIZE 2\nDOMAIN_MAX 0 1 1\n${rows(2)}`, /range/],
  ])('rejects %s', (_, text, error) => expect(() => parseCube(text)).toThrow(error));

  const folder = new URL('../src/looks/own/', import.meta.url).pathname;
  it.each(globSync('*.cube', { cwd: folder }))('reads %s, and brighter greys never get darker', (file) => {
    const { data, size } = parseCube(readFileSync(folder + file, 'utf8'));
    const step = (1 + size + size * size) * 3;
    const grey = (i: number) => data[i * step]! * 0.2126 + data[i * step + 1]! * 0.7152 + data[i * step + 2]! * 0.0722;
    for (let i = 1; i < size; i++) expect(grey(i)).toBeGreaterThanOrEqual(grey(i - 1) - 0.004);
  });
});

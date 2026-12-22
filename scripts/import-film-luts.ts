// Packs the LUTs of https://github.com/YahiaAngelo/Film-Luts into one small file per style, plus a catalogue.
// Usage: node scripts/import-film-luts.ts <path to the repo's "luts" folder>
import { globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { Catalogue, PackedFilm } from '../src/looks/catalogue.ts';
import { parseCube } from '../src/looks/cube.ts';

const input = process.argv[2];
if (!input) throw new Error('Give the path to the "luts" folder.');
const output = new URL('../src/looks/film-luts/', import.meta.url).pathname;
const SIZE = 13;

const STYLES = { negative: 'Negative', slide: 'Slide', bw: 'Black & white', instant: 'Instant', digital: 'Fuji digital', print: 'Cinema print' };
type Style = keyof typeof STYLES;
const FOLDERS: Record<string, Style> = {
  bw: 'bw',
  colorslide: 'slide',
  fujixtransiii: 'digital',
  instant_consumer: 'instant',
  instant_pro: 'instant',
  negative_color: 'negative',
  negative_new: 'negative',
  negative_old: 'negative',
  print: 'print',
};
const BRANDS: Record<string, string> = {
  agfa: 'Agfa',
  fuji: 'Fuji',
  ilford: 'Ilford',
  kodak: 'Kodak',
  lomography: 'Lomography',
  polaroid: 'Polaroid',
  rollei: 'Rollei',
};
/** Variants in the order in which they are shown. The empty one is the film itself. */
const VARIANTS: [suffix: string, label: string][] = [
  ['_---', '− − −'],
  ['_--', '− −'],
  ['_-', '−'],
  ['', 'Normal'],
  ['_+', '+'],
  ['_++', '+ +'],
  ['_+++', '+ + +'],
  ['_alt', 'Alternative'],
  ['_++_alt', '+ + alternative'],
  ['_hc', 'High contrast'],
  ['_early', 'Early'],
  ['_generic', 'Generic'],
  ['+ye', 'Yellow filter'],
  ['+r', 'Red filter'],
  ['+g', 'Green filter'],
  ['_constlclip', 'Clip'],
  ['_constlmap', 'Map'],
  ['_cuspclip', 'Cusp'],
];
/** The same film is in two folders under different names. */
const RENAME: Record<string, string> = { fuji_fp_100c: 'fuji_fp-100c_generic' };
const NAMES: Record<string, string> = {
  agfa_apx_100: 'APX 100',
  agfa_apx_25: 'APX 25',
  fuji_superia_200_xpro: 'Superia 200 X-Pro',
  fuji_superia_hg_1600: 'Superia HG 1600',
  'fuji_superia_x-tra_800': 'Superia X-Tra 800',
  ilford_fp_4_plus_125: 'FP4 Plus 125',
  ilford_hp_5: 'HP5',
  ilford_hp_5_plus_400: 'HP5 Plus 400',
  ilford_hps_800: 'HPS 800',
  ilford_xp_2: 'XP2',
  kodak_bw_400_cn: 'BW 400 CN',
  'kodak_e-100_gx_ektachrome_100': 'Ektachrome E100GX',
  kodak_ektachrome_100_vs: 'Ektachrome 100 VS',
  kodak_elite_100_xpro: 'Elite 100 X-Pro',
  kodak_elite_extracolor_100: 'Extracolor 100',
  kodak_hie_hs_infra: 'HIE Infrared',
  kodak_portra_160_nc: 'Portra 160 NC',
  kodak_portra_160_vc: 'Portra 160 VC',
  kodak_portra_400_nc: 'Portra 400 NC',
  kodak_portra_400_uc: 'Portra 400 UC',
  kodak_portra_400_vc: 'Portra 400 VC',
  kodak_tmax_3200: 'TMAX 3200',
  rollei_ir_400: 'IR 400',
};
const nameOf = (id: string) =>
  NAMES[id] ??
  id
    .replace(/^[a-z]+_/, '')
    .replace(/^xtrans_iii_/, '')
    .split('_')
    .map((w) => (/\d/.test(w) ? w.toUpperCase() : w.replace(/(^|-)[a-z]/g, (c) => c.toUpperCase())))
    .join(' ');

/** Default grain follows the film speed. */
function defaults(style: Style, id: string): { grain: number; halation: number } {
  if (style === 'digital') return { grain: 0, halation: 0 };
  if (style === 'print') return { grain: 20, halation: 40 };
  if (style === 'instant') return { grain: 15, halation: 15 };
  const speed = Number(id.match(/_(\d{2,4})(?!\d)/)?.[1] ?? 200);
  const grain = speed <= 64 ? 10 : speed <= 100 ? 15 : speed <= 200 ? 30 : speed <= 400 ? 40 : speed <= 800 ? 50 : 65;
  return { grain: style === 'bw' ? Math.min(70, grain + 15) : grain, halation: style === 'slide' ? 10 : style === 'bw' ? 20 : 25 };
}

interface Found {
  style: Style;
  mono: boolean;
  variants: Map<string, Uint16Array>;
}
const films = new Map<string, Found>();
const suffixes = VARIANTS.map(([suffix]) => suffix)
  .filter(Boolean)
  .sort((a, b) => b.length - a.length);
let read = 0;
let duplicates = 0;

for (const file of globSync('*/*.cube', { cwd: input }).sort()) {
  const { data, size } = parseCube(readFileSync(join(input, file), 'utf8'));
  if (size !== SIZE) throw new Error(`${file}: size ${size}, expected ${SIZE}`);
  read++;
  const stem = basename(file, '.cube');
  const full = RENAME[stem] ?? stem;
  const suffix = suffixes.find((s) => full.endsWith(s)) ?? '';
  const id = full.slice(0, full.length - suffix.length);
  let spread = 0;
  for (let i = 0; i < data.length; i += 3) {
    const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
    spread = Math.max(spread, Math.max(r, g, b) - Math.min(r, g, b));
  }
  const mono = spread < 0.02;
  let style = FOLDERS[dirname(file)]!;
  if (mono && style === 'negative') style = 'bw';
  if (/^polaroid_(669|690)/.test(id) || id === 'fuji_fp-100c') style = 'instant';
  const packed = Uint16Array.from(data, (v) => Math.round(Math.min(1, Math.max(0, v)) * 65535));
  const film: Found = films.get(id) ?? { style, mono, variants: new Map() };
  films.set(id, film);
  if (film.style !== style || film.mono !== mono) throw new Error(`${file}: does not match the other variants`);
  const known = film.variants.get(suffix);
  if (known) {
    if (!known.every((v, i) => v === packed[i])) throw new Error(`${file}: a different LUT has the same name`);
    duplicates++;
  }
  film.variants.set(suffix, packed);
}

rmSync(join(output, 'packs'), { recursive: true, force: true });
mkdirSync(join(output, 'packs'));
const catalogue: Catalogue = { size: SIZE, styles: [] };
let looks = 0;
for (const [style, name] of Object.entries(STYLES) as [Style, string][]) {
  const parts: Uint16Array[] = [];
  const list: PackedFilm[] = [...films]
    .filter(([, film]) => film.style === style)
    .map(([id, film]) => {
      const variants = VARIANTS.filter(([suffix]) => film.variants.has(suffix)).map(([suffix, label]) => {
        parts.push(film.variants.get(suffix)!);
        return { id: id + suffix, label, index: parts.length - 1 };
      });
      looks += variants.length;
      return { id, name: nameOf(id), brand: BRANDS[id.split('_')[0]!]!, mono: film.mono, ...defaults(style, id), variants };
    });
  list.sort((a, b) => a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name, 'en', { numeric: true }));
  catalogue.styles.push({ id: style, name, films: list });
  writeFileSync(join(output, 'packs', `${style}.bin`), Buffer.concat(parts.map((p) => Buffer.from(p.buffer))));
}
writeFileSync(join(output, 'catalogue.json'), `${JSON.stringify(catalogue, null, 1)}\n`);
console.log(`${read} files: ${looks} looks of ${films.size} films, ${duplicates} duplicates omitted`);

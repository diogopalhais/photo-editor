import type { Catalogue } from './catalogue.ts';
import { type Cube, parseCube } from './cube.ts';
import catalogueJson from './film-luts/catalogue.json';
import spektrafilm from './spektrafilm/looks.json';
import spektrafilmUrl from './spektrafilm/looks.bin?url';

/** One colour table plus its default grain and halation. */
export interface Look {
  id: string;
  /** The variant, such as "+". "Normal" for the film itself. */
  label: string;
  film: Film;
  cube: Cube | null;
  load: () => Promise<Cube>;
}

export interface Film {
  id: string;
  name: string;
  brand: string;
  style: string;
  grain: number;
  halation: number;
  /** Black and white films get grain and halation without colour. */
  mono: boolean;
  looks: Look[];
}

const cubes = import.meta.glob<string>('./own/*.cube', { query: '?url', import: 'default', eager: true });
const packs = import.meta.glob<string>('./film-luts/packs/*.bin', { query: '?url', import: 'default', eager: true });
const catalogue: Catalogue = catalogueJson;

async function download(url: string | undefined): Promise<Response> {
  if (!url) throw new Error('Missing look file');
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
}

const loadedPacks = new Map<string | undefined, Promise<Uint16Array>>();
/** A pack is one file with many colour tables. It is downloaded once, when one of its films is chosen. */
function pack(url: string | undefined): Promise<Uint16Array> {
  let data = loadedPacks.get(url);
  if (!data) {
    data = download(url).then(async (r) => new Uint16Array(await r.arrayBuffer()));
    data.catch(() => loadedPacks.delete(url)); // so the next try downloads again
    loadedPacks.set(url, data);
  }
  return data;
}

async function cubeFromPack(url: string | undefined, title: string, size: number, index: number): Promise<Cube> {
  const values = size ** 3 * 3;
  const data = Float32Array.from((await pack(url)).subarray(index * values, (index + 1) * values), (v) => v / 65535);
  return { title, size, data, domainMin: [0, 0, 0], domainMax: [1, 1, 1] };
}

function own(id: string, name: string, brand: string, grain: number, halation: number): Film {
  const film: Film = { id, name, brand, style: 'negative', grain, halation, mono: false, looks: [] };
  const load = async () => parseCube(await (await download(cubes[`./own/${id}.cube`])).text());
  film.looks.push({ id, label: 'Normal', film, cube: null, load });
  return film;
}

/** Films that we made ourselves. To add one, add a recipe in film.ts, run `pnpm looks` and add a line here. */
const OWN = [
  own('negative-01', 'Negative 01', '', 45, 40),
  own('gold-200', 'Gold 200', 'Kodak', 35, 30),
  own('ultramax-400', 'UltraMax 400', 'Kodak', 45, 30),
  own('c200', 'C200', 'Fuji', 35, 25),
  own('800t', '800T', 'CineStill', 45, 60),
];

const PACKED: Film[] = catalogue.styles.flatMap((style) =>
  style.films.map(({ variants, ...rest }) => {
    const film: Film = { ...rest, style: style.id, looks: [] };
    film.looks = variants.map(({ id, label, index }) => ({
      id,
      label,
      film,
      cube: null,
      load: () => cubeFromPack(packs[`./film-luts/packs/${style.id}.bin`], id, catalogue.size, index),
    }));
    return film;
  }),
);

/** Films made from the measured profiles of spektrafilm. See spektrafilm/CHANGELOG.txt. */
const MEASURED: Film[] = spektrafilm.films.map(({ id, ...rest }, index) => {
  const film: Film = { ...rest, id, style: 'negative', mono: false, looks: [] };
  const load = () => cubeFromPack(spektrafilmUrl, id, spektrafilm.size, index);
  film.looks.push({ id, label: 'Normal', film, cube: null, load });
  // The look that this one replaces stays as a variant.
  for (const { id: oldId, label, load } of PACKED.find((old) => old.id === id)?.looks ?? [])
    film.looks.push({
      id: oldId === id ? `${id}_earlier` : oldId,
      label: label === 'Normal' ? 'Earlier' : `Earlier ${label}`,
      film,
      cube: null,
      load,
    });
  return film;
});

export const FILMS: Film[] = [...OWN, ...MEASURED, ...PACKED.filter(({ id }) => !MEASURED.some((film) => film.id === id))];
export const STYLES = catalogue.styles.map(({ id, name }) => ({ id, name }));

export const POPULAR: Film[] = [
  'negative-01',
  'gold-200',
  'ultramax-400',
  'kodak_portra_160',
  'kodak_portra_400',
  'kodak_portra_800',
  'kodak_ektar_100',
  'c200',
  'fuji_superia_400',
  'fuji_superia_1600',
  'fuji_400h',
  'fuji_superia_reala_100',
  'agfa_vista_200',
  '800t',
  'cinestill_400d',
  'vision3_500t',
  'kodak_kodachrome_64',
  'kodak_ektachrome_100_vs',
  'fuji_velvia_50',
  'fuji_provia_100f',
  'fuji_astia_100f',
  'kodak_tri-x_400',
  'ilford_hp_5_plus_400',
  'fuji_neopan_acros_100',
  'kodak_t-max_400',
  'ilford_delta_3200',
  'kodak_2383',
].map((id) => {
  const film = FILMS.find((f) => f.id === id);
  if (!film) throw new Error(`Unknown film: ${id}`);
  return film;
});

/** The look to use when a film is chosen for the first time. */
export const mainLook = (film: Film): Look => film.looks.find((l) => l.label === 'Normal') ?? film.looks[0]!;

export const fullName = ({ film, label }: Look): string =>
  [film.brand, film.name, label === 'Normal' ? '' : label].filter(Boolean).join(' ');

/** Loads the colour table of a look. After a failure, the next call tries again. */
export async function loadLook(look: Look): Promise<Cube> {
  try {
    look.cube ??= await look.load();
    return look.cube;
  } catch {
    throw new Error(`${fullName(look)} could not be loaded. Check your connection and try again.`);
  }
}

export async function filmFromFile(file: File): Promise<Film> {
  const cube = parseCube(await file.text());
  const id = crypto.randomUUID();
  const name = cube.title || file.name.replace(/\.cube$/i, '');
  const { data } = cube;
  const mono = data.every((v, i) => Math.abs(v - data[i - (i % 3)]!) < 0.02);
  const film: Film = { id, name, brand: '', style: 'added', grain: 0, halation: 0, mono, looks: [] };
  film.looks.push({ id, label: 'Normal', film, cube, load: async () => cube });
  return film;
}

import type { Film } from './looks.ts';

interface Colours {
  body: string;
  band: string;
}

const BRANDS: Record<string, Colours> = {
  Agfa: { body: '#c8452b', band: '#f0ece2' },
  CineStill: { body: '#26262a', band: '#d5303a' },
  Fuji: { body: '#2c7f4f', band: '#e9ede6' },
  Ilford: { body: '#ecebe6', band: '#3a3a3c' },
  Kodak: { body: '#e3a72f', band: '#2b2a28' },
  Lomography: { body: '#c95a86', band: '#f2e6d8' },
  Polaroid: { body: '#e8e4da', band: '#3f6fa8' },
  Rollei: { body: '#8c9198', band: '#b6322f' },
};
const DEFAULT: Colours = { body: '#6d6a62', band: '#d8d3c5' };

/** Colours for film families. The first match wins. */
const FAMILIES: [RegExp, Colours][] = [
  [/^negative-01/, { body: '#b9542a', band: '#f0d9b8' }],
  [/^gold/, { body: '#e8a92c', band: '#b8342a' }],
  [/^ultramax/, { body: '#e8b23a', band: '#2f5fa6' }],
  [/^c200/, { body: '#e6ebe3', band: '#2c7f4f' }],
  [/^vision3/, { body: '#24252b', band: '#e3a72f' }],
  [/portra_160/, { body: '#33313a', band: '#a58fc9' }],
  [/portra_400/, { body: '#33313a', band: '#d9a566' }],
  [/portra_800/, { body: '#33313a', band: '#6fb0a6' }],
  [/ektar|elite_color|elite_100/, { body: '#33302c', band: '#e0603c' }],
  [/superia_reala/, { body: '#e6ebe3', band: '#3b74b8' }],
  [/superia_(100|200)/, { body: '#2c7f4f', band: '#f0c64a' }],
  [/superia_(800|hg|x-tra)/, { body: '#2c7f4f', band: '#e2743c' }],
  [/superia_1600/, { body: '#2c7f4f', band: '#8f6cc0' }],
  [/fuji_(160c|400h|800z)/, { body: '#e3e8e2', band: '#7f6ab3' }],
  [/velvia/, { body: '#1f5c3b', band: '#d0453a' }],
  [/provia/, { body: '#1f5c3b', band: '#4b86cc' }],
  [/astia/, { body: '#1f5c3b', band: '#e29bb8' }],
  [/kodachrome/, { body: '#bd3a30', band: '#f0c04a' }],
  [/ektachrome|elite_chrome|extracolor/, { body: '#2b4c8f', band: '#f0c04a' }],
  [/tri-x|t-max|tmax|bw_400|hie/, { body: '#2c2b2a', band: '#e3b13f' }],
  [/hp_5|hps/, { body: '#ecebe6', band: '#3f8a63' }],
  [/fp_4/, { body: '#ecebe6', band: '#3b74b8' }],
  [/delta/, { body: '#ecebe6', band: '#8a5bb0' }],
  [/neopan|acros|mono/, { body: '#3a3d3b', band: '#8fc2a2' }],
  [/_(2383|2393|3510|3513)/, { body: '#24252b', band: '#c9cbd2' }],
];

/** The picture of an instant film shows its tone. */
function instantTone(film: Film): string {
  if (film.mono) return '#8b8b87';
  if (/negative/.test(film.id)) return '#a8552f';
  if (/cold|cool/.test(film.id)) return '#3f7fb0';
  if (/warm/.test(film.id)) return '#d08a45';
  return '#7f9a78';
}

const coloursOf = (film: Film): Colours =>
  FAMILIES.find(([pattern]) => pattern.test(film.id))?.[1] ?? BRANDS[film.brand] ?? DEFAULT;

/** Black or white, whichever is easier to read on this background. */
function inkOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  return r! * 0.299 + g! * 0.587 + b! * 0.114 > 140 ? '#1b1b1a' : '#f6f4ee';
}

/** The short text on the label: the film speed, or the first letters of the name. */
const codeOf = (film: Film): string =>
  (film.name.match(/\b\d+[A-Z]*/) ?? film.name.match(/\d+[A-Z]*/))?.[0].slice(0, 4) ?? film.name.replace(/[^A-Za-z ]/g, '').split(' ').map((w) => w[0]).join('').slice(0, 3).toUpperCase();

const SVG = 'http://www.w3.org/2000/svg';

/** Gradients that all the drawings share. They are added to the page once. */
function addGradients(): void {
  if (document.querySelector('#film-gradients')) return;
  const stops = (list: [at: number, colour: string, opacity?: number][]) =>
    list.map(([at, colour, opacity = 1]) => `<stop offset="${at}" stop-color="${colour}" stop-opacity="${opacity}"/>`).join('');
  const svg = document.createElementNS(SVG, 'svg');
  svg.id = 'film-gradients';
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.position = 'absolute';
  svg.innerHTML = `<defs>
<linearGradient id="film-metal">${stops([[0, '#55544f'], [0.18, '#c9c7c0'], [0.32, '#f3f1ea'], [0.5, '#aeaca5'], [0.8, '#706e69'], [1, '#3b3a37']])}</linearGradient>
<linearGradient id="film-round">${stops([[0, '#000', 0.5], [0.14, '#000', 0.12], [0.26, '#fff', 0.26], [0.36, '#fff', 0.08], [0.55, '#000', 0], [0.82, '#000', 0.26], [1, '#000', 0.55]])}</linearGradient>
<linearGradient id="film-strip">${stops([[0, '#000', 0.6], [0.35, '#000', 0.05], [0.6, '#fff', 0.16], [1, '#000', 0.12]])}</linearGradient>
<linearGradient id="film-sky" x2="0" y2="1">${stops([[0, '#000', 0.3], [0.7, '#fff', 0.3], [1, '#fff', 0.1]])}</linearGradient>
</defs>`;
  document.body.append(svg);
}

const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`;
/** The film with its real holes, so the background shows through them. */
const STRIP = `M38 15.5h33a1.5 1.5 0 0 1 1.5 1.5v23a3 3 0 0 1-3 3h-6a4 4 0 0 0-4 4v11H38z${[44.5, 50.5, 56.5, 62.5, 68]
  .map((x) => box(x, 18.5, 2.6, 3.4))
  .join('')}${[44.5, 50.5, 55.5].map((x) => box(x, 52, 2.6, 3.4)).join('')}`;

/** Our own drawing of a 35 mm film roll. It is decoration: the name stands next to it as text. */
function roll({ body, band }: Colours, code: string, mono: boolean): string {
  const strip = mono ? '#66655f' : '#8b4a2b';
  const ink = inkOn(body);
  return `<g class="leader" fill-rule="evenodd"><path d="${STRIP}" fill="${strip}"/><path d="${STRIP}" fill="url(#film-strip)"/></g>
<rect x="19.5" y="3.5" width="11" height="8" rx="1.5" fill="#2a2927"/><rect x="19.5" y="3.5" width="11" height="8" rx="1.5" fill="url(#film-round)"/>
<rect x="9" y="12" width="32" height="50" fill="${body}"/>
<rect x="9" y="42.5" width="32" height="11.5" fill="${band}"/><rect x="9" y="56" width="32" height="1.2" fill="${band}"/>
<text x="25" y="33.5" text-anchor="middle" font-size="${code.length > 3 ? 11.5 : 14}" font-weight="600" letter-spacing="-.4" fill="${ink}">${code}</text>
<rect x="9" y="12" width="32" height="50" fill="url(#film-round)"/>
<rect x="7" y="8.5" width="36" height="5" rx="1.8" fill="url(#film-metal)"/><rect x="7" y="61" width="36" height="5" rx="1.8" fill="url(#film-metal)"/>`;
}

/** Instant films do not come on a roll, so they get an instant photo. */
const instant = (tone: string, code: string): string =>
  `<rect x="11.5" y="4" width="53" height="64" rx="2" fill="#ebe7dc"/><rect x="16" y="8.5" width="44" height="43" fill="${tone}"/>
<rect x="16" y="8.5" width="44" height="43" fill="url(#film-sky)"/><circle cx="47" cy="22" r="4.5" fill="#fff" opacity=".7"/>
<path d="M16 42c8-7 13-9 19-6s13 3 25-3v18.5H16z" fill="#000" opacity=".35"/><path d="M16 47c14-5 28-3 44-1v5.5H16z" fill="#000" opacity=".3"/>
<text x="38" y="62.5" text-anchor="middle" font-size="8.5" font-weight="600" fill="#3a3834">${code}</text>`;

export function filmPicture(film: Film | null): SVGSVGElement {
  addGradients();
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 76 72');
  svg.setAttribute('aria-hidden', 'true');
  if (!film)
    svg.innerHTML = '<g fill="none" stroke="currentColor" stroke-width="1.5"><rect x="14" y="12" width="48" height="48" rx="6"/><path d="M20 54l36-36"/></g>';
  else {
    // Only letters and digits reach the markup, because a name can come from a user's file.
    const code = codeOf(film).replace(/[^A-Z0-9]/gi, '');
    svg.innerHTML = film.style === 'instant' ? instant(instantTone(film), code) : roll(coloursOf(film), code, film.mono);
  }
  return svg;
}

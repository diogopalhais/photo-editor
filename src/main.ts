import { createCropBox } from './crop/crop-box.ts';
import { cropSize, FULL, fitCrop, flipCrop, frameSize, type Geometry, turnCrop, viewMatrix } from './crop/geometry.ts';
import { encode, type Format } from './export/encoder.ts';
import { History } from './history.ts';
import { favourites, isFavourite, toggleFavourite } from './looks/favourites.ts';
import { type Film, FILMS, filmFromFile, fullName, type Look, loadLook, mainLook, POPULAR, STYLES } from './looks/looks.ts';
import { filmPicture } from './looks/roll.ts';
import { openPhoto, type Photo } from './photo.ts';
import { workOffline } from './pwa/offline.ts';
import { ADJUSTMENTS, type Adjustment, isNeutral, NEUTRAL } from './render/adjust.ts';
import { type Develop, Renderer } from './render/renderer.ts';
import { easySlider } from './slider.ts';
import { type Point, part, photoGestures, visible } from './zoom.ts';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const canvas = $<HTMLCanvasElement>('#canvas');
const stage = $('#stage');
const message = $('#message');

const SLIDERS = ['angle', 'strength', 'grain', 'halation', 'quality', 'side'] as const;
type Mode = 'crop' | 'adjust' | 'look' | 'export';
const RATIOS: Record<string, number | null> = { free: null, '1:1': 1, '4:5': 4 / 5, '3:2': 3 / 2, '16:9': 16 / 9, '6:7': 6 / 7, '65:24': 65 / 24 };
const SMALLEST_SIDE = 320;
const OPENING = 'Opening the photo…';

/** The edit is only settings. The photo itself never changes. */
/** `swapped` turns the chosen shape on its side, such as 3:2 to 2:3. */
const UNCROPPED = { turns: 0, flipped: false, angle: 0, crop: FULL, ratio: 'free', swapped: false };
const edit = {
  ...UNCROPPED,
  adjust: { ...NEUTRAL },
  /** null = no look */
  look: null as Look | null,
  strength: 100,
  grain: 0,
  halation: 0,
  format: 'jpeg' as Format,
  quality: 80,
  /** Longest side of the export in pixels. Infinity keeps the full size. */
  side: Number.POSITIVE_INFINITY,
};
/** Films that the user added from .cube files. They last until the page closes. */
const added: Film[] = [];
let tab = 'popular';
/** Counts choices, so a slow download does not replace a newer choice. */
let choice = 0;
let mode: Mode = 'look';
let photo: Photo | null = null;
let renderer: Renderer | null = null;
let comparing = false;
/** 1 shows the whole photo. `centre` is the position in the photo (0 to 1) that is in the middle of the stage. */
let zoom = 1;
let centre: Point = { x: 0.5, y: 0.5 };
let frame = 0;
let messageTimer = 0;
let opening = 0;

function say(text: string): void {
  clearTimeout(messageTimer);
  message.textContent = text;
  message.hidden = !text;
  if (text) messageTimer = window.setTimeout(() => say(''), 6000);
}

const fail = (error: unknown) => say(error instanceof Error ? error.message : 'Something went wrong. Try again.');

function develop(look: Look | null = edit.look, geometry: Geometry = edit, settings: Pick<typeof edit, 'strength' | 'grain' | 'halation'> = edit): Develop {
  return {
    cube: look?.cube ?? null,
    strength: settings.strength / 100,
    grain: look ? settings.grain / 100 : 0,
    mono: look?.film.mono ?? false,
    halation: look ? settings.halation / 100 : 0,
    adjust: edit.adjust,
    view: viewMatrix(photo!.bitmap, geometry),
    viewWidth: cropSize(photo!.bitmap, geometry).width,
  };
}

/** Width / height of the chosen shape in frame units, or null when it is free. */
function shape(): number | null {
  const ratio = RATIOS[edit.ratio];
  if (!ratio || !photo) return null;
  const { width, height } = frameSize(photo.bitmap, edit.turns);
  return ((edit.swapped ? 1 / ratio : ratio) * height) / width;
}

function draw(): void {
  frame = 0;
  if (!photo || !renderer) return;
  // Crop mode shows the whole frame under the crop box. The other modes show the result.
  const geometry = mode === 'crop' ? { ...edit, crop: FULL } : edit;
  const cropArea = mode === 'crop' ? edit.crop : FULL;
  const { width, height } = cropSize(photo.bitmap, geometry);
  const box = stage.getBoundingClientRect();
  const k = Math.min(box.width / width, box.height / height);
  const { width: w, height: h, area } = visible(box, { width: width * k * zoom, height: height * k * zoom }, centre);
  centre = { x: area.x + area.w / 2, y: area.y + area.h / 2 };
  const holder = $('#frame');
  holder.style.width = `${w}px`;
  holder.style.height = `${h}px`;
  const percent = Math.round(100 * k * zoom * devicePixelRatio);
  // At 100%, start on a whole pixel, so that the photo is not softened.
  if (percent === 100) Object.assign(area, { x: Math.round(area.x * width) / width, y: Math.round(area.y * height) / height });
  // Never draw more pixels than the photo has.
  const viewWidth = width * area.w;
  const scale = Math.min(devicePixelRatio, Math.max(1, viewWidth / w));
  const shown = part(geometry.crop, area);
  const settings = {
    ...develop(comparing ? null : edit.look, { ...geometry, crop: shown.crop }),
    ...(comparing && { adjust: NEUTRAL }),
    frame: mode === 'crop' ? cropArea : shown.frame,
    viewWidth,
  };
  canvas.toggleAttribute('data-zoomed', zoom > 1);
  const button = $('#zoom');
  button.toggleAttribute('data-idle', mode === 'crop');
  button.textContent = `${percent}%`;
  button.setAttribute('aria-label', `Zoom ${percent}%. ${zoom > 1 ? 'Show the whole photo' : 'Zoom in'}`);
  renderer.draw(settings, Math.round(w * scale), Math.round(h * scale));
}

function redraw(): void {
  frame ||= requestAnimationFrame(draw);
}

/** Size of the whole photo on the stage, and the zoom that shows one photo pixel on one screen pixel. */
function fitted() {
  const { width, height } = cropSize(photo!.bitmap, edit);
  const box = stage.getBoundingClientRect();
  const k = Math.min(box.width / width, box.height / height);
  return { box, w: width * k, h: height * k, real: 1 / (k * devicePixelRatio) };
}

/** Zooms, and keeps the point of the photo at `at` (a position on the page) in its place. */
function setZoom(next: number, at?: Point): void {
  if (!photo || mode === 'crop') return;
  const { box, w, h, real } = fitted();
  const to = Math.min(Math.max(4, 4 * real), Math.max(1, next));
  const x = at ? at.x - box.x - box.width / 2 : 0;
  const y = at ? at.y - box.y - box.height / 2 : 0;
  const move = 1 / zoom - 1 / to;
  centre = { x: centre.x + (x / w) * move, y: centre.y + (y / h) * move };
  zoom = to;
  redraw();
}

function pan(dx: number, dy: number): void {
  if (!photo || zoom === 1) return;
  const { w, h } = fitted();
  centre = { x: centre.x - dx / (w * zoom), y: centre.y - dy / (h * zoom) };
  redraw();
}

/** Changes between the whole photo and 100%. A photo that is already near 100% is shown at twice its size. */
function toggleZoom(at?: Point): void {
  if (!photo) return;
  const { real } = fitted();
  setZoom(zoom > 1 ? 1 : real > 1.1 ? real : 2, at);
}

/** Size of the exported photo. */
function outputSize(): { width: number; height: number } {
  const { width, height } = cropSize(photo!.bitmap, edit);
  const k = Math.min(1, edit.side / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

function press(name: 'mode' | 'ratio' | 'format', value: string): void {
  for (const button of document.querySelectorAll<HTMLElement>(`[data-${name}]`))
    button.setAttribute('aria-pressed', String(button.dataset[name] === value));
}

/** Sets a slider, its text, and the coloured part of its track, which starts at 0 or at the lowest value. */
function showSlider(id: string, value: number, text: string): void {
  const input = $<HTMLInputElement>(`#${id}`);
  input.value = String(value);
  input.setAttribute('aria-valuetext', text);
  input.parentElement!.querySelector('.value')!.textContent = text;
  const [min, max] = [Number(input.min), Number(input.max)];
  const at = (v: number) => (max > min ? (Math.min(max, Math.max(min, v)) - min) / (max - min) : 1);
  const [zero, now] = [at(Math.max(0, min)), at(value)];
  input.style.setProperty('--from', String(Math.min(zero, now)));
  input.style.setProperty('--to', String(Math.max(zero, now)));
}

function showControls(): void {
  if (!photo) return;
  for (const panel of document.querySelectorAll<HTMLElement>('[data-panel]')) panel.hidden = panel.dataset.panel !== mode;
  press('mode', mode);
  press('ratio', edit.ratio);
  press('format', edit.format);
  $('#look-sliders').hidden = !edit.look;
  $('#crop').hidden = mode !== 'crop';
  cropBox.show(edit.crop, shape() !== null);
  for (const button of document.querySelectorAll<HTMLElement>('[data-ratio]')) {
    const swapped = edit.swapped && button.dataset.ratio === edit.ratio;
    button.toggleAttribute('data-swapped', swapped);
    if (/^\d/.test(button.textContent)) button.textContent = swapped ? edit.ratio.split(':').reverse().join(':') : button.dataset.ratio!;
  }
  $('#swap').toggleAttribute('data-idle', edit.ratio === 'free' || edit.ratio === '1:1');
  $('#reset').toggleAttribute(
    'data-idle',
    !edit.turns && !edit.flipped && !edit.angle && edit.ratio === 'free' && edit.crop.w === 1 && edit.crop.h === 1,
  );

  for (const [id] of ADJUSTMENTS) {
    const value = edit.adjust[id];
    showSlider(id, value, value > 0 && $<HTMLInputElement>(`#${id}`).min !== '0' ? `+${value}` : String(value).replace('-', '−'));
  }
  $('#reset-adjust').toggleAttribute('data-idle', isNeutral(edit.adjust));

  // The slider moves in steps of 10, and its range ends exactly at the full size.
  const full = cropSize(photo.bitmap, edit);
  const longest = Math.max(full.width, full.height);
  const side = $<HTMLInputElement>('#side');
  side.max = String(longest);
  side.min = String(Math.min(longest, SMALLEST_SIDE + (longest % 10)));
  const output = outputSize();
  const values = { ...edit, side: Math.max(output.width, output.height) };
  for (const id of SLIDERS) {
    const unit = id === 'side' ? '\u00a0px' : id === 'angle' ? '°' : '';
    showSlider(id, values[id], `${values[id]}${unit}`.replace('-', '−'));
  }
  $('#dimensions').textContent = `${output.width} × ${output.height}`;
  const { width, height } = photo.bitmap;
  const whole = `${width} × ${height}`;
  const cropped = `${full.width} × ${full.height}`;
  $('#facts').textContent = `${whole}${cropped === whole ? '' : ` → ${cropped}`} · ${shapeName(full.width / full.height)}`;
}

/** The usual name of a shape, such as 3:2, or its width for a height of 1. */
function shapeName(ratio: number): string {
  for (const [w, h] of [[1, 1], [5, 4], [4, 3], [3, 2], [16, 9], [7, 6], [65, 24]] as const) {
    if (Math.abs(ratio / (w / h) - 1) < 0.005) return `${w}:${h}`;
    if (Math.abs(ratio / (h / w) - 1) < 0.005) return `${h}:${w}`;
  }
  return `${ratio.toFixed(2)}:1`;
}

/** The part of the edit that undo restores. The export settings are not part of it. */
const snapshot = () => {
  const { format, quality, side, ...rest } = edit;
  return { ...rest, adjust: { ...rest.adjust } };
};
const steps = new History<ReturnType<typeof snapshot>>((state) => JSON.stringify({ ...state, look: state.look?.id }));
let stepTimer = 0;
let pressed = false;

/** Saves a step soon after the last change. A whole drag is one step, also when the finger rests. */
function queueStep(): void {
  clearTimeout(stepTimer);
  if (!pressed) stepTimer = window.setTimeout(saveStep, 400);
}

function saveStep(): void {
  clearTimeout(stepTimer);
  if (photo) steps.add(snapshot());
  showSteps();
}

function showSteps(): void {
  $('#undo').setAttribute('aria-disabled', String(!steps.can(-1)));
  $('#redo').setAttribute('aria-disabled', String(!steps.can(1)));
}

function step(by: -1 | 1): void {
  if (!photo || pressed) return;
  saveStep(); // a change that is not saved yet
  const state = steps.move(by);
  if (!state) return;
  choice++; // a film that still loads must not replace this
  Object.assign(edit, state, { adjust: { ...state.adjust } });
  showChosen();
  update();
  showSteps();
}

/** Call this after every change to the edit. */
function update(): void {
  showControls();
  redraw();
  queueStep();
  if (mode === 'export') queueExport();
}

async function choose(look: Look | null): Promise<void> {
  const id = ++choice;
  try {
    if (look) await loadLook(look);
  } catch (error) {
    if (id === choice) fail(error);
    return;
  }
  if (id !== choice) return;
  // Another variant of the same film keeps the slider values.
  if (look && look.film !== edit.look?.film)
    Object.assign(edit, { strength: 100, grain: look.film.grain, halation: look.film.halation });
  edit.look = look;
  showChosen();
  update();
}

/** Tiles of the open tab. Favourites are single variants. The other tabs show one tile per film. */
function tiles(): { film: Film; look: Look | null; name: string }[] {
  if (tab === 'favourites')
    return favourites().flatMap((id) => {
      const look = FILMS.flatMap((film) => film.looks).find((l) => l.id === id);
      return look ? [{ film: look.film, look, name: [look.film.name, look.label === 'Normal' ? '' : look.label].join(' ').trim() }] : [];
    });
  const films = tab === 'popular' ? POPULAR : tab === 'added' ? added : FILMS.filter((film) => film.style === tab);
  return films.map((film) => ({ film, look: null, name: film.name }));
}

function makeButton(text: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  button.addEventListener('click', onClick);
  return button;
}

function showTabs(): void {
  const tabs = [{ id: 'favourites', name: 'Favourites' }, { id: 'popular', name: 'Popular' }, ...STYLES];
  if (added.length) tabs.push({ id: 'added', name: 'Added' });
  $('#styles').replaceChildren(
    ...tabs.map(({ id, name }) => {
      const button = makeButton(name, () => {
        tab = id;
        for (const other of $('#styles').children) other.setAttribute('aria-pressed', String(other === button));
        button.scrollIntoView({ block: 'nearest', inline: 'center' });
        showTiles();
      });
      button.setAttribute('aria-pressed', String(id === tab));
      return button;
    }),
  );
}

function makeTile(film: Film | null, name: string, title: string, onClick: () => void): HTMLButtonElement {
  const tile = makeButton('', onClick);
  tile.title = title;
  const label = document.createElement('span');
  label.textContent = name;
  tile.append(filmPicture(film), label);
  return tile;
}

function showTiles(): void {
  const list = $('#films');
  const items = tiles().map(({ film, look, name }) => {
    const tile = makeTile(film, name, look ? fullName(look) : `${film.brand} ${film.name}`.trim(), () => {
      if (look) void choose(look);
      else if (edit.look?.film !== film) void choose(mainLook(film));
    });
    if (look) tile.dataset.look = look.id;
    else tile.dataset.film = film.id;
    return tile;
  });
  const none = makeTile(null, 'None', 'No look', () => void choose(null));
  none.dataset.film = '';
  const add = makeTile(null, 'Add .cube', 'Add a look from a .cube file', () => $<HTMLInputElement>('#cube-input').click());
  add.querySelector('svg')!.innerHTML =
    '<g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><rect x="14" y="12" width="48" height="48" rx="6" stroke-dasharray="3 4"/><path d="M38 28v16M30 36h16"/></g>';
  list.replaceChildren(none, ...items, add);
  if (tab === 'favourites' && !items.length) {
    const empty = document.createElement('p');
    empty.textContent = 'No favourites yet. Choose a film, then select Favourite.';
    add.before(empty);
  }
  list.scrollTo(0, 0);
  showChosen();
}

/** Marks the chosen film, and shows its variants and its favourite button. */
function showChosen(): void {
  const { look } = edit;
  for (const tile of document.querySelectorAll<HTMLElement>('#films button')) {
    const { film: filmId, look: lookId } = tile.dataset;
    if (filmId === undefined && lookId === undefined) continue; // the Add button
    const on = lookId === undefined ? filmId === (look?.film.id ?? '') : lookId === look?.id;
    tile.setAttribute('aria-pressed', String(on));
    if (on) tile.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  $('#film-options').hidden = !look;
  if (!look) {
    $('#variants').replaceChildren();
    delete $('#variants').dataset.of;
  }
  if (look) {
    const brand = document.createElement('span');
    brand.textContent = look.film.brand;
    $('#film-name').replaceChildren(...(look.film.brand ? [brand, ' '] : []), look.film.name);
    const favourite = $('#favourite');
    favourite.hidden = added.includes(look.film); // a file from the user is not saved, so it cannot be a favourite
    favourite.setAttribute('aria-pressed', String(isFavourite(look.id)));
    const list = $('#variants');
    const { looks } = look.film;
    // Keep the buttons when only the choice changed, so the keyboard focus stays.
    if (list.dataset.of !== look.film.id) {
      list.dataset.of = look.film.id;
      list.replaceChildren(
        ...(looks.length > 1 ? looks : []).map((variant) => {
          const button = makeButton(variant.label, () => void choose(variant));
          button.dataset.variant = variant.id;
          button.setAttribute('aria-label', variant.label.replaceAll('−', 'minus').replaceAll('+', 'plus'));
          return button;
        }),
      );
    }
    for (const button of list.querySelectorAll<HTMLElement>('button')) {
      const on = button.dataset.variant === look.id;
      button.setAttribute('aria-pressed', String(on));
      if (on) button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }
  showFades();
}

/** Fades an edge of a scrolling list only when there is more on that side. */
function showFades(): void {
  for (const row of document.querySelectorAll<HTMLElement>('.row, .panel')) {
    row.toggleAttribute('data-more-left', row.scrollLeft > 1);
    row.toggleAttribute('data-more-right', row.scrollLeft + row.clientWidth < row.scrollWidth - 1);
    row.toggleAttribute('data-more-up', row.scrollTop > 1);
    row.toggleAttribute('data-more-down', row.scrollTop + row.clientHeight < row.scrollHeight - 1);
  }
}

async function open(file: File): Promise<void> {
  const id = ++opening;
  const slow = window.setTimeout(() => say(OPENING), 300);
  try {
    renderer ??= new Renderer(canvas);
    const next = await openPhoto(file, renderer.maxSide);
    if (!choice) await choose(mainLook(POPULAR[0]!));
    if (id !== opening) return next.bitmap.close(); // a newer photo was opened meanwhile
    try {
      renderer.setPhoto(next.bitmap);
    } catch (error) {
      next.bitmap.close();
      if (photo) renderer.setPhoto(photo.bitmap); // keep the previous photo
      throw error;
    }
    const first = !photo;
    photo?.bitmap.close();
    photo = next;
    // Keep the look for the new photo, but not the crop, the adjustments or the export size.
    Object.assign(edit, UNCROPPED, { adjust: { ...NEUTRAL }, side: Number.POSITIVE_INFINITY });
    $('#empty').hidden = true;
    $('#editor').hidden = false;
    $('#name').textContent = next.name;
    zoom = 1;
    steps.start(snapshot());
    showSteps();
    if (first) {
      showTabs();
      showTiles();
    }
    update();
    if (next.reduced) say(`This photo was reduced to ${next.bitmap.width} × ${next.bitmap.height} to fit this device.`);
    else if (message.textContent === OPENING) say('');
  } catch (error) {
    if (id === opening) fail(error);
  } finally {
    clearTimeout(slow);
  }
}

async function addLook(file: File): Promise<void> {
  try {
    const film = await filmFromFile(file);
    added.push(film);
    tab = 'added';
    await choose(mainLook(film));
    showTabs();
    showTiles();
    $(`[data-film="${film.id}"]`).focus();
  } catch (error) {
    fail(error);
  }
}

function take(file: File | undefined): void {
  if (!file) return;
  if (!/\.cube$/i.test(file.name)) void open(file);
  else if (photo) void addLook(file);
  else say('Open a photo first, then add the .cube file.');
}

// The file is made again after each change, so the size on screen is the real size and saving is instant.
let result: Blob | null = null;
let version = 0;
let busy: Promise<void> | null = null;
let exportTimer = 0;

function queueExport(): void {
  version++;
  result = null;
  $('#size').textContent = 'Calculating…';
  clearTimeout(exportTimer);
  exportTimer = window.setTimeout(() => void makeExport().catch(fail), 200);
}

/** Makes the file for the current edit. If the edit changes meanwhile, it makes the file again. */
function makeExport(): Promise<void> {
  busy ??= (async () => {
    try {
      while (!result && photo && renderer) {
        const made = version;
        const { width, height } = outputSize();
        const blob = await encode(renderer.read(develop(), width, height), edit.format, edit.quality);
        if (made === version) result = blob;
      }
      if (result) $('#size').textContent = fileSize(result.size);
    } catch (error) {
      $('#size').textContent = 'No file';
      throw error;
    } finally {
      busy = null;
    }
  })();
  return busy;
}

const fileSize = (bytes: number) =>
  bytes < 1_000_000
    ? `${Math.max(1, Math.round(bytes / 1000)).toLocaleString()}\u00a0KB`
    : `${(bytes / 1_000_000).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}\u00a0MB`;

async function save(): Promise<void> {
  if (!photo) return;
  try {
    clearTimeout(exportTimer);
    if (!result) await makeExport();
    if (!result) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(result);
    link.download = `${photo.name.replace(/\.[^.]+$/, '')}-edited.${edit.format === 'jpeg' ? 'jpg' : 'webp'}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  } catch (error) {
    fail(error);
  }
}

const cropBox = createCropBox({
  frame: $('#crop'),
  get: () => edit.crop,
  shape,
  set: (crop) => {
    edit.crop = crop;
    update();
  },
});

// The start screen shows a few films. They open when a photo is over the page.
$('#rolls').append(
  ...['kodak_portra_400', 'gold-200', 'negative-01', 'fuji_velvia_50', 'kodak_tri-x_400'].map((id) =>
    filmPicture(FILMS.find((film) => film.id === id) ?? null),
  ),
);

// Files: choose, drop or paste.
for (const button of document.querySelectorAll('[data-open]'))
  button.addEventListener('click', () => $<HTMLInputElement>('#photo-input').click());
for (const id of ['#photo-input', '#cube-input']) {
  const input = $<HTMLInputElement>(id);
  input.addEventListener('change', () => {
    take(input.files?.[0]);
    input.value = '';
  });
}
let dragDepth = 0;
const drag = (depth: number) => {
  dragDepth = depth;
  document.body.classList.toggle('dragging', depth > 0);
};
addEventListener('dragenter', () => drag(dragDepth + 1));
addEventListener('dragleave', () => drag(Math.max(0, dragDepth - 1)));
addEventListener('dragover', (event) => event.preventDefault());
addEventListener('drop', (event) => {
  event.preventDefault();
  drag(0);
  take(event.dataTransfer?.files[0]);
});
addEventListener('paste', (event) => take(event.clipboardData?.files[0]));

// Controls.
for (const button of document.querySelectorAll<HTMLElement>('[data-mode]'))
  button.addEventListener('click', () => {
    mode = button.dataset.mode as Mode;
    if (mode === 'crop') zoom = 1;
    update();
    showFades();
  });
for (const button of document.querySelectorAll<HTMLElement>('[data-ratio]'))
  button.addEventListener('click', () => {
    edit.ratio = button.dataset.ratio!;
    edit.swapped = false;
    const fixed = shape();
    if (fixed) edit.crop = fitCrop(fixed, edit.crop);
    update();
  });
for (const button of document.querySelectorAll<HTMLElement>('[data-format]'))
  button.addEventListener('click', () => {
    edit.format = button.dataset.format as Format;
    update();
  });
const setAdjust = (id: Adjustment, value: number) => {
  edit.adjust[id] = value;
  update();
};
for (const [id] of ADJUSTMENTS) {
  const input = $<HTMLInputElement>(`#${id}`);
  input.addEventListener('input', () => setAdjust(id, Number(input.value)));
  input.closest('label')!.addEventListener('dblclick', () => setAdjust(id, 0));
}
$('#reset-adjust').addEventListener('click', () => {
  edit.adjust = { ...NEUTRAL };
  update();
  $(`#${ADJUSTMENTS[0][0]}`).focus(); // the Reset button is now hidden
});
$('#favourite').addEventListener('click', () => {
  if (!edit.look) return;
  if (!toggleFavourite(edit.look.id)) say('This browser does not let the page save favourites. They last until you close the page.');
  if (tab === 'favourites') showTiles();
  else showChosen();
});
$('#swap').addEventListener('click', () => {
  edit.swapped = !edit.swapped;
  edit.crop = fitCrop(shape()!, edit.crop);
  update();
});
$('#flip').addEventListener('click', () => {
  // The result is the exact mirror image of what was on screen.
  Object.assign(edit, { flipped: !edit.flipped, angle: -edit.angle || 0, crop: flipCrop(edit.crop) });
  update();
});
$('#rotate').addEventListener('click', () => {
  edit.turns = (edit.turns + (edit.flipped ? 3 : 1)) % 4; // the turns come before the flip
  edit.crop = turnCrop(edit.crop);
  const fixed = shape();
  if (fixed) edit.crop = fitCrop(fixed, edit.crop);
  update();
});
$('#reset').addEventListener('click', () => {
  Object.assign(edit, UNCROPPED);
  update();
  $('[data-ratio="free"]').focus(); // the Reset button is now hidden
});
for (const id of SLIDERS)
  $<HTMLInputElement>(`#${id}`).addEventListener('input', (event) => {
    const input = event.target as HTMLInputElement;
    edit[id] = id === 'side' && input.value === input.max ? Number.POSITIVE_INFINITY : Number(input.value);
    update();
  });

for (const input of document.querySelectorAll<HTMLInputElement>('input[type=range]')) easySlider(input);

const compare = $('#compare');
const setCompare = (on: boolean) => {
  if (on === comparing) return;
  comparing = on;
  compare.setAttribute('aria-pressed', String(on));
  $('#original').hidden = !on;
  redraw();
};
compare.addEventListener('pointerdown', () => setCompare(true));
for (const type of ['pointerup', 'pointerleave', 'pointercancel', 'blur', 'keyup'])
  compare.addEventListener(type, () => setCompare(false));
compare.addEventListener('keydown', (event) => {
  if (event.key === ' ' || event.key === 'Enter') {
    event.preventDefault();
    setCompare(true);
  }
});
compare.addEventListener('contextmenu', (event) => event.preventDefault());
// Holding the photo does the same as the button. In the Crop tool, the crop box covers the photo and gets the events.
photoGestures(canvas, {
  zoomed: () => zoom > 1,
  hold: setCompare,
  toggle: toggleZoom,
  pan,
  scale: (by, at) => setZoom(zoom * by, at),
});
$('#zoom').addEventListener('click', () => toggleZoom());
canvas.addEventListener('contextmenu', (event) => {
  if (comparing) event.preventDefault(); // a long press on a phone
});

// Undo, redo and the keyboard.
$('#undo').addEventListener('click', () => step(-1));
$('#redo').addEventListener('click', () => step(1));
addEventListener('pointerdown', () => { pressed = true; }, true);
for (const type of ['pointerup', 'pointercancel'])
  addEventListener(type, () => {
    pressed = false;
    if (photo) queueStep();
  }, true);

const mac = /Mac|iPhone|iPad/.test(navigator.platform);
$('#keys').textContent = `C A L E tools · R rotate · F flip · Z zoom · hold B original · ${mac ? '⌘Z' : 'Ctrl+Z'} undo`;
const clicks = (selector: string) => () => $(selector).click();
const KEYS: Record<string, () => void> = {
  c: clicks('[data-mode="crop"]'),
  a: clicks('[data-mode="adjust"]'),
  l: clicks('[data-mode="look"]'),
  e: clicks('[data-mode="export"]'),
  r: clicks('#rotate'),
  f: clicks('#flip'),
  b: () => setCompare(true),
  z: () => toggleZoom(),
};
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 80], ArrowDown: [0, -80] };
addEventListener('keydown', (event) => {
  if (!photo || event.altKey) return;
  const arrow = ARROWS[event.key];
  if (arrow) {
    // A slider uses the arrow keys itself.
    if (zoom === 1 || event.target instanceof HTMLInputElement) return;
    event.preventDefault();
    pan(...arrow);
    return;
  }
  const key = event.key.toLowerCase();
  if (event.metaKey || event.ctrlKey) {
    if (key !== 'z' && !(key === 'y' && event.ctrlKey)) return;
    event.preventDefault();
    step(key === 'y' || event.shiftKey ? 1 : -1);
  } else if (!event.repeat) KEYS[key]?.();
});
addEventListener('keyup', (event) => {
  if (event.key.toLowerCase() === 'b') setCompare(false);
});
addEventListener('blur', () => setCompare(false));

$('#save').addEventListener('click', () => void save());
new ResizeObserver(redraw).observe(stage);
for (const row of document.querySelectorAll<HTMLElement>('.row, .panel')) {
  new ResizeObserver(showFades).observe(row);
  // A normal mouse wheel only moves vertically, so use it to scroll the row sideways.
  row.addEventListener(
    'wheel',
    (event) => {
      if (event.ctrlKey || event.deltaX || row.scrollWidth <= row.clientWidth) return;
      event.preventDefault();
      row.scrollLeft += event.deltaMode ? event.deltaY * 32 : event.deltaY;
    },
    { passive: false },
  );
  row.addEventListener('scroll', showFades, { passive: true });
}

// The browser can take the graphics context away, for example when a phone is low on memory.
canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  say('The preview stopped. It will come back in a moment.');
});
canvas.addEventListener('webglcontextrestored', () => {
  try {
    renderer = new Renderer(canvas);
    if (photo) renderer.setPhoto(photo.bitmap);
    update();
    say('');
  } catch (error) {
    fail(error);
  }
});

workOffline();

/** Written by scripts/import-film-luts.ts. */
export interface PackedFilm {
  id: string;
  name: string;
  brand: string;
  mono: boolean;
  grain: number;
  halation: number;
  /** `index` is the position in the pack of the style. */
  variants: { id: string; label: string; index: number }[];
}

export interface Catalogue {
  size: number;
  styles: { id: string; name: string; films: PackedFilm[] }[];
}

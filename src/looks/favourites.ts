const KEY = 'photo-editor.favourites';

function read(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : [];
  } catch {
    return []; // private mode, or broken data
  }
}

let ids = read();

/** Look ids, newest first. */
export const favourites = (): readonly string[] => ids;
export const isFavourite = (id: string): boolean => ids.includes(id);

/** Returns false when the browser does not allow the page to save. The favourite then lasts until the page closes. */
export function toggleFavourite(id: string): boolean {
  ids = isFavourite(id) ? ids.filter((other) => other !== id) : [id, ...ids];
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
    return true;
  } catch {
    return false;
  }
}

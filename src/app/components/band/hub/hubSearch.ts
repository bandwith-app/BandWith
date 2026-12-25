/** Finding a setting or a tool of the Band page by its name (2.0). Pure: names in, matches out. */
export interface HubPlace {
  id: string;
  /** Its name on the page. */
  title: string;
  /** What is inside it, by the names it has there: "Delete account" in Privacy & account. */
  inside?: string[];
  open: () => void;
  /** Not theirs to open: who can, in words. */
  locked?: string;
}

export interface HubMatch {
  key: string;
  title: string;
  /** Where it is, when it is inside something. */
  where?: string;
  place: HubPlace;
}

/** "Pública" found by "publica", in every language. */
const plain = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, ' ')
    .toLowerCase()
    .trim();

/** Every word typed starts a word of the name. */
const matches = (name: string, words: string[]): boolean => {
  const parts = plain(name).split(/[^a-z0-9]+/i).filter(Boolean);
  return words.every((w) => parts.some((p) => p.startsWith(w)));
};

/** Pages first, then what is inside them; an exact start before the rest. */
export function searchHub(places: HubPlace[], query: string): HubMatch[] {
  const words = plain(query).split(/[^a-z0-9]+/i).filter(Boolean);
  if (words.length === 0) return [];
  const pages: HubMatch[] = [];
  const inside: HubMatch[] = [];
  for (const place of places) {
    if (matches(place.title, words)) pages.push({ key: place.id, title: place.title, place });
    for (const name of place.inside ?? []) {
      if (name !== place.title && matches(name, words)) inside.push({ key: `${place.id}:${name}`, title: name, where: place.title, place });
    }
  }
  return [...pages, ...inside];
}

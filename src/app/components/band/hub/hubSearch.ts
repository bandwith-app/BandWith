/** Finding a setting or a tool of the Band page by its name (2.0). Pure: names in, matches out. */
/** A name, or a name with the other words people use for it. */
export type HubInside = string | { title: string; words: string };

export interface HubPlace {
  id: string;
  /** Its name on the page. */
  title: string;
  /** What is inside it, by the names it has there: "Delete account" in Privacy & account. */
  inside?: HubInside[];
  /** Other words people use for it: "dark" finds Appearance. */
  words?: string;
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

const split = (s: string): string[] => plain(s).split(/[^a-z0-9]+/i).filter(Boolean);

/** Every word typed starts a word of the text. */
const matches = (text: string, words: string[]): boolean => {
  const parts = split(text);
  return words.every((w) => parts.some((p) => p.startsWith(w)));
};

/** Pages first, then what is inside them, then what is known by another word; locked ones last. */
function find(places: HubPlace[], words: string[]): HubMatch[] {
  const pages: HubMatch[] = [];
  const inside: HubMatch[] = [];
  const byWord: HubMatch[] = [];
  for (const place of places) {
    const page: HubMatch = { key: place.id, title: place.title, place };
    if (matches(place.title, words)) pages.push(page);
    else if (place.words && matches(`${place.title} ${place.words}`, words)) byWord.push(page);
    for (const item of place.inside ?? []) {
      const { title, words: also } = typeof item === 'string' ? { title: item, words: '' } : item;
      if (title === place.title) continue;
      const match: HubMatch = { key: `${place.id}:${title}`, title, where: place.title, place };
      if (matches(title, words)) inside.push(match);
      else if (also && matches(`${title} ${also}`, words)) byWord.push(match);
    }
  }
  const all = [...pages, ...inside, ...byWord];
  // What they can open first; what is somebody else's after it.
  return [...all.filter((m) => !m.place.locked), ...all.filter((m) => m.place.locked)];
}

/** By every word typed; a whole sentence ("how do I change my password") by the word that says most. */
export function searchHub(places: HubPlace[], query: string): HubMatch[] {
  const words = split(query);
  if (words.length === 0) return [];
  const all = find(places, words);
  if (all.length > 0 || words.length < 3) return all;
  for (const w of words.filter((x) => x.length > 3).sort((a, b) => b.length - a.length)) {
    const some = find(places, [w]);
    if (some.length > 0) return some;
  }
  return [];
}

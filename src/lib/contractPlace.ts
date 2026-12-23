/** The app's own "When and where: {details}." in each of its languages (a test keeps it equal to the locales). */
export const PLACE_LINE = { en: 'When and where: ', it: 'Quando e dove: ', es: 'Cuándo y dónde: ', de: 'Wann und wo: ', fr: 'Quand et où : ', pt: 'Quando e onde: ' } as const;

const details = (paragraph: string): string | null => {
  const line = paragraph.replace(/[\u00a0\u202f]/g, ' ').trim();
  const start = Object.values(PLACE_LINE).find((p) => line.startsWith(p));
  return start ? line.slice(start.length).replace(/\.$/, '') : null;
};

/** What that line says; null when the text has none. */
export const placeIn = (text: string): string | null => {
  for (const paragraph of text.split('\n')) {
    const found = details(paragraph);
    if (found !== null) return found;
  }
  return null;
};

/** A text that starts with that line: what it says, and the rest of the text. */
export const splitPlace = (text: string): { details: string; rest: string } | null => {
  const [first, ...rest] = text.trim().split('\n');
  const found = details(first);
  return found === null ? null : { details: found, rest: rest.join('\n').trim() };
};

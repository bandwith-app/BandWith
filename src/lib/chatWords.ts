/**
 * The words that can't be sent in a chat (App Store guideline 1.2): slurs
 * nobody can take for something else, in the app's six languages, as whole
 * words, whatever the case and the accents. The server refuses the same ones
 * (bw_blocked_words, migration 314; the test compares the two lists), so an
 * older app can't go round it.
 *
 * Left out on purpose, as they are also something else a band may write:
 * names and surnames (Kike, Dyke, Coon, Neger, Boiola, Ricchioni, Viado,
 * Pakis), places and shops (Terroni), instruments and music (bamboula,
 * fagott, crioulo, Zigeunerlieder), French "retard" and "pédale", "negro" (a
 * color in Spanish and Portuguese), "finocchio", "tapette", "chink", "spic",
 * "fag", rap titles; "maricon" alone (Maricon is a first name), "paneleiro" (a
 * kitchen cabinet in Brazil), "muso giallo" (the nose of a yellow van), "negro de
 * mierda" and "preto de merda" (a color), "macaco de merda" (a car jack), "sale
 * arabe" (rooms, in Italian), "Kanake" (also a people).
 */
export const BLOCKED_WORDS: readonly string[] = [
  // English
  'nigger', 'niggers', 'sandnigger', 'sandniggers', 'faggot', 'faggots',
  'wetback', 'wetbacks', 'towelhead', 'towelheads', 'raghead', 'ragheads',
  'gooks', 'jigaboo', 'jigaboos', 'shemale', 'shemales', 'porch monkey',
  'porch monkeys',
  // Italian
  'frocio', 'froci', 'ricchione', 'culattone', 'culattoni', 'sporco negro',
  'sporca negra', 'sporchi negri', 'negro di merda', 'negra di merda', 'negri di merda',
  'ebreo di merda', 'ebrei di merda', 'zingaro di merda', 'zingari di merda', 'terrone di merda',
  'terroni di merda',
  // Spanish
  'maricones', 'puto maricon', 'maricon de mierda', 'sudaca', 'sudacas', 'negrata', 'negratas',
  'moro de mierda', 'moros de mierda', 'judio de mierda',
  'judios de mierda', 'gitano de mierda', 'gitanos de mierda',
  // French
  'bougnoule', 'bougnoules', 'youpins', 'youpine', 'youpines', 'tarlouze',
  'tarlouzes', 'tafiole', 'tafioles', 'gouine', 'gouines', 'chinetoque',
  'chinetoques', 'niakoue', 'niakoues', 'sales arabes', 'sale juif',
  'sale juive', 'sales juifs', 'sale negre', 'sales negres', 'sale pede', 'sales pedes',
  // German
  'schwuchtel', 'schwuchteln', 'judensau', 'drecksjude',
  'drecksjuden', 'drecksneger', 'schlitzauge', 'schlitzaugen', 'untermensch', 'untermenschen',
  // Portuguese
  'viados', 'boiolas', 'travecos',
  'judeu de merda', 'judeus de merda',
  'cigano de merda', 'ciganos de merda',
];

// A letter or a digit: anything else ends a word (the same class as the server's).
const LETTER = 'a-z0-9\\u00c0-\\u024f\\u0370-\\u1fff\\u3040-\\ud7ff';
const PATTERN = new RegExp(`(^|[^${LETTER}])(${BLOCKED_WORDS.join('|').replace(/ /g, '\\s+')})($|[^${LETTER}])`);

/** True when the text has a word that can't be sent. */
export function hasBlockedWord(text: string | null | undefined): boolean {
  if (!text) return false;
  return PATTERN.test(text.normalize('NFKD').replace(/[\u0300-\u036f\u00ad\u200b-\u200d\u2060\ufeff]/g, '').toLowerCase());
}

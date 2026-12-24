/** What the free tools (ui/plotMaker/, ui/setlistMaker/, ui/paper/) all do with words. */
export type Say = (english: string) => string;
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * A sentence of the page around something the visitor wrote. The sentence is
 * translated with a mark in its place, and the words go in afterwards as they
 * are: a song called "Blank" is never read out as "Vuota".
 */
const MARK = '\uE000';
export const about = (say: Say, sentence: (it: string) => string, words: string) => say(sentence(MARK)).replace(MARK, () => words);

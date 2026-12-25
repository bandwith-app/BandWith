/**
 * The elements of a MusicXML text, found in one pass from its first character to its last. A score comes from
 * people: a pattern that looks for "<barline … </barline>" starts over at every tag that never closes, and a
 * broken or crafted file could stop the page (CodeQL, Dec 25). Here every character is read a fixed number of times.
 */
export interface Tag {
  name: string;
  from: number;
  to: number;
  /** "<measure number="1">" */
  open: string;
  /** What is between its two tags. */
  inner: string;
  /** All of it, tags included. */
  text: string;
}
const TAG = /<(\/?)([A-Za-z][\w-]*)((?:[\s/][^<>]*)?)>/g;

/** The elements with one of these names, in order; not the ones inside another found. One that never closes isn't one. */
export function tagsOf(xml: string, ...names: string[]): Tag[] {
  const out: Tag[] = [];
  const add = (name: string, from: number, open: string, end: number, to: number) => out.push({ name, from, to, open, inner: xml.slice(from + open.length, end), text: xml.slice(from, to) });
  let at: { name: string; from: number; open: string } | null = null;
  for (const m of xml.matchAll(TAG)) {
    const [all, close, name, rest] = m;
    const i = m.index!;
    if (at) {
      if (!close || name !== at.name) continue;
      add(name, at.from, at.open, i, i + all.length);
      at = null;
    } else if (!close && names.includes(name)) {
      if (rest.endsWith('/')) add(name, i, all, i + all.length, i + all.length);
      else at = { name, from: i, open: all };
    }
  }
  return out;
}

/** The same text with something else in the place of some of its elements. */
export function putFor(xml: string, tags: Tag[], to: (tag: Tag, i: number) => string): string {
  let out = '';
  let at = 0;
  tags.forEach((tag, i) => {
    out += xml.slice(at, tag.from) + to(tag, i);
    at = tag.to;
  });
  return out + xml.slice(at);
}
export const without = (xml: string, ...names: string[]): string => putFor(xml, tagsOf(xml, ...names), () => '');

/** A road sign written as words: the chart says it better. */
const ROAD_WORDS = /<words[^<>]*>\s*(?:d\.? ?[cs]\.?|da capo|dal segno|fine|to coda)/i;
/** The directions left are the ones the chart doesn't have (dynamics, tempo). `also`: signs that go too. */
export const withoutRoad = (xml: string, ...also: string[]): string =>
  putFor(xml, tagsOf(xml, 'direction'), (d) => (tagsOf(d.inner, 'rehearsal', 'segno', 'coda', ...also).length || ROAD_WORDS.test(d.text) ? '' : d.text));

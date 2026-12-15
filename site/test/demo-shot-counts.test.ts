/**
 * The numbers the site and the Academy write next to a capture of the demo are
 * the demo's own (owner's rule 12-13: the site and the Academy tell what BandWith
 * shows now). They are read from the demo seed (src/lib/demo/seed.ts), so a
 * song added to the demo (#589, 12-14: Rooftop went from 10 to 11 songs) turns
 * this red until the text follows.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'fs';
import path from 'path';
import { buildSeed } from '../../src/lib/demo/seed';
import { PAGES } from '../src/content/pages';
import { FRAGMENTS } from '../src/content/fragments';

type Row = Record<string, unknown>;
const seed = buildSeed() as unknown as Record<string, Row[]>;
const rooftop = seed.setlists.find((s) => s.name === 'Rooftop set')!;
/** Rooftop Session, the gig the Academy and the site capture, plays the Rooftop set. */
const setSize = Number(rooftop.song_count);
const ready = seed.songs.filter((s) => s.status === 'ready').length;

const step = (shot: string) =>
  Object.values(PAGES).flatMap((p) => p.flow?.steps ?? []).find((s) => s.shot === shot)!;

// The songs page's flow badges aren't drawn by today's feature renderer (featurePage.ts):
// kept true anyway, since the content is what a renderer will read.
describe('the site’s words next to the demo’s captures', () => {
  it('the setlist editor’s badge counts the Rooftop set', () => {
    expect(step('music-setlist-editor').badge).toBe(`${setSize} songs`);
  });

  it('the repertoire’s badge counts the demo’s ready songs', () => {
    expect(step('music-repertoire').badge).toBe(`${ready} ready`);
  });

  it('the stage manager’s card and its alt count every song of the set', () => {
    const f = FRAGMENTS['stage-manager'];
    expect(f.alt).toContain(`audio ready for ${setSize} of ${setSize} songs`);
    expect(f.html).toContain(`Audio ready ${setSize}/${setSize}`);
  });
});

describe('the Academy’s stage manager example, in every language', () => {
  const root = path.resolve(__dirname, '../../academy/content');
  const files = ['music.ts', ...readdirSync(path.join(root, 'i18n')).map((lang) => path.join('i18n', lang, 'music.ts'))];

  it.each(files)('%s: the audio counters count the Rooftop set', (file) => {
    const text = readFileSync(path.join(root, file), 'utf8');
    // The article's two examples, each on its own: "**Audio on this device** … (for example
    // 3/11)" (some songs on this phone) and "**Audio ready** … (for example 11/11)" (all of them).
    const examples = [...text.matchAll(/\*\*[^*\n]*udio[^*\n]*\*\*[^\n]{0,80}?\b(\d+)\/(\d+)\b/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(examples, 'a partial and a full example').toHaveLength(2);
    expect(examples.map(([, of]) => of)).toEqual([setSize, setSize]);
    expect(examples.filter(([n]) => n < setSize), 'one partial').toHaveLength(1);
    expect(examples.filter(([n]) => n === setSize), 'one full').toHaveLength(1);
  });

  it('the capture recipe waits for every song of the set', () => {
    const text = readFileSync(path.join(root, 'music.ts'), 'utf8');
    expect([...text.matchAll(/Audio ready (\d+)\\?\/(\d+)/g)].map((m) => `${m[1]}/${m[2]}`)).toEqual([`${setSize}/${setSize}`]);
  });

  it.each(files)('%s: the push example names the Rooftop set’s songs', (file) => {
    const text = readFileSync(path.join(root, file), 'utf8');
    const m = [...text.matchAll(/The Loft, Brooklyn(?: herunter)? \((\d+) /g)].map((x) => Number(x[1]));
    expect(m).toEqual([setSize]);
  });
});

describe('the handbook (PDF) and the it/es site say the same numbers', () => {
  const hb = path.resolve(__dirname, '../../docs/handbook');
  it.each(readdirSync(hb).filter((d) => existsSync(path.join(hb, d, 'ch-music.html'))))('%s handbook: the audio examples', (lang) => {
    const text = readFileSync(path.join(hb, lang, 'ch-music.html'), 'utf8');
    const ex = [...text.matchAll(/Audio [a-z ]+<\/b>[^\n]{0,160}?\b(\d+)\/(\d+)\)/g)].map((x) => [Number(x[1]), Number(x[2])]);
    expect(ex).toHaveLength(2);
    expect(ex.map(([, of]) => of)).toEqual([setSize, setSize]);
    expect(ex.filter(([n]) => n === setSize)).toHaveLength(1);
  });

  it.each(['it', 'es'])('%s dictionary: the stage manager card’s values carry the count', (lang) => {
    const dict = JSON.parse(readFileSync(path.resolve(__dirname, `../src/i18n/dict/${lang}.json`), 'utf8')) as Record<string, string>;
    const f = FRAGMENTS['stage-manager'];
    const alt = dict[f.alt];
    expect(alt, 'alt translated').toBeTruthy();
    expect(alt).toMatch(new RegExp(`\\b${setSize}\\b[^\\d]+\\b${setSize}\\b`));
    const card = Object.entries(dict).find(([k]) => k === `Audio ready ${setSize}/${setSize}`);
    expect(card?.[1]).toContain(`${setSize}/${setSize}`);
  });
});

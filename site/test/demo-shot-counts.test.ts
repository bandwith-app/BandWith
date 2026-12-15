/**
 * The numbers the site and the Academy write next to a capture of the demo are
 * the demo's own (owner's rule 12-13: the site and the Academy tell what BandWith
 * shows now). They are read from the demo seed (src/lib/demo/seed.ts), so a
 * song added to the demo (#589, 12-14: Rooftop went from 10 to 11 songs) turns
 * this red until the text follows.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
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
    // "**Audio on this device** … (for example 3/10)", "**Audio pronto** … (per esempio 10/10)",
    // and the capture recipe's "Audio ready 10/10".
    const counts = [
      ...text.matchAll(/\*\*[^*\n]*udio[^*\n]*\*\*[^\n]{0,80}?\b(\d+)\/(\d+)\b/g),
      ...text.matchAll(/Audio ready (\d+)\\?\/(\d+)/g),
    ].map((m) => [Number(m[1]), Number(m[2])]);
    expect(counts.length, 'the examples are there').toBeGreaterThan(1);
    for (const [, of] of counts) expect(of, 'songs in the set').toBe(setSize);
    expect(counts.some(([n]) => n === setSize), 'Audio ready counts every song').toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { keepVoiceParts, stripVoiceMarkers, voicesLost } from '../voiceParts';

// Plain text boxes (song form, a member's correction, the review) show the
// lyrics without the {bv}…{/bv} markers; the parts stay with their lines.
// Made-up lyrics (New York).
// The server keeps the band's voices by the same rule (327): one list of cases for both. (Read through a variable: the app has no Node types.)
const NODE_FS = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (path: string, encoding: string) => string };
const shared = JSON.parse(readFileSync('supabase/tests/fixtures/voice-lines.json', 'utf8')) as { cases: { name: string; band: string; text: string; kept: string }[] };

const SONG = ['# Chorus', '[C]Paper boats on the [G]river', '{bv}(ooh, [Am]yeah){/bv}', 'Lead and {v2}high{/v2}', '{all}All the way home{/all}', '# Verse 2', '{bv}(ooh, [Am]yeah){/bv}'].join('\n');
const shown = stripVoiceMarkers(SONG);

const edit = (fn: (lines: string[]) => void) => {
  const lines = shown.split('\n');
  fn(lines);
  return lines.join('\n');
};

describe('keepVoiceParts', () => {
  it('gives back the marked lyrics when nothing changed', () => {
    expect(shown).not.toMatch(/\{\/?(bv|v2|all|sp)\}/);
    expect(keepVoiceParts(SONG, shown)).toBe(SONG);
  });

  it('keeps every part when a lead line changes', () => {
    const out = keepVoiceParts(SONG, edit((l) => (l[1] = '[C]Paper boats on the [G]Hudson')));
    expect(out.split('\n')).toEqual(SONG.split('\n').map((x, i) => (i === 1 ? '[C]Paper boats on the [G]Hudson' : x)));
  });

  it('keeps the part of a line whose words are fixed', () => {
    const out = keepVoiceParts(SONG, edit((l) => (l[4] = 'All the way back home')));
    expect(out.split('\n')[4]).toBe('{all}All the way back home{/all}');
  });

  it('keeps the parts when lines are added or removed around them', () => {
    const added = keepVoiceParts(SONG, edit((l) => l.splice(2, 0, 'A new lead line')));
    expect(added.split('\n').slice(2, 4)).toEqual(['A new lead line', '{bv}(ooh, [Am]yeah){/bv}']);
    const removed = keepVoiceParts(SONG, edit((l) => l.splice(1, 1)));
    expect(removed.split('\n')).toEqual(SONG.split('\n').filter((_, i) => i !== 1));
  });

  it('a backing line split in two stays backing on both halves', () => {
    const out = keepVoiceParts(SONG, edit((l) => l.splice(4, 1, 'All the way', 'home')));
    expect(out.split('\n').slice(4, 6)).toEqual(['{all}All the way{/all}', '{all}home{/all}']);
  });

  it('never changes what was typed (spaces, chords), so the cursor stays put', () => {
    for (const typed of ['All the way ', '  [D]All the  way', 'All the way [G]']) {
      const out = keepVoiceParts(SONG, edit((l) => (l[4] = typed)));
      expect(stripVoiceMarkers(out).split('\n')[4]).toBe(typed);
      expect(out.split('\n')[4]).toContain('{all}');
    }
  });

  it('keeps markers typed by hand', () => {
    expect(keepVoiceParts(SONG, edit((l) => (l[1] = '{sp}Count it{/sp}'))).split('\n')[1]).toBe('{sp}Count it{/sp}');
  });

  it('works from empty lyrics', () => {
    expect(keepVoiceParts(null, 'Just words')).toBe('Just words');
    expect(keepVoiceParts(SONG, '')).toBe('');
  });

  it.each(shared.cases)('as the server: $name', ({ band, text, kept }) => expect(keepVoiceParts(band, text)).toBe(kept));
  it('as the server: 300 random texts, repeated and moved lines, voices left open', () => {
    const random = JSON.parse(readFileSync('supabase/tests/fixtures/voice-lines-random.json', 'utf8')) as [string, string, string][];
    expect(random).toHaveLength(300);
    for (const [band, text, kept] of random) expect(keepVoiceParts(band, text)).toBe(kept);
  });

  it.each([
    ['a few words marked on a line that changed', 'One\nPaper {bv}(ooh){/bv} boats\n{v2}Hey{/v2}', 'One\nPaper (ooh) ships\nHo', 1],
    ['a whole line changed keeps its voice', '{bv}Ooh{/bv}\nTwo', 'Aah\nTwo', 0],
    ['moved, or taken away: nothing changes', 'One\nPaper {bv}(ooh){/bv} boats\n{v2}Hey{/v2}\nFour', 'Paper (ooh) boats\nOne\nFour', 0],
    ['lines changed and one more: no place to tell by', '{bv}Ooh{/bv}\n{v2}Hey{/v2}', 'Aah\nHo\nNew', 2],
    ['nobody marked', 'One', 'Two', 0],
  ])('who sings changes on: %s', (_n, band, text, lines) => expect(voicesLost(band, text)).toBe(lines));
});

import { describe, expect, it } from 'vitest';
import { changedParts, changesFor, linkState, newsFrom, pickParts, type SongFields } from '../versions';

const base: SongFields = { title: 'Harbor Lights', artist: 'Nora Whitfield', lyrics: 'One line\nTwo lines', key: 'G', bpm: 88, notes: null };

describe('what differs between two versions', () => {
  it('compares by part, and empty is empty', () => {
    expect(changedParts(base, { ...base, notes: '', bpm: 92 })).toEqual(['tempo']);
    expect(changedParts(base, { ...base, title: 'Harbor Light', key: 'A' })).toEqual(['name', 'key']);
  });
  it('ignores line endings and trailing spaces in the words', () => {
    expect(changedParts(base, { ...base, lyrics: 'One line  \r\nTwo lines\n' })).toEqual([]);
  });
  it('reads the same chart whatever the order of its keys', () => {
    const a = { chord_chart: { key: 'G', time: '4/4' } } as unknown as SongFields;
    const b = { chord_chart: { time: '4/4', key: 'G' } } as unknown as SongFields;
    expect(changedParts(a, b)).toEqual([]);
  });
});

/* The database compares versions too (326): one list of cases for both, my_songs_links.pglite.mjs runs it there. */
const NODE_FS = 'node:fs'; // a variable: the app's tsconfig has no Node types
const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (path: string, encoding: string) => string };
const shared = JSON.parse(readFileSync('supabase/tests/fixtures/song-parts.json', 'utf8')) as { from: SongFields; changed: { name: string; to: SongFields; parts: string[] }[] };
it.each(shared.changed.map((c) => [c.name, c] as const))('as the database: %s', (_, c) => {
  expect(changedParts(shared.from, { ...shared.from, ...c.to })).toEqual(c.parts);
});

describe('mine, the band’s, and the song both started from', () => {
  it('mine changed alone: no clash', () => {
    expect(changesFor(base, { ...base, key: 'A' }, base)).toEqual([{ part: 'key', clash: false }]);
  });
  it('both changed the same part to different things: a clash', () => {
    expect(changesFor(base, { ...base, bpm: 92 }, { ...base, bpm: 90 })).toEqual([{ part: 'tempo', clash: true }]);
  });
  it('both made the same change: nothing to propose', () => {
    expect(changesFor(base, { ...base, bpm: 92 }, { ...base, bpm: 92 })).toEqual([]);
  });
  it('only the band changed: news, never something of mine to undo it with', () => {
    const now = { ...base, key: 'A' };
    expect(changesFor(base, base, now)).toEqual([]);
    expect(newsFrom(base, base, now)).toEqual([{ part: 'key', clash: false }]);
  });
  it('writes only the picked parts, and clears what is empty', () => {
    expect(pickParts({ ...base, key: 'A' }, ['key', 'note'])).toEqual({ key: 'A', notes: null });
  });
});

describe('where my song stands with a band', () => {
  const at = (x: Partial<Parameters<typeof linkState>[0]>) => linkState({ member: true, song: base, base, mine: base, ...x });
  const mine = { ...base, key: 'A' };
  it.each([
    ['same', {}],
    ['mine', { mine }],
    ['waiting', { mine, proposal: { status: 'pending' as const } }],
    ['declined', { mine, proposal: { status: 'rejected' as const } }],
    ['accepted', { mine, base: mine, song: mine, proposal: { status: 'accepted' as const } }],
    ['mine', { mine, proposal: { status: 'withdrawn' as const } }],
    ['news', { song: { ...base, bpm: 90 } }],
    ['gone', { song: null }],
    ['refused', { song: null, proposal: { kind: 'new_song' as const, status: 'rejected' as const } }],
    ['gone', { song: null, proposal: { kind: 'version' as const, status: 'rejected' as const } }],
    ['left', { member: false, song: null, proposal: { status: 'pending' as const } }],
  ])('%s', (want, facts) => {
    expect(at(facts)).toBe(want);
  });
  it('accepted, then changed again: mine once more', () => {
    expect(at({ base: mine, song: mine, mine: { ...mine, bpm: 92 }, proposal: { status: 'accepted' } })).toBe('mine');
  });
});

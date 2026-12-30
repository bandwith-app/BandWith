import { describe, expect, it } from 'vitest';
import { addBlock, addSongsToSet, moveSet, moveSongToSet, setNamesBySong } from '../setBlocks';
import { cleanSetName, groupSets, headShown, inPlay, marksFields, setLabel, withSetMarks } from '../setMarks';

const t = (k: string, v?: Record<string, string | number>) => k.replace(/\{(\w+)\}/g, (_, x) => String(v?.[x]));
const song = (id: string) => ({ uid: id, songId: id });
type B = { uid: string; songs: ReturnType<typeof song>[]; name?: string; spare?: boolean };
const blocks = (): B[] => [{ uid: 'a', songs: [song('1')], name: 'Warm-up' }, { uid: 'b', songs: [song('2')] }, { uid: 's', songs: [song('3')], spare: true }];
const uids = (l: { uid: string }[]) => l.map((x) => x.uid).join();

describe('set names and spares', () => {
  it('calls a set by its name, else by its number; the spares by their own', () => {
    expect(blocks().map((_, i) => setLabel(blocks(), i, t))).toEqual(['Warm-up', 'Set 2', 'Spares']);
  });

  it('shows a head for two sets, a named one, or spares', () => {
    expect(headShown([{}])).toBe(false);
    expect(headShown([{ name: 'Warm-up' }])).toBe(true);
    expect(headShown([{ spare: true }])).toBe(true);
    expect(headShown([{}, {}])).toBe(true);
  });

  it('cuts a name to 40 letters; empty is none', () => {
    expect(cleanSetName('   ')).toBeUndefined();
    expect(cleanSetName(` ${'x'.repeat(50)}`)).toHaveLength(40);
  });

  it('keeps the spares last: a new set goes before them, none moves past them', () => {
    expect(uids(addBlock(blocks(), { uid: 'n', songs: [] }))).toBe('a,b,n,s');
    expect(uids(moveSongToSet<any, B>(blocks(), '1', null, () => ({ uid: 'n', songs: [] })))).toBe('a,b,n,s');
    expect(uids(moveSet(blocks(), 'b', 1))).toBe('a,b,s');
    expect(uids(moveSet(blocks(), 's', -1))).toBe('a,b,s');
  });

  it('adds songs to a set, never to the spares when none is asked for', () => {
    const only: B[] = [{ uid: 's', songs: [song('3')], spare: true }];
    const next = addSongsToSet<any, B>(only, null, [song('4')], () => ({ uid: 'n', songs: [] }));
    expect(uids(next)).toBe('n,s');
    expect(next[0].songs.map((x) => x.uid)).toEqual(['4']);
  });

  it('tells the picker where a song already is', () => {
    expect(setNamesBySong(blocks(), null, (n, i) => setLabel(blocks(), i, t))).toEqual({ '1': 'Warm-up', '2': 'Set 2', '3': 'Spares' });
  });

  it('sends the marks only when there is one, on every row then', () => {
    expect(marksFields({}, false)).toEqual({});
    expect(marksFields({}, true)).toEqual({ set_name: null, spare: false });
    expect(marksFields({ name: 'Warm-up' }, true)).toEqual({ set_name: 'Warm-up', spare: false });
    expect(marksFields({ spare: true }, true)).toEqual({ set_name: null, spare: true });
  });

  it('reads a saved setlist: each set by most of its rows, the spares last', () => {
    const rows = [
      { n: 1, set_name: 'Warm-up' }, { n: 1, set_name: null }, { n: 1, set_name: 'Warm-up', spare: true },
      { n: 2, spare: true },
      // An older app added a set after the spares.
      { n: 3 },
    ];
    const groups = groupSets(rows, (r) => ({ n: r.n, name: r.set_name, spare: r.spare }));
    expect(groups.map((g) => [g.n, g.name, !!g.spare, g.items.length])).toEqual([[1, 'Warm-up', false, 3], [3, undefined, false, 1], [2, undefined, true, 1]]);
  });

  it('gives each song its set’s marks and leaves the spares out of what is played', () => {
    const songs = withSetMarks([{ setNumber: 2, spare: true, t: 'c' }, { setNumber: 1, setName: 'Warm-up', t: 'a' }, { setNumber: 1, t: 'b' }]);
    expect(songs.map((s) => [s.t, s.setName, !!s.spare])).toEqual([['a', 'Warm-up', false], ['b', 'Warm-up', false], ['c', undefined, true]]);
    expect(inPlay(songs).map((s) => s.t)).toEqual(['a', 'b']);
  });

  it('leaves a list with no marks as it was', () => {
    const songs = [{ setNumber: 1 }, { setNumber: 2 }];
    expect(withSetMarks(songs)).toBe(songs);
  });
});

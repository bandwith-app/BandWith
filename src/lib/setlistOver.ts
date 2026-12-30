/**
 * A setlist is saved only over the one it was made on (188). One of my own orders may have landed meanwhile, its
 * answer lost or still on its way: met on the server it is mine, not somebody else's change, and this one goes over it.
 */
export type SeenRow = { id?: string; song_id: string; set_number?: number | null; set_name?: string | null; spare?: boolean | null };

/**
 * The order the server has and compares in (188): by set number, each set's songs as they come. The app shows the
 * Spares last whatever their number (366), so what a save expects goes back through this.
 */
export const inStoredOrder = <S extends { set_number?: number | null }>(songs: readonly S[]): S[] => [...songs].sort((a, b) => (a.set_number ?? 1) - (b.set_number ?? 1));

const saysMarks = (r: SeenRow) => r.set_name !== undefined || r.spare !== undefined;

/**
 * The same songs in the same places; by row too, where both say it. When `a` (what I know) says set names and Spares
 * (366), those too: the server's rows leave out what they don't have.
 */
export const sameRows = (a: readonly SeenRow[], b: readonly SeenRow[]): boolean => {
  if (a.length !== b.length) return false;
  const [x, y] = [inStoredOrder(a), inStoredOrder(b)];
  const marked = a.some(saysMarks);
  return x.every(
    (r, i) =>
      r.song_id === y[i].song_id &&
      (r.set_number ?? 1) === (y[i].set_number ?? 1) &&
      (!r.id || !y[i].id || r.id === y[i].id) &&
      (!marked || ((r.set_name || null) === (y[i].set_name || null) && !!r.spare === !!y[i].spare)),
  );
};

type Expected = { name?: string; songs: SeenRow[] };
export async function overMine<E extends Expected, R extends { error: unknown; conflict?: { name?: string; songs: SeenRow[] } }>(
  save: (expected: E) => Promise<R>,
  expected: E,
  mine: readonly SeenRow[][] | undefined,
  wanted: readonly SeenRow[],
): Promise<R> {
  let res = await save(expected);
  // Twice: another of mine can land between one try and the next.
  for (let i = 0; i < 2 && mine?.length; i++) {
    const now = res.conflict;
    if (res.error || !now || sameRows(wanted, now.songs) || (expected.name !== undefined && expected.name !== now.name)) break;
    const met = mine.find((m) => sameRows(m, now.songs));
    if (!met) break;
    const marked = met.some(saysMarks);
    res = await save({
      ...expected,
      songs: now.songs.map((s) => ({
        ...(s.id ? { id: s.id } : {}),
        song_id: s.song_id,
        set_number: s.set_number ?? 1,
        ...(marked ? { set_name: s.set_name ?? null, spare: !!s.spare } : {}),
      })),
    });
  }
  return res;
}

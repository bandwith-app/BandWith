/**
 * A set's own name, and the Spares: songs kept in reserve (366). Spares are one more set, always the last, never
 * counted in the songs or the time, and nothing starts them by itself. Both live on each row of the set
 * (setlist_songs.set_name, spare), so a set is what most of its rows say.
 */

export const SET_NAME_MAX = 40;

/** A set as the editors hold it. */
export interface SetMarks {
  name?: string;
  spare?: boolean;
}

/** A song as the lists hold it (live packs, previews, exports). */
export interface SongMarks {
  setNumber?: number;
  setName?: string;
  spare?: boolean;
}

type T = (key: string, vars?: Record<string, string | number>) => string;

export const cleanSetName = (name: string | null | undefined): string | undefined =>
  (name ?? '').trim().slice(0, SET_NAME_MAX).trim() || undefined;

export const hasMarks = (sets: readonly SetMarks[]): boolean => sets.some((s) => !!s.name || !!s.spare);

/** Heads are shown with two sets, and for a set that is named or is the Spares. */
export const headShown = (sets: readonly SetMarks[]): boolean => sets.length > 1 || hasMarks(sets);

/** What the set at `i` is called: Spares, its name, else its number among the sets. */
export function setLabel(sets: readonly SetMarks[], i: number, t: T): string {
  const set = sets[i];
  if (set?.spare) return t('Spares');
  return set?.name || t('Set {n}', { n: sets.slice(0, i).filter((s) => !s.spare).length + 1 });
}

export const sparesLast = <S extends SetMarks>(sets: S[]): S[] =>
  sets.some((s) => s.spare) ? [...sets].sort((a, b) => Number(!!a.spare) - Number(!!b.spare)) : sets;

/**
 * A row's fields for a save. `send`: the setlist has a mark, or had one when loaded; without, the row says
 * nothing and the database keeps what it has.
 */
export const marksFields = (set: SetMarks, send: boolean): { set_name?: string | null; spare?: boolean } =>
  send ? { set_name: set.spare ? null : set.name ?? null, spare: !!set.spare } : {};

export interface SetGroup<I> extends SetMarks {
  n: number;
  items: I[];
}

/** Items in their sets, by number, the Spares last; each set's marks as most of its items say. */
export function groupSets<I>(items: readonly I[], of: (item: I) => { n?: number | null; name?: string | null; spare?: boolean | null }): SetGroup<I>[] {
  const by = new Map<number, I[]>();
  for (const item of items) {
    const n = of(item).n || 1;
    const list = by.get(n);
    if (list) list.push(item);
    else by.set(n, [item]);
  }
  return sparesLast(
    [...by.entries()]
      .sort(([a], [b]) => a - b)
      .map(([n, list]) => {
        const marks = list.map(of);
        const names = new Map<string, number>();
        for (const m of marks) if (m.name) names.set(m.name, (names.get(m.name) ?? 0) + 1);
        const spare = marks.filter((m) => m.spare).length * 2 >= list.length;
        const name = spare ? undefined : [...names.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
        return { n, items: list, ...(name ? { name } : {}), ...(spare ? { spare: true } : {}) };
      }),
  );
}

/** Each song with its set's marks, the Spares at the foot. A list with none comes back as it is. */
export function withSetMarks<S extends SongMarks>(songs: S[]): S[] {
  if (!songs.some((s) => s.setName || s.spare)) return songs;
  return groupSets(songs, (s) => ({ n: s.setNumber, name: s.setName, spare: s.spare })).flatMap((g) =>
    g.items.map((s) => ({ ...s, setName: g.name, spare: g.spare })),
  );
}

/** The songs that are counted and played through: everything but the Spares. */
export const inPlay = <S extends { spare?: boolean | null }>(songs: readonly S[]): S[] => songs.filter((s) => !s.spare);

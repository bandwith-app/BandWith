/**
 * The setlist as the event overview previews it (owner + partner 12-11): a
 * few songs, never the editor. One set: its first `limit` songs. Several
 * sets: each set with its count and its first songs, the `limit` shared
 * out one song at a time (every set shows at least its first song). The
 * rest is "+ N more songs", which opens the whole setlist.
 */

export interface PreviewRow<S> {
  song: S;
  /** Play number across every set (1, 2, …), as Stage and the gig show it. */
  number: number;
}

export interface PreviewSet<S> {
  setNumber: number;
  /** All the set's songs. */
  count: number;
  /** Its first songs shown in the overview. */
  shown: PreviewRow<S>[];
}

export interface SetlistPreview<S> {
  sets: PreviewSet<S>[];
  total: number;
  /** Songs not shown ("+ N more songs"). */
  hidden: number;
  /** More than one set: the sets are named. */
  many: boolean;
}

export const SETLIST_PREVIEW_LIMIT = 5;

export function setlistPreview<S extends { setNumber?: number | null }>(songs: S[], limit = SETLIST_PREVIEW_LIMIT): SetlistPreview<S> {
  const bySet = new Map<number, S[]>();
  for (const s of songs) {
    const n = typeof s.setNumber === 'number' && s.setNumber >= 1 ? Math.floor(s.setNumber) : 1;
    if (!bySet.has(n)) bySet.set(n, []);
    bySet.get(n)!.push(s);
  }
  const groups = [...bySet.entries()].sort(([a], [b]) => a - b);

  // Share the room one song at a time; each set gets its first song anyway.
  const take: number[] = groups.map(([, list]) => (list.length > 0 ? 1 : 0));
  let room = limit - take.reduce((a, b) => a + b, 0);
  while (room > 0) {
    let gave = false;
    for (let i = 0; i < groups.length && room > 0; i++) {
      if (take[i] < groups[i][1].length) {
        take[i] += 1;
        room -= 1;
        gave = true;
      }
    }
    if (!gave) break;
  }

  let start = 1;
  const sets = groups.map(([setNumber, list], i) => {
    const shown = list.slice(0, take[i]).map((song, j) => ({ song, number: start + j }));
    start += list.length;
    return { setNumber, count: list.length, shown };
  });
  const total = songs.length;
  const shownCount = sets.reduce((n, s) => n + s.shown.length, 0);
  return { sets, total, hidden: total - shownCount, many: sets.length > 1 };
}

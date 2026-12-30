/** The song page opened from a setlist: where it is, what comes before and after, and how to move. */
export interface SongName {
  id: string;
  title: string;
  /** The song's own key. */
  key?: string | null;
  /** The key this setlist plays it in, when it isn't the song's (330). */
  inSet?: string | null;
  bpm?: number | null;
}

export interface SongInSetlist {
  name: string;
  /** From 0. */
  index: number;
  /** The setlist's songs, the Spares aside. */
  total: number;
  /** This one is a spare (366): `prev` and `next` are the setlist's song it was left from, at `backAt`. */
  spare?: boolean;
  backAt?: number;
  /** The key this setlist plays the song in, when it isn't the song's own (330); admins can change it. */
  key: string | null;
  changeKey?: () => void;
  /** The setlist of a gig: the song's row there and who sings it that night (null: who usually does), as read with it. */
  gig?: { rowId: string; singers: unknown };
  prev: SongName | null;
  next: SongName | null;
  /** To the song before or after; `start`: it was playing, so that one starts too. */
  go: (dir: 1 | -1, start?: boolean) => void;
  /** This song was played to its end (one with a file says so by itself, practiceSession.ts). */
  ended: () => void;
  /** This song starts by itself; `n` is new each time, `wait`: the one before has just ended; `tap`: it was opened from an event, and only a tap starts it. */
  start: { n: number; wait: boolean; tap?: boolean } | null;
  /** At the end of a song the next one starts by itself. */
  goesOn: boolean;
  setGoesOn: (on: boolean) => void;
  /** Chosen after this song alone: it has a backing track. Else for the whole setlist. */
  goesOnIsIts?: boolean;
}

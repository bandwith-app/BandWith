/** The song page opened from a setlist: where it is, what comes before and after, and how to move. */
export interface SongName {
  id: string;
  title: string;
  key?: string | null;
  bpm?: number | null;
}

export interface SongInSetlist {
  name: string;
  /** From 0. */
  index: number;
  total: number;
  prev: SongName | null;
  next: SongName | null;
  /** To the song before or after; `start`: it was playing, so that one starts too. */
  go: (dir: 1 | -1, start?: boolean) => void;
  /** This song was played to its end (one with a file says so by itself, practiceSession.ts). */
  ended: () => void;
  /** This song starts by itself; `n` is new each time, `wait`: the one before has just ended. */
  start: { n: number; wait: boolean } | null;
  /** At the end of a song the next one starts by itself. */
  goesOn: boolean;
  setGoesOn: (on: boolean) => void;
}

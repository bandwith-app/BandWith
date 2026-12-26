/** The key I read a song in, in semitones from its own: on this device, per song. */
export const myKeyOf = (songId: string) => `bw-transpose:${songId}`;

/** I moved this one. */
export const hasMyKey = (songId: string): boolean => {
  try {
    return localStorage.getItem(myKeyOf(songId)) !== null;
  } catch {
    return false;
  }
};

/** It goes with the song onto my own version of it; one that has a key of its own keeps it. */
export const copyMyKey = (from: string, to: string): void => {
  try {
    const mine = localStorage.getItem(myKeyOf(from));
    if (mine && !hasMyKey(to)) localStorage.setItem(myKeyOf(to), mine);
  } catch {
    /* private mode: the song's own key */
  }
};

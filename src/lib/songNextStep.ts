/**
 * After a new song with words and nothing to follow them on, its page says once how to make the words follow. Kept on
 * this device, until a track is there or somebody says no.
 */
const key = (songId: string) => `bw-follow-hint:${songId}`;

export function noteNewSong(songId: string): void {
  try {
    localStorage.setItem(key(songId), '1');
  } catch {
    // Not said.
  }
}

export function wantsFollowHint(songId: string): boolean {
  try {
    return localStorage.getItem(key(songId)) === '1';
  } catch {
    return false;
  }
}

export function doneFollowHint(songId: string): void {
  try {
    localStorage.removeItem(key(songId));
  } catch {
    // Said again next time.
  }
}

/** "Paper  boats" and "paper boats" are the same song to a band. */
const plain = (s: string | null | undefined) => (s ?? '').normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');

/** The song the band has already: the same title, by the same artist or with one of the two not said. */
export function songTwin<T extends { title: string; artist?: string | null }>(songs: readonly T[], title: string, artist: string): T | null {
  const wanted = plain(title);
  if (!wanted) return null;
  const by = plain(artist);
  const same = songs.filter((s) => plain(s.title) === wanted);
  return same.find((s) => plain(s.artist) === by) ?? same.find((s) => !by || !plain(s.artist)) ?? null;
}

/**
 * Players that are not ours (YouTube's, Spotify's), playing on a page of the app: what stops the app's own
 * music (musicPlace.stopMusicForGood: Live opens, a count in it, another band) stops them too.
 */
const stops = new Set<() => void>();

/** `stop` pauses it, whatever it was doing. Returns how to forget it. */
export function onOutsideStop(stop: () => void): () => void {
  stops.add(stop);
  return () => void stops.delete(stop);
}

export const stopOutsideSound = (): void => [...stops].forEach((stop) => stop());

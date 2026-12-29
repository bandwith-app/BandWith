/**
 * iPhone and iPad (iOS 17+, the app and Safari): sound the page makes plays as "playback", so the silent switch
 * doesn't mute it. Asked wherever a sound is made ready, so before the first click; elsewhere it does nothing.
 */
export function playThroughSilentSwitch(): void {
  try {
    const session = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session && session.type !== 'playback') session.type = 'playback';
  } catch {
    /* not supported */
  }
}

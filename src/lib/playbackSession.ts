/**
 * iPhone and iPad (iOS 17+, the app and Safari): sound the page makes plays as "playback", so the silent switch
 * doesn't mute it. It stops another app's music: asked only as a sound is about to be heard because somebody
 * pressed Play, Count in or a click's start, never on a setting, a note key or a page opening. It stays so after:
 * going back to "auto" would change the session again just before the next count-in.
 */
export function playThroughSilentSwitch(): void {
  try {
    const session = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session && session.type !== 'playback') session.type = 'playback';
  } catch {
    /* not supported */
  }
}

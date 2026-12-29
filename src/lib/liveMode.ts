/**
 * Live mode (Stage mode, src/app/components/dashboard/StageMode.tsx): which
 * events offer it and how it is called.
 *
 * - Upcoming band gigs: "Live", with the evening's run of show.
 * - Upcoming band rehearsals (since 11-17): also "Live", the same live
 *   screen (setlist = focus songs, lyrics / chords, click, the leader's song
 *   changes over the internet and Bluetooth) without the gig's phases and
 *   times and without striking songs off for tonight.
 * - Never for quotes, past events or personal gigs (no band to follow).
 *
 * Everyone on the band can open it; the band admin leads (useStageLive).
 */

import { useEffect } from 'react';
import { onStageChange, onStageNow } from './onStage';
import { isKeptAwake } from './keepAwake';

export type LiveKind = 'gig' | 'rehearsal';

export interface LiveEvent {
  /** getEventType(): 'gig' | 'rehearsal' | 'quote' | … */
  eventType: string;
  isPast: boolean;
  /** No band (a personal gig): nobody to lead or follow. */
  isPersonalGig: boolean;
}

/** The kind of live mode an event offers, or null when it has none. */
export function liveKind({ eventType, isPast, isPersonalGig }: LiveEvent): LiveKind | null {
  if (isPast || isPersonalGig) return null;
  if (eventType === 'gig') return 'gig';
  if (eventType === 'rehearsal') return 'rehearsal';
  return null;
}

/** The event offers live mode (the play button, the Duo rail action, "Go live"). */
export const canGoLive = (event: LiveEvent): boolean => liveKind(event) !== null;

/** Stage / Live mode is on screen: full-screen notices never interrupt it (paid plans §7.1). */
// (Its page can still be in the document while Live closes: what must act at that moment asks onStageNow.)
export const inLiveMode = (): boolean => onStageNow() || (typeof document !== 'undefined' && !!document.querySelector('.bw-stage'));

/**
 * Quiet Live: whether something may interrupt now, decided here and nowhere else.
 *
 * - `silent`: Live is open (leader, member who follows, stage manager: they are all on it), or a
 *   song, the backing track, a click or a count sounds anywhere in the app. Nothing shows, sounds
 *   or vibrates; what arrives waits in the inbox with its red count.
 * - `muted`: a song is being read or practised with no sound. A notification shows, without sound.
 * - `normal`: everything else, a device left on Live for hours included (`liveRests`).
 *
 * What Live itself needs never passes here: the leader's moves, the setlist and the live pack
 * travel on Live's own channel (useStageLive, Bluetooth, `live_pack_refresh`).
 */
export type Quiet = 'silent' | 'muted' | 'normal';

/** Android: notifications without sound (Quiet Live). The same id is in BwMessagingService.java. */
export const QUIET_CHANNEL = 'bandwith_quiet';

const sounds = new Set<object>();
const quietListeners = new Set<() => void>();
const told = () => quietListeners.forEach((l) => l());

/** Something sounds until the returned function is called (the player, a click or a count, a song heard in the editor). */
export function holdSound(): () => void {
  const mine = {};
  sounds.add(mine);
  told();
  return () => {
    if (sounds.delete(mine)) told();
  };
}

/** The same, while a component plays (`on`). */
export function useHoldSound(on: boolean): void {
  useEffect(() => (on ? holdSound() : undefined), [on]);
}

/** A player drawn on a page (a suggested song, lines being tapped along) needs to say nothing: it is looked up. */
const pagePlays = (): boolean =>
  typeof document !== 'undefined' && Array.from(document.querySelectorAll<HTMLMediaElement>('audio, video')).some((m) => !m.paused && !m.ended && !m.muted);

export const soundNow = (): boolean => sounds.size > 0 || pagePlays();

/** Live is open and nobody has used it for hours: the quiet is over, Live stays as it is (lib/quietLive.ts says when). */
let resting = false;
export const liveRests = (): boolean => resting && onStageNow();
export function setLiveRests(on: boolean): void {
  if (on === resting) return;
  resting = on;
  told();
}

export function quietNow(): Quiet {
  if (soundNow()) return 'silent';
  if (liveRests()) return 'normal';
  if (inLiveMode()) return 'silent';
  return isKeptAwake() ? 'muted' : 'normal';
}

/** Told when Live opens or closes and when sound starts or ends. */
export function onQuietChange(l: () => void): () => void {
  quietListeners.add(l);
  const off = onStageChange(l);
  return () => {
    quietListeners.delete(l);
    off();
  };
}

import { drumsToken } from '@/lib/track/plan';
import { lockGate } from '@/lib/liveLock';
import { SAVED_AUDIO_CHANGED } from '@/lib/savedAudioEvent';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { nextSeq, stepOver } from '@/lib/stageLive';
import {
  parseRegiaState,
  REGIA_RESEND_MS,
  regiaReadiness,
  takesOver,
  type RegiaReadiness,
  type RegiaState,
} from '@/lib/stageRegia';
import {
  audioFailureFor,
  createRegiaPlayer,
  type AudioFailure,
  type PlayableAudio,
  playableUrl,
  type RegiaPlayer,
  type RegiaPlayerSnapshot,
} from '@/lib/regiaAudio';
import { setClickRight } from '@/lib/liveAudio';
import { liveTrackUrl, playsInLive, type LiveTrackSong } from '@/lib/track/live';
import { usePreparer, type MixJob, type MixState } from '@/lib/track/prepare';
import { mustBeMade, outputNow, setOutput as setTrackOutput, signOf, type Playing } from '@/lib/track/playing';
import { useClickTrack } from '@/app/components/songs/track/useClickTrack';
import { GIVE_UP_MS, LINK_MS, type PreviousWhy } from '@/lib/previousRecording';
import { audioStart } from '@/lib/playSequence';
import { followStartOutput, startLead } from '@/lib/trackLead';
import { setTrackClock } from '@/lib/trackStatus';
import { startsLate } from '@/lib/trackStart';
import { stopPlayer } from '@/lib/audioPlayer';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { currentAudioOutput, onAudioInterruption, onAudioOutputChange, outputWarning, setPlaybackSession, type AudioOutput } from '@/lib/audioOutput';
import { replaceSetlistSongs, type SetlistExpected } from '@/lib/services/songs';
import { overMine } from '@/lib/setlistOver';
import { versionsUnder, waitingLiveOrder } from '@/lib/offline/liveOrderKept';
import { dropLiveOrder } from '@/lib/liveOutbox';
import { deviceAccount } from '@/lib/deviceAccount';
import { SETLIST_ORDER_SAVED, type StageRegiaBridge } from './useStageLive';
import { useAudioDownloads, type SongAudio } from './useAudioDownloads';

export type { SongAudio };

/** A setlist song as the Regia needs it (setlist_songs row id, song id, its audio file). */
export interface RegiaSong extends LiveTrackSong {
  id?: string;
  songId?: string;
  setNumber?: number;
  setName?: string;
  spare?: boolean;
  title: string;
  /** songs.audio_url: a stored-file ref or an https link. */
  audio?: string;
}

/** A song from the repertoire, played off tonight's setlist. */
export interface RegiaExtraSong {
  id: string;
  title: string;
  audio?: string | null;
}

/** This device was the Regia for this gig (comes back as Regia after a restart, never playing). */
const onKey = (eventId: string) => `bw-regia:${eventId}`;
const readOn = (eventId?: string) => {
  if (!eventId) return false;
  try {
    return localStorage.getItem(onKey(eventId)) === '1';
  } catch {
    return false;
  }
};
const writeOn = (eventId: string | undefined, on: boolean) => {
  if (!eventId) return;
  try {
    if (on) localStorage.setItem(onKey(eventId), '1');
    else localStorage.removeItem(onKey(eventId));
  } catch {
    /* storage blocked: tonight only */
  }
};

const nowMs = () => Date.now();
/** The playhead's clock (stageClick nowMs): the cue is in it. */
const clockNow = () => performance.timeOrigin + performance.now();

/** A kept Play starts by itself only if its file is there this soon after the tap: later, nobody is waiting for it. */
export const KEPT_MS = 5000;
/** A count made elsewhere: the phone that plays joins it this far past bar 1 at most. */
export const KEPT_JOIN_MS = 15_000;
/** A second tap this soon is the same one (useNoStrayTaps): it calls nothing off. */
const AGAIN_MS = 500;
/** A Play kept until its file is made. `off`: something happened since the tap, so it won't start by itself. */
interface Kept {
  row: string;
  then: 'play' | 'now' | 'toggle' | 'cue';
  at: number;
  /** After this moment it is let go. */
  until: number;
  sign: string | null;
  output: string | null;
  off: boolean;
  /** How many taps asked: each one shows its line again. */
  asks: number;
}

interface Options {
  eventId?: string;
  bandId?: string | null;
  setlistId?: string;
  /** Stage mode is open. */
  open: boolean;
  /**
   * May be the Regia: a band admin, or the member an admin named this
   * event's stage manager (219, lib/stageManager.ts canLeadStage).
   */
  isAdmin: boolean;
  /** First name shown to the others when this device takes the Regia. */
  myName?: string | null;
  /** useStageLive: this app's id, and the channel. */
  clientId: string;
  send: (payload: unknown) => void;
  bridge: { current: StageRegiaBridge };
  /** The setlist in its live order. */
  songs: RegiaSong[];
  /**
   * useStageLive: the setlist as stored (its saved order). A song added on
   * stage is checked against it, not against the live order on screen (a
   * move not saved yet, an order from Bluetooth). Defaults to `songs`.
   */
  savedSongs?: RegiaSong[];
  /** useStageLive: the last move's order not saved yet, as it is now. */
  pendingOrder?: () => string[] | null;
  /** useStageLive: the live order was saved with the added song: drop the order save pending when it started (`ids`). */
  clearPendingOrder?: (ids: string[] | null) => void;
  /** useStageLive: a move made while the add was saving, saved against the rows after the add. */
  rebasePendingOrder?: (ids: string[], rows: { id: string; songId: string; setNumber: number }[]) => void;
  /** useStageLive: order saves wait while a song is being added; returns the release. */
  holdOrderSaves?: () => () => void;
  currentId: string | null;
  skipped?: ReadonlySet<string>;
  /** useStageLive: make song `i` current (everyone follows). */
  select: (i: number) => void;
  /** useStageLive: make a new row current with this live order (`rows`: the setlist as stored after a song added on stage). */
  jumpTo: (id: string, order: string[], rows?: { id: string; songId: string; setNumber: number }[]) => void;
  /** Tests: a fake player. */
  createPlayer?: () => RegiaPlayer;
  /**
   * Live v2 (plan L4): the shared playhead says when the file plays
   * (playSequence.ts audioCue). This device, as the Regia, starts the song's
   * file then (a late one: from where the song is), re-aligns it after a
   * Sync here, stops it when the playhead stops. Null / absent: as before.
   */
  cue?: RegiaCue | null;
  /**
   * useStageLive: this phone leads the band now (default true). On standby (another admin leads,
   * C-3) Play would move only this phone while its file goes to the mixer (Codex audit 12-17,
   * 03 #1): it asks for the lead first (`leadAsk`) and plays once this phone leads.
   */
  leads?: boolean;
  /** useStageLive: a song removed and put back while the band is on it has a new row; its file goes on. */
  putBack?: { from: string; to: string } | null;
  rowHere?: (id: string | null) => string | null;
}

/** Live v2: when position 0 of a song's file plays, in this device's clock and in the playhead sender's. */
export interface RegiaCue {
  songId: string | null;
  zeroAt: number;
  /** The same moment in the clock of `clock` (sent to the band). */
  leaderZeroAt: number;
  clock: string;
  /** Resumed from the middle of the song: silent until then (this device's clock). */
  startAt?: number;
}

/** A file this far off the shared playhead is moved back to it (after a Sync here, a slow start). */
export const CUE_DRIFT_MS = 80;

/** A player that says it plays and hasn't moved for this long is silent: on iOS a call may take the sound without a word. */
const STILL_MS = 1500;
const LOOK_MS = 500;
/** With no sound to give yet (a weak signal), it is said only after this long. */
const DRY_MS = 4000;
/** A saved file later than this after standing still goes back in place, once every REALIGN_MS. */
const LATE_MS = 500;
const REALIGN_MS = 3000;
/** The pause and the system's word about the call come apart by less than this. */
const SAME_CALL_MS = 1500;
/** A call moves the sound to its own output and back: what counts is where it was before. */
const ROUTE_MS = 2000;
const ROUTE_BACK_MS = 3000;
/** A streamed file that isn't in its place after this long doesn't come. */
const JUMP_MS = 8000;
const JUMP_TRIES = 2;
/** The signal can't keep up: Back in sync is offered again after this long, or when something changed. */
const WEAK_MS = 30_000;
/** A key pressed outside the app: was it a person, or the cable? The output is looked at for this long first. */
export const KEY_LOOK_MS = 500;

/**
 * The sound taken from the song in the player: where the song was, and when (it goes on for the band).
 *
 * It comes back by itself only when that is certain (`sure`): the system said that an interruption began and
 * ended, or a saved file stood still and goes on; the same song, still the band's and still playing; the same
 * output. Anything else is silence and "Back in sync": in the PA a track in the wrong place is worse. A browser
 * and Android can't tell a call from a cable pulled out, so there it is always the button.
 */
interface Taken {
  id: string;
  posMs: number;
  at: number;
  /** `system`: an interruption, in the system's own word. `stall`: no sound to give. `pause`, `still`: nobody says why. */
  why: 'system' | 'stall' | 'pause' | 'still';
  /** Where the sound went before (null: not known). */
  output: string | null;
  /** On the band's playhead when it was taken. */
  cued: boolean;
  /** The system said that it is over, and to go on. */
  ended?: number;
  /** Asked for here: Back in sync. */
  ours?: boolean;
  /** A streamed file on its way to its place: since when, which try, and (`held`) there early, waiting for the band. */
  jump?: { at: number; tries: number; held?: boolean };
  /** The player has stopped since. */
  halted: boolean;
  /** Its last position seen (or asked for). */
  seen: number;
}

/** Why Play didn't work: a download reason, the song is still coming down (no copy to play yet), or its link doesn't answer. */
export type PlayFailure = AudioFailure | 'pending' | 'slow' | 'empty';

/** What the Regia card says after Play (or adding a song) didn't work. */
export type RegiaError =
  | { kind: 'load'; title: string; reason: PlayFailure }
  | { kind: 'no-audio'; title: string }
  | { kind: 'insert' }
  /** Another admin changed the setlist meanwhile: nothing added, the list reloads, pick again. */
  | { kind: 'changed' }
  /** Its file in tonight's key, or with its click, isn't made yet: nothing plays in its place. */
  | { kind: 'mix'; title: string };

/** The song in front waits for its file, or it couldn't be made. */
export interface RegiaMix {
  title: string;
  state: Exclude<MixState, 'ready' | 'later'>;
  /** The file's own key, when the key is what changes; null: only the click. */
  key: string | null;
  /** The key being made, when the key is what changes. */
  to?: string;
}

const online = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false);

/** How long a track in another key, or with its click, is waited for: by hand, and with the band already counting. */
const MIX_MS = 8_000;
const MIX_COUNTED_MS = 1_500;

/** What Play is asked for: `id` is the setlist's row, `songId` the song itself. */
interface StartSong {
  id: string;
  songId?: string;
  title: string;
  audio?: string | null;
}

/** `p`, or null once `ms` have gone by. */
const within = <T,>(p: Promise<T>, ms: number): Promise<T | null> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((r) => {
    timer = setTimeout(() => r(null), Math.max(0, ms));
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
};
/** Nobody takes the copy kept in memory: let it go (a whole recording). */
const letGo = (src: PlayableAudio | null) => {
  if (src?.url.startsWith('blob:')) URL.revokeObjectURL(src.url);
};

/**
 * A song's recording into the player: the copy here, or its link; nothing coming from that in LINK_MS (address and
 * sound together), or refused, the previous recording saved here (`why`). With none, the link has GIVE_UP_MS (`slow`).
 * A link that answers later changes nothing. Null: nobody waits for it any more (`current`).
 */
export async function loadRecording(player: RegiaPlayer, ref: string, songId: string, current: () => boolean, how: Playing | null, patience: number): Promise<{ ok: boolean; local: boolean; why?: PreviousWhy; slow?: boolean; mix?: boolean } | null> {
  if (how) {
    // Made ahead, when the setlist opens. Another key or the click not there in time: nothing plays, never the file as
    // it is by itself. A level alone: the file as it is, never silence.
    let late = false;
    const making = liveTrackUrl(ref, songId, how).then((url) => {
      if (url && (late || !current())) URL.revokeObjectURL(url);
      return url;
    });
    const url = await within(making, patience);
    late = true;
    if (!current()) return null;
    if (url && (await player.load(url))) return current() ? { ok: true, local: true } : null;
    if (!current()) return null;
    if (mustBeMade(how)) return { ok: false, local: false, mix: true };
  }
  const asked = Date.now();
  const link = { src: null as PlayableAudio | null, ok: false, live: true };
  const coming = (async () => {
    const src = await playableUrl(ref, songId).catch(() => null);
    if (!link.live || !current()) {
      letGo(src);
      return true;
    }
    link.src = src;
    const ok = !!src && (await player.load(src.url));
    if (link.live) link.ok = ok;
    return true;
  })();
  let answered = !!(await within(coming, LINK_MS));
  // A copy on the device only takes the time to open it.
  if (!answered && link.src?.local) answered = await coming;
  if (!current()) return null;
  const why = (): PreviousWhy => (!online() ? 'offline' : answered ? 'refused' : 'slow');
  if (!link.ok && !link.src?.local) {
    const other = await playableUrl(ref, songId, true).catch(() => null);
    if (!current() || link.ok) letGo(other);
    if (!current()) return null;
    if (!link.ok && other?.local) {
      link.live = false;
      const ok = await player.load(other.url);
      return current() ? { ok, local: true, why: other.previous ? why() : undefined } : null;
    }
    if (!link.ok && !answered) answered = !!(await within(coming, asked + GIVE_UP_MS - Date.now()));
    if (!current()) return null;
  }
  if (!link.ok && !answered) {
    link.live = false;
    player.unload();
    return { ok: false, local: false, slow: true };
  }
  return { ok: link.ok, local: !!link.src?.local, why: link.src?.previous ? why() : undefined };
}

const asIs = (id: string | null) => id;

/** What a file sounds like once loaded: which one, its key, its click side. */
const soundOf = (ref: string, how: Playing | null) => (how ? signOf(ref, how) : ref);

const IDLE: RegiaPlayerSnapshot = { status: 'idle', positionMs: 0, durationMs: null };

/**
 * Stage manager mode ("Regia"): one device per gig (an admin's, or the
 * member's an admin named for this event) plays the songs' audio out to the
 * mixer; Play on any song makes it everyone's current song.
 *
 * - On the Regia: the audio of tonight's songs is downloaded first (no
 *   network on stage), one player plays it, and a RegiaState goes to the
 *   band on play, pause, stop and every few seconds while playing.
 * - On every other device: no player is ever created; the newest Regia
 *   state shows as "Now playing · 1:12 / 3:58".
 * - A second admin turning it on takes it over (asked first in the UI);
 *   the first device stops its audio.
 */
export function useStageRegia({
  eventId,
  bandId,
  setlistId,
  open,
  isAdmin,
  myName,
  clientId,
  send,
  bridge,
  songs,
  savedSongs,
  pendingOrder,
  clearPendingOrder,
  rebasePendingOrder,
  holdOrderSaves,
  currentId,
  skipped,
  select,
  jumpTo,
  createPlayer = createRegiaPlayer,
  cue = null,
  leads = true,
  putBack = null,
  rowHere = asIs,
}: Options) {
  const available = open && isAdmin && !!eventId;
  const [on, setOn] = useState(false);
  const leadsRef = useRef(leads);
  const rowRef = useRef(rowHere);
  rowRef.current = rowHere;
  leadsRef.current = leads;
  /** What waits for the lead: a song of the live order, or a song added on stage. */
  const waitingLead = useRef<{ row?: string; now?: boolean } | { extra: RegiaExtraSong } | null>(null);
  /** Live's own Play of a song, on this screen now (counted in, the shared playhead): false when it can't. */
  const startWith = useRef<((i: number) => boolean) | null>(null);
  /** Play asked on standby: the song's index (-1: a song added on stage) until the lead is taken or Cancel. */
  const [leadAsk, setLeadAsk] = useState<number | null>(null);
  const askLead = useCallback((wait: { index: number; now?: boolean } | { extra: RegiaExtraSong }) => {
    // (By its row: the setlist may move while the question is open.)
    waitingLead.current = 'index' in wait ? { row: ctx.current.songs[wait.index]?.id, now: wait.now } : wait;
    setLeadAsk('index' in wait ? wait.index : -1);
  }, []);
  const cancelLeadAsk = useCallback(() => {
    waitingLead.current = null;
    setLeadAsk(null);
  }, []);
  const [lostTo, setLostTo] = useState<string | null>(null);
  /** Track left, click right: chosen on this device (Track, Sound), and only with a plan that has it. */
  const paidClick = useClickTrack(bandId);
  /** Drawn again after the output is changed here. */
  const [, setOutputs] = useState(0);
  const split = on && paidClick && outputNow() === 'split';
  /** Songs played as their file is, because it was asked for. */
  const [asItIsFor, setAsItIsFor] = useState<ReadonlySet<string>>(() => new Set());
  // “Play in …” holds for this time on stage only.
  useEffect(() => {
    if (!open) setAsItIsFor((was) => (was.size ? new Set() : was));
  }, [open]);
  const howOf = useCallback((s: LiveTrackSong & { id?: string; songId?: string }) => (s.audio && !asItIsFor.has(s.songId ?? s.id ?? '') ? playsInLive(s, split) : null), [asItIsFor, split]);
  const howRef = useRef(howOf);
  howRef.current = howOf;
  // The whole setlist is made ready from the song in front on, one file at a time.
  const here = Math.max(0, songs.findIndex((s) => s.id === currentId));
  const jobs = useMemo(
    () =>
      on
        ? [...songs.slice(here), ...songs.slice(0, here)].flatMap((s): MixJob[] => {
            const how = howOf(s);
            return how ? [{ ref: s.audio!, songId: s.songId ?? s.id ?? null, how }] : [];
          })
        : [],
    [on, songs, here, howOf],
  );
  const mixes = usePreparer(jobs);
  /**
   * A Play tapped (or counted in by who leads: `cue`) while its file is still being made: kept and said beside Play.
   * It starts by itself only when nothing at all changed and it was quick; else it is let go and the bar says so.
   */
  const [kept, setKeptState] = useState<Kept | null>(null);
  const keptRef = useRef<Kept | null>(null);
  /** Let go: `ready` (tap Play), or `late` (the band is playing this song and its track isn't). */
  const [over, setOver] = useState<{ row: string; why: 'ready' | 'late' } | null>(null);
  const setKept = useCallback((next: Kept | null) => {
    keptRef.current = next;
    setKeptState(next);
  }, []);
  /** A Play, a Stop or a Pause: nothing waits and nothing is said about it any more. */
  const forgetKept = useCallback(() => {
    setKept(null);
    setOver(null);
  }, [setKept]);
  const spoil = useCallback(() => {
    if (keptRef.current && !keptRef.current.off) setKept({ ...keptRef.current, off: true });
  }, [setKept]);
  /** Somebody in the band counts (StageMode says): a kept Play never starts by itself. */
  const byBand = useRef(false);
  /** Where this row's file is: `ready` also when it has nothing to make. */
  const mixOf = (row: string) => {
    const s = songs.find((x) => x.id === row);
    const how = on && s ? howRef.current(s) : null;
    return !s?.audio || !how || !mustBeMade(how) ? ('ready' as const) : mixes.state({ ref: s.audio, how });
  };
  const mixOfRef = useRef(mixOf);
  mixOfRef.current = mixOf;
  /** Not made yet, and on its way (one that failed says why instead, at once). */
  const inTheMaking = useCallback((row: string | undefined) => !!row && ['preparing', 'later'].includes(mixOfRef.current(row)), []);
  /** Keeps a Play for `row`; `bar1`: the count made elsewhere it joins. */
  const holdPlay = useCallback(
    (row: string, then: Kept['then'], bar1?: number) => {
      const s = ctx.current.songs.find((x) => x.id === row);
      const now = clockNow();
      setOver(null);
      const asks = keptRef.current?.row === row ? keptRef.current.asks + 1 : 0;
      setKept({
        asks,
        row,
        then,
        at: now,
        until: then === 'cue' ? (bar1 ?? now) + KEPT_JOIN_MS : now + KEPT_MS,
        sign: s?.audio ? soundOf(s.audio, howRef.current(s)) : null,
        output: routeRef.current.now,
        off: document.hidden || !!callRef.current || (then !== 'cue' && byBand.current),
      });
    },
    [setKept],
  );
  /**
   * Tapped again while it still promises to play: called off, and nothing else is touched. False: nothing to call off
   * (nothing waits for `row`, or it wouldn't start by itself any more): the tap asks again.
   */
  const callOff = useCallback(
    (row: string | undefined) => {
      const k = keptRef.current;
      if (!k || k.row !== row || k.off || clockNow() > k.until || !inTheMaking(row)) return false;
      if (clockNow() - k.at >= AGAIN_MS) setKept(null);
      return true;
    },
    [setKept, inTheMaking],
  );
  /** When bar 1 of the count being followed is. */
  const bar1Of = (cue: RegiaCue) => cue.startAt ?? cue.zeroAt + ((ctx.current.songs.find((s) => s.id === cue.songId) as { firstDownbeatMs?: number | null } | undefined)?.firstDownbeatMs ?? 0);
  /** Someone else's Regia (what plays on the band's stage now). */
  const [remote, setRemote] = useState<{ state: RegiaState; receivedAt: number } | null>(null);
  const remoteRef = useRef(remote);
  remoteRef.current = remote;
  /** Our own newest state (sent and resent). */
  const mineRef = useRef<RegiaState | null>(null);
  const seenSeq = useRef(0);

  const playerRef = useRef<RegiaPlayer | null>(null);
  const [snap, setSnap] = useState<RegiaPlayerSnapshot>(IDLE);
  /** Row id of the song in the player. */
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const loadedRef = useRef<{ id: string; title: string } | null>(null);
  /**
   * Row id of the song whose file the player really holds: set only once its
   * load finished and still counted. The card (loadedRef) moves to a song at
   * the tap, before its file is there; a load given up (a second tap) leaves
   * this empty, so the next tap loads again instead of playing the previous
   * song's file under the new title (#296 round 3).
   */
  const fileRef = useRef<string | null>(null);
  /** How the file in the player was loaded (its row, `soundOf`, the click on one side). */
  const [sound, setSoundState] = useState<{ id: string; sign: string; split: boolean } | null>(null);
  const soundRef = useRef(sound);
  const holdsSound = useCallback((next: typeof sound) => {
    soundRef.current = next;
    setSoundState(next);
  }, []);
  /** A Play still on its way (its file, then its moment), and how it loads it. */
  const startingRef = useRef<{ op: number; id: string; sign: string | null; keep: number } | null>(null);
  /** The loaded song's file on its way in again, to sound as it is asked for now: from where it was. */
  const swapRef = useRef<{ op: number; id: string; sign: string; at: number; was: RegiaPlayerSnapshot['status']; done: Promise<boolean> } | null>(null);
  const [error, setError] = useState<RegiaError | null>(null);
  /** A song's recording is on its way into the player: its link asked for, or its file. */
  const [opening, setOpening] = useState(false);
  /**
   * The song's previous recording is in the player (row id), and why the new one isn't. `held`: the band's count
   * didn't start it. Bar 1 and the tempo are the new recording's: the old one would play off the band, so by hand only.
   */
  const [standIn, setStandInState] = useState<{ id: string; why: PreviousWhy; held?: boolean } | null>(null);
  const standInRef = useRef(standIn);
  const setStandIn = useCallback((next: typeof standIn) => {
    standInRef.current = next;
    setStandInState(next);
  }, []);
  /** The last song asked for, as it was asked: Try again. */
  const askedRef = useRef<[song: StartSong, at?: number, from?: number] | null>(null);
  /** Live v2: the cue the file plays on, while it does (sent with the state: the band reads it on the shared clock). */
  const cueRef = useRef<RegiaCue | null>(null);
  // Try-out builds only: the status line reads the file against the shared playhead.
  if (import.meta.env.VITE_TRACK_STATUS === '1') {
    setTrackClock(() => {
      const cue = cueRef.current;
      const file = playerRef.current?.snapshot();
      if (!cue || file?.status !== 'playing' || fileRef.current !== cue.songId) return null;
      return { position: file.positionMs, want: clockNow() - cue.zeroAt };
    });
  }

  /** No sound here (a call, the cable, no signal): the song goes on for the band, silent here until it is back. */
  const takenRef = useRef<Taken | null>(null);
  const [silenced, setSilenced] = useState(false);
  const [, look] = useState(0);
  /** An interruption the system told of, not over yet: where the sound went before it. */
  const callRef = useRef<{ output: string | null } | null>(null);
  /** Where the sound goes, and where it went before that. */
  const routeRef = useRef<{ now: string | null; before: string | null; since: number }>({ now: null, before: null, since: 0 });
  /** The file in the player is this device's own, not a stream. */
  const localRef = useRef(false);
  /** Since when the player has no sound to give. */
  const dryRef = useRef<number | null>(null);
  const alignedAt = useRef(-Infinity);
  const backRef = useRef<() => Promise<void>>(async () => {});
  /** Back in sync under way on a streamed file, or it can't be done: the signal is too weak. */
  const [comeback, setComebackState] = useState<'going' | 'weak' | null>(null);
  const comebackRef = useRef(comeback);
  const setComeback = useCallback((next: typeof comeback) => {
    comebackRef.current = next;
    setComebackState(next);
  }, []);
  /** How long the last jump in a streamed file took: the next one is asked for that far ahead of the band. */
  const jumpTook = useRef(0);
  const giveBack = useCallback(() => {
    takenRef.current = null;
    setSilenced(false);
    setComeback(null);
  }, [setComeback]);
  /** Where the song is for the band now: on the shared playhead, or on from where the sound was taken. */
  const placeNow = useCallback((tk: Taken) => {
    const c = cueRef.current;
    return c && c.songId === tk.id && standInRef.current?.id !== tk.id ? clockNow() - c.zeroAt : tk.posMs + clockNow() - tk.at;
  }, []);
  const outputBefore = useCallback(() => {
    const { now, before, since } = routeRef.current;
    return clockNow() - since < ROUTE_MS ? before : now;
  }, []);
  const takeSound = useCallback((player: RegiaPlayer, why: Taken['why'], at = clockNow()) => {
    const id = loadedRef.current?.id;
    if (!id || fileRef.current !== id || takenRef.current) return;
    const s = player.snapshot();
    const call = callRef.current;
    dryRef.current = null;
    takenRef.current = {
      id,
      posMs: s.positionMs,
      at,
      why: call ? 'system' : why,
      output: call ? call.output : outputBefore(),
      cued: cueRef.current?.songId === id,
      halted: s.status !== 'playing',
      seen: s.positionMs,
    };
    setSilenced(true);
  }, [outputBefore]);
  /** May it come back with nobody asking? See Taken. */
  const sure = useCallback((tk: Taken) => {
    const output = routeRef.current.now;
    return (
      (tk.why === 'system' ? tk.ended != null : tk.why === 'stall' && localRef.current) &&
      output != null && output === tk.output &&
      loadedRef.current?.id === tk.id && fileRef.current === tk.id && ctx.current.currentId === tk.id &&
      (!tk.cued || cueRef.current?.songId === tk.id)
    );
  }, []);
  /** Sound to give again after a wait too short to be said: late on the band's playhead, it doesn't stay so. */
  const afterStall = useCallback((player: RegiaPlayer) => {
    const c = cueRef.current;
    const id = loadedRef.current?.id;
    if (!id || fileRef.current !== id || c?.songId !== id || standInRef.current?.id === id) return;
    const want = clockNow() - c.zeroAt;
    const late = want - player.snapshot().positionMs;
    if (localRef.current) {
      if (late < LATE_MS || clockNow() - alignedAt.current < REALIGN_MS) return;
      alignedAt.current = clockNow();
      player.seek?.(want);
    } else if (late > STILL_MS) {
      takeSound(player, 'stall');
      player.pause();
    }
  }, [takeSound]);
  /** Silent still: what was under way is given up (`weak`: and it is said why). */
  const endJump = useCallback((tk: Taken, weak: boolean) => {
    tk.jump = undefined;
    tk.ours = false;
    setComeback(weak ? 'weak' : null);
  }, [setComeback]);
  /** A streamed file to where the band will be when it gets there: one jump at a time. */
  const jump = useCallback((player: RegiaPlayer, tk: Taken, ahead: number) => {
    const to = placeNow(tk) + ahead;
    const { durationMs } = player.snapshot();
    // It would be there after the song's end.
    if (durationMs != null && to >= durationMs) {
      endJump(tk, true);
      player.pause();
      return;
    }
    // Its pause from outside is ours from here: left "taken", the events of the seek would read as the sound taken again
    // and give the jump up (the first tap on Back in sync did nothing).
    if (player.snapshot().taken) player.pause();
    tk.ours = true;
    tk.jump = { at: clockNow(), tries: (tk.jump?.tries ?? 0) + 1 };
    setComeback('going');
    player.seek?.(to);
  }, [placeNow, endJump, setComeback]);
  /** The jump is over: in its place it sounds; there early it waits for the band; late, once more from further ahead. */
  const landed = useCallback((player: RegiaPlayer, tk: Taken) => {
    const at = tk.jump!;
    if (!at.held) jumpTook.current = clockNow() - at.at;
    const ahead = player.snapshot().positionMs - placeNow(tk);
    if (Math.abs(ahead) <= CUE_DRIFT_MS || (at.held && -ahead < LATE_MS)) {
      giveBack();
      callRef.current = null;
      // Its sound took a moment to start: a small step, in what has come down already.
      if (ahead < -CUE_DRIFT_MS) player.seek?.(player.snapshot().positionMs - ahead);
    } else if (ahead > 0) {
      at.held = true;
      player.pause();
      window.setTimeout(() => {
        if (takenRef.current !== tk || tk.jump !== at || playerRef.current !== player) return;
        at.at = clockNow();
        void player.play().then((ok) => {
          if (!ok && takenRef.current === tk && tk.jump === at) endJump(tk, false);
        });
      }, ahead);
    } else if (at.tries < JUMP_TRIES) jump(player, tk, jumpTook.current * 1.25 + 250);
    else {
      endJump(tk, true);
      player.pause();
    }
  }, [placeNow, giveBack, jump, endJump]);
  /** Every change of the player: its sound taken, or going again. */
  const onPlayer = useCallback((player: RegiaPlayer) => {
    const s = player.snapshot();
    const tk = takenRef.current;
    if (!tk) {
      if (s.taken) takeSound(player, 'pause');
      else if (s.waiting) dryRef.current ??= clockNow();
      else if (dryRef.current != null) {
        dryRef.current = null;
        if (s.status === 'playing') afterStall(player);
      }
    } else if (s.status !== 'playing') {
      tk.halted = true;
      // Taken again on its way back.
      if (s.taken && tk.jump) endJump(tk, false);
    } else if (tk.jump) {
      if (!s.waiting) landed(player, tk);
    } else if (!s.waiting && (tk.halted || tk.ours || tk.why === 'stall' || s.positionMs - tk.seen > 250)) {
      const want = placeNow(tk);
      const asked = tk.ours || sure(tk);
      // The system's word, and the track never stopped: nothing was taken.
      const never = tk.why === 'system' && !tk.halted && Math.abs(want - s.positionMs) < LATE_MS;
      if (asked && !never && !localRef.current && want - s.positionMs > CUE_DRIFT_MS) {
        jump(player, tk, jumpTook.current);
      } else if (asked || never) {
        giveBack();
        callRef.current = null;
        if (asked && s.durationMs != null && want >= s.durationMs) player.pause();
        else if (asked && Math.abs(want - s.positionMs) > CUE_DRIFT_MS) player.seek?.(Math.max(0, want));
      } else player.pause();
    }
    setSnap(player.snapshot());
  }, [takeSound, placeNow, giveBack, sure, afterStall, jump, landed, endJump]);

  const stored = savedSongs ?? songs;
  const ctx = useRef({ songs, stored, pendingOrder, clearPendingOrder, rebasePendingOrder, holdOrderSaves, currentId, setlistId, myName, select, jumpTo, send, clientId, skipped });
  ctx.current = { songs, stored, pendingOrder, clearPendingOrder, rebasePendingOrder, holdOrderSaves, currentId, setlistId, myName, select, jumpTo, send, clientId, skipped };
  /** Order-save holds of songs being added; released on unmount too. */
  const holds = useRef(new Set<() => void>());
  useEffect(
    () => () => {
      for (const release of holds.current) release();
      holds.current.clear();
    },
    [],
  );

  /** The song as the band has it: silent here, it still plays. */
  const bandSnap = useCallback((s: RegiaPlayerSnapshot): RegiaPlayerSnapshot => {
    const tk = takenRef.current;
    if (tk) return { ...s, status: 'playing', positionMs: Math.max(0, Math.round(placeNow(tk))) };
    // The file is being loaded again: the song has not moved.
    const again = swapRef.current;
    return again && again.op === playOp.current ? { ...s, status: 'ready', positionMs: again.at } : s;
  }, [placeNow]);

  // ── Sending ──────────────────────────────────────────────────────────
  /** What the file loaded can be counted over with no click (RegiaState.holds), and whose it is. */
  const holdsRef = useRef<{ row: string; token: string } | null>(null);
  const publish = useCallback((next: Partial<RegiaState> & { on: boolean }) => {
    const { send: sendNow, clientId: from, myName: name } = ctx.current;
    const p = bandSnap(playerRef.current?.snapshot() ?? IDLE);
    const loaded = loadedRef.current;
    const seq = nextSeq(Math.max(seenSeq.current, mineRef.current?.seq ?? 0));
    seenSeq.current = seq;
    const state: RegiaState = {
      seq,
      from,
      name: name?.trim() || null,
      songId: loaded?.id ?? null,
      title: loaded?.title ?? null,
      playing: p.status === 'playing',
      positionMs: p.positionMs,
      durationMs: p.durationMs,
      ...(holdsRef.current && holdsRef.current.row === loaded?.id ? { holds: holdsRef.current.token } : {}),
      ...(cueRef.current && p.status === 'playing' && cueRef.current.songId === loaded?.id ? { zeroAt: cueRef.current.leaderZeroAt, clock: cueRef.current.clock } : {}),
      ...next,
    };
    mineRef.current = state;
    sendNow(state);
  }, [bandSnap]);

  /**
   * Bumped whenever what Play started no longer counts: another Play, Stage
   * closed, Regia off or taken over (audit 06 #7). A Play still waiting for
   * its file checks it after every wait and gives up: no sound reaches the
   * mixer once the controls are gone.
   */
  const playOp = useRef(0);

  const disposePlayer = useCallback(() => {
    playOp.current += 1;
    playerRef.current?.dispose();
    playerRef.current = null;
    loadedRef.current = null;
    fileRef.current = null;
    // Its cue goes with it: turned on again mid-song, the file comes back in at its place.
    cueRef.current = null;
    callRef.current = null;
    dryRef.current = null;
    giveBack();
    setLoadedId(null);
    setOpening(false);
    forgetKept();
    setSnap(IDLE);
  }, [giveBack, forgetKept]);

  // ── Receiving ────────────────────────────────────────────────────────
  useEffect(() => {
    bridge.current = {
      receive: (payload) => {
        const state = parseRegiaState(payload);
        if (!state || state.from === ctx.current.clientId) return;
        seenSeq.current = Math.max(seenSeq.current, state.seq);
        if (takesOver(state, mineRef.current)) {
          // Another admin took the Regia: our audio stops, theirs leads.
          mineRef.current = null;
          disposePlayer();
          setOn(false);
          writeOn(eventId, false);
          setLostTo(state.name ?? '');
        }
        const cur = remoteRef.current?.state;
        if (cur && cur.from === state.from && state.seq < cur.seq) return;
        if (!state.on) {
          if (!cur || cur.from === state.from) setRemote(null);
          return;
        }
        setRemote({ state, receivedAt: nowMs() });
      },
      latest: () => {
        const mine = mineRef.current;
        if (!mine?.on) return null;
        // Late arrival: where the song is right now.
        const p = playerRef.current && bandSnap(playerRef.current.snapshot());
        return p ? { ...mine, playing: p.status === 'playing', positionMs: p.positionMs, durationMs: p.durationMs } : mine;
      },
      left: (key) => {
        if (remoteRef.current?.state.from === key) setRemote(null);
      },
    };
  }, [bridge, disposePlayer, eventId, bandSnap]);

  // ── Turning it on and off ────────────────────────────────────────────
  const refs = useMemo(() => songs.map((s) => s.audio).filter((a): a is string => !!a), [songs]);

  // Tonight's song files on this device (shared with the gig's "Audio on this device" card).
  const { audio, audioRef, cached, downloading, check, prepare, clear: clearAudio } = useAudioDownloads(refs, bandId);
  // Saved or taken off the device somewhere else (a song's page, a band left).
  useEffect(() => {
    if (!on) return;
    const changed = () => void check();
    window.addEventListener(SAVED_AUDIO_CHANGED, changed);
    return () => window.removeEventListener(SAVED_AUDIO_CHANGED, changed);
  }, [on, check]);

  const turnOn = useCallback(() => {
    if (!available) return;
    stopPlayer();
    if (!playerRef.current) {
      const player = createPlayer();
      playerRef.current = player;
      player.subscribe(() => playerRef.current === player && onPlayer(player));
    }
    setOn(true);
    setLostTo(null);
    writeOn(eventId, true);
    publish({ on: true });
    // The audio download starts from the effect below (on + tonight's songs).
  }, [available, createPlayer, eventId, publish, onPlayer]);

  const turnOff = useCallback(() => {
    clearAudio();
    if (mineRef.current?.on) publish({ on: false, playing: false });
    mineRef.current = null;
    disposePlayer();
    setOn(false);
    writeOn(eventId, false);
  }, [publish, disposePlayer, eventId, clearAudio]);

  // Back as Regia after a restart mid-gig (never playing).
  useEffect(() => {
    if (available && !on && readOn(eventId)) turnOn();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [available, eventId]);

  // Stage mode closed (or not an admin any more): the audio stops, the band is told.
  useEffect(() => {
    if (available || !on) return;
    if (mineRef.current?.on) publish({ on: false, playing: false });
    mineRef.current = null;
    disposePlayer();
    setOn(false);
  }, [available, on, publish, disposePlayer]);
  useEffect(() => () => playerRef.current?.dispose(), []);

  // Where the sound goes (most tablets have no jack: USB-C to the mixer).
  // A cable pulled out moves it to the speaker: the bar shows it at once.
  const [output, setOutput] = useState<AudioOutput | null>(null);
  const goesOut = useCallback((o: AudioOutput | null) => {
    const now = o && `${o.kind} ${o.name}`;
    const was = routeRef.current;
    if (now !== was.now) routeRef.current = { now, before: was.now ?? now, since: clockNow() };
    setOutput(o);
  }, []);
  useEffect(() => {
    if (!on) {
      goesOut(null);
      return;
    }
    let live = true;
    void setPlaybackSession(true).then(() => currentAudioOutput()).then((o) => live && goesOut(o));
    const off = onAudioOutputChange((o) => {
      if (!live) return;
      goesOut(o);
      // After a call the sound goes back to the cable a moment later than the word of it.
      const tk = takenRef.current;
      if (tk?.ended != null && clockNow() - tk.ended < ROUTE_BACK_MS && sure(tk)) void backRef.current();
    });
    return () => {
      live = false;
      off();
      void setPlaybackSession(false);
    };
  }, [on, goesOut, sure]);

  // New songs in tonight's setlist while on: fetch their audio too.
  useEffect(() => {
    if (on) void prepare();
  }, [on, prepare]);

  // Back online: try the songs that failed for want of internet.
  useEffect(() => {
    if (!on || typeof window === 'undefined') return;
    const back = () => {
      if (Object.values(audioRef.current).some((a) => a.state === 'failed' && a.reason === 'offline')) void prepare();
    };
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, [on, prepare]);

  // While playing: tell the band where the song is every few seconds.
  const status = silenced ? 'playing' : snap.status;
  const playing = status === 'playing';
  useEffect(() => {
    if (!on || !playing) return;
    const id = window.setInterval(() => publish({ on: true }), REGIA_RESEND_MS);
    return () => window.clearInterval(id);
  }, [on, playing, publish]);

  // Play / pause / end reach the band at once.
  const lastStatus = useRef(status);
  useEffect(() => {
    const prev = lastStatus.current;
    lastStatus.current = status;
    if (!on || prev === status || swapRef.current?.op === playOp.current) return;
    if (['playing', 'paused', 'ended', 'ready'].includes(status)) publish({ on: true });
  }, [on, status, publish]);

  // ── Playing ──────────────────────────────────────────────────────────
  /** The recording didn't load: said on the card, and the band has the song with nothing playing. */
  const notLoaded = useCallback((title: string, ref: string, got: { local: boolean; slow?: boolean }) => {
    const known = audioRef.current[ref];
    // Not on the device yet and the link can't stream (Drive on iOS): it's coming, wait.
    const pending = !got.local && online() && (known?.state === 'queued' || known?.state === 'downloading');
    setError({
      kind: 'load',
      title,
      reason: pending
        ? 'pending'
        : got.slow && online()
          ? 'slow'
          : audioFailureFor({ online: online(), downloadReason: known?.state === 'failed' ? known.reason : undefined, local: got.local }),
    });
    publish({ on: true, playing: false, positionMs: 0, durationMs: null });
  }, [publish, audioRef]);

  const begin = useCallback(
    /** `at`: live v2, when position 0 of the file plays (this device's clock); absent: now, from where it is. `from`: not before then. */
    async (song: StartSong, at?: number, from?: number) => {
      const player = playerRef.current;
      if (!player) return false;
      const op = ++playOp.current;
      const current = () => playOp.current === op && playerRef.current === player;
      askedRef.current = [song, at, from];
      const how = howRef.current(ctx.current.songs.find((x) => x.id === song.id) ?? song);
      const sign = song.audio ? soundOf(song.audio, how) : null;
      // Asked again while the last ask for it is on its way: its place goes with it.
      const onWay = startingRef.current?.id === song.id && startingRef.current.op === op - 1 ? startingRef.current.keep : 0;
      const before = player.snapshot();
      // Loaded again only to sound otherwise: asked for by hand, it goes on from its place.
      const stale = fileRef.current === song.id && soundRef.current?.sign !== sign;
      const keep = stale && at == null && ['paused', 'ready', 'playing'].includes(before.status) ? before.positionMs : at == null ? onWay : 0;
      startingRef.current = { op, id: song.id, sign, keep };
      // This is the start: nothing else waits.
      forgetKept();
      giveBack();
      dryRef.current = null;
      setError(null);
      setOpening(false);
      // Counted in again with only the previous recording here: the new one may have come.
      if (fileRef.current !== song.id || stale || ['idle', 'error'].includes(player.snapshot().status) || (at != null && standInRef.current?.id === song.id)) {
        // The card shows this song from now on (also when it can't play: the message is about it).
        loadedRef.current = { id: song.id, title: song.title };
        fileRef.current = null;
        setLoadedId(song.id);
        setStandIn(null);
        if (!song.audio) {
          // No audio: the band still moves to it; nothing plays, and the card says so.
          // The previous song's file goes too, so Play can't send it to the mixer again (audit 06 #8).
          await player.stop(0);
          if (!current()) return false;
          player.unload();
          setError({ kind: 'no-audio', title: song.title });
          publish({ on: true, playing: false, positionMs: 0, durationMs: null });
          return false;
        }
        setOpening(true);
        const got = await loadRecording(player, song.audio, song.songId ?? song.id, current, how, at != null ? MIX_COUNTED_MS : MIX_MS);
        if (!got || !current()) return false;
        setOpening(false);
        // A recording that lasts no time: said, instead of a Play after which nothing happens.
        if (player.snapshot().empty) {
          await player.stop(0);
          if (!current()) return false;
          player.unload();
          setError({ kind: 'load', title: song.title, reason: 'empty' });
          publish({ on: true, playing: false, positionMs: 0, durationMs: null });
          return false;
        }
        // Put back in the setlist while it loaded: on its new row.
        const row = rowRef.current(song.id)!;
        if (got.mix) {
          // It was said ready and its file isn't there: made again, and Play waits.
          void mixes.check();
          // The song before goes too: Play must not bring it back under this title.
          await player.stop(0);
          if (!current()) return false;
          player.unload();
          // Counted in by who leads before its file is made: it joins in when it is.
          if (at != null && inTheMaking(row)) holdPlay(row, 'cue', cueRef.current ? bar1Of(cueRef.current) : at);
          else setError({ kind: 'mix', title: song.title });
          publish({ on: true, playing: false, positionMs: 0, durationMs: null });
          return false;
        }
        if (got.why && got.ok) setStandIn({ id: row, why: got.why, held: at != null });
        localRef.current = got.local;
        if (got.ok) {
          fileRef.current = row;
          holdsSound({ id: row, sign: sign!, split: !!how?.split });
          if (keep > 0) player.seek?.(keep);
        } else {
          notLoaded(song.title, song.audio, got);
          return false;
        }
      }
      if (!current()) return false;
      if (at != null && standInRef.current) {
        publish({ on: true, playing: false, positionMs: 0 });
        return false;
      }
      // Asked for by hand: the previous recording plays, it is not held any more.
      if (standInRef.current?.held) setStandIn({ ...standInRef.current, held: false });
      // Android: the sound comes out a moment after it is asked for, so it is asked that much before (lib/trackStart).
      let lead: number | undefined;
      if (at != null) {
        if (startsLate()) {
          lead = await startLead(audioStart(at, clockNow(), from).waitMs);
          if (!current()) return false;
        }
        const ahead = lead ?? 0;
        // On the shared playhead: wait for the moment, or start late from where the song is.
        const { waitMs, seekMs } = audioStart(at, clockNow(), from);
        // Into the middle of the file: there already when its bar comes.
        if (from != null && waitMs > 0) player.seek?.(seekMs);
        if (waitMs > ahead) await new Promise((r) => setTimeout(r, waitMs - ahead));
        if (!current()) return false;
        player.seek?.(audioStart(at, clockNow() + ahead, from).seekMs);
      }
      // The band is past its end: a file asked there would start again from the top.
      const long = player.snapshot().durationMs;
      if (at != null && long != null && clockNow() - at >= long) {
        setOver({ row: rowRef.current(song.id)!, why: 'late' });
        publish({ on: true, playing: false, positionMs: 0 });
        return false;
      }
      // From here it sounds: what changes now waits for the next Play.
      startingRef.current = null;
      const ok = await (lead == null ? player.play() : player.play(lead));
      // The band is on its way and the sound isn't there to have: a call since the count.
      if (!ok && at != null && current()) takeSound(player, 'pause');
      if (ok && current()) callRef.current = null;
      return ok;
    },
    [publish, giveBack, takeSound, setStandIn, holdsSound, notLoaded, inTheMaking, holdPlay, forgetKept],
  );

  /** `start`, and no longer on its way however it ended. */
  const start = useCallback(
    async (...asked: Parameters<typeof begin>) => {
      const op = playOp.current + 1;
      try {
        return await begin(...asked);
      } finally {
        if (startingRef.current?.op === op) startingRef.current = null;
      }
    },
    [begin],
  );

  /** The loaded song's file again, as it is asked for now, at its place and not playing. Asked twice: loaded once. */
  const loadAgain = useCallback((): Promise<boolean> => {
    const player = playerRef.current;
    const going = swapRef.current?.op === playOp.current ? swapRef.current : null;
    const id = going?.id ?? fileRef.current;
    const song = ctx.current.songs.find((x) => x.id === id);
    const audio = song?.audio;
    if (!player || !song?.id || !audio) return Promise.resolve(false);
    const how = howRef.current(song);
    const sign = soundOf(audio, how);
    if (going?.sign === sign) return going.done;
    const was = player.snapshot();
    const at = going ? going.at : was.status === 'ended' ? 0 : was.positionMs;
    const op = ++playOp.current;
    const current = () => playOp.current === op && playerRef.current === player;
    // What the bar goes on saying meanwhile: the file as it was left.
    const me = { op, id: song.id, sign, at, was: going ? going.was : was.status, done: Promise.resolve(false) };
    swapRef.current = me;
    fileRef.current = null;
    setError(null);
    setOpening(true);
    me.done = (async () => {
      const got = await loadRecording(player, audio, song.songId ?? song.id!, current, how, MIX_MS);
      if (!got || !current()) return false;
      setOpening(false);
      const row = rowRef.current(song.id!)!;
      if (!got.ok) {
        swapRef.current = null;
        player.unload();
        if (got.mix) {
          setError({ kind: 'mix', title: song.title });
          publish({ on: true, playing: false, positionMs: 0, durationMs: null });
        } else notLoaded(song.title, audio, got);
        return false;
      }
      setStandIn(got.why ? { id: row, why: got.why } : null);
      localRef.current = got.local;
      if (at > 0) player.seek?.(at);
      fileRef.current = row;
      holdsSound({ id: row, sign, split: !!how?.split });
      swapRef.current = null;
      setSnap(player.snapshot());
      publish({ on: true });
      return true;
    })();
    return me.done;
  }, [publish, setStandIn, holdsSound, notLoaded]);

  /** The song went on past its end while the sound was away: over here too. */
  const overThere = useCallback(async (player: RegiaPlayer) => {
    giveBack();
    playOp.current += 1;
    const op = playOp.current;
    await player.stop(0);
    if (playOp.current === op && playerRef.current === player) {
      const { durationMs } = player.snapshot();
      setSnap({ status: 'ended', positionMs: durationMs ?? 0, durationMs });
    }
  }, [giveBack]);

  /** Silent, and the band has gone on to another song: this one is over here too, and Play is the band's. */
  const dropTaken = useCallback(() => {
    playOp.current += 1;
    giveBack();
    loadedRef.current = null;
    fileRef.current = null;
    setLoadedId(null);
    setStandIn(null);
    setOpening(false);
    playerRef.current?.unload();
    if (mineRef.current?.on) publish({ on: true, playing: false, positionMs: 0, durationMs: null });
  }, [giveBack, publish, setStandIn]);
  /** With no playhead that says so, a song the band is no longer on. */
  const passed = useCallback(() => {
    const { currentId: cur } = ctx.current;
    return !!takenRef.current && !cueRef.current && !!cur && takenRef.current.id !== cur;
  }, []);

  const cachedNow = useRef(cached);
  cachedNow.current = cached;
  /** The track goes on where the band is now: asked for, or `sure`. Only while the song still plays for the band; nothing else is started. */
  const backInSync = useCallback(async () => {
    const player = playerRef.current;
    const tk = takenRef.current;
    // One at a time; and not again at once when the signal can't.
    if (!player || !tk || tk.jump || comebackRef.current === 'weak') return;
    if (passed()) {
      dropTaken();
      return;
    }
    const { durationMs } = player.snapshot();
    const want = placeNow(tk);
    if (durationMs != null && want >= durationMs) {
      await overThere(player);
      return;
    }
    const asked = askedRef.current;
    if (want < 0 && asked?.[0].id === tk.id) {
      // Not begun yet for the band: it waits for its moment.
      await start(...asked);
      return;
    }
    // It streams, and the song has come down since: from this device now.
    const here = ctx.current.songs.find((s) => s.id === tk.id);
    const otherwise = !!here?.audio && soundRef.current?.sign !== soundOf(here.audio, howRef.current(here));
    if (here?.id && here.audio && (otherwise || (!localRef.current && cachedNow.current.has(here.audio)))) {
      fileRef.current = null;
      await start({ id: here.id, songId: here.songId, title: here.title, audio: here.audio }, clockNow() - want);
      return;
    }
    const op = playOp.current;
    tk.seen = want;
    if (localRef.current) {
      tk.ours = true;
      player.seek?.(want);
    } else {
      jump(player, tk, jumpTook.current);
      if (!tk.jump) return;
    }
    const ok = await player.play();
    if (playOp.current !== op || playerRef.current !== player) return;
    const going = tk.jump as Taken['jump'];
    if (going) {
      if (!ok && !going.held && takenRef.current === tk) endJump(tk, false);
    } else if (ok && tk.ours && takenRef.current === tk && !player.snapshot().waiting) giveBack();
    else if (!ok && takenRef.current === tk) tk.ours = false;
    else if (!ok && !takenRef.current) takeSound(player, 'pause');
  }, [placeNow, overThere, start, giveBack, takeSound, dropTaken, passed, jump, endJump]);

  // The system's own word (iPhone, iPad): the only one that says a call began and ended. The app seen again says nothing.
  backRef.current = backInSync;
  useEffect(() => {
    if (!on) return;
    const off = onAudioInterruption((e) => {
      const tk = takenRef.current;
      if (e.state === 'began') {
        spoil();
        if (tk) tk.ended = undefined; // another one: the last one's end says nothing now
        if (tk && comebackRef.current) endJump(tk, false);
        callRef.current ??= { output: tk ? tk.output : outputBefore() };
        if (tk?.why === 'pause' && clockNow() - tk.at < SAME_CALL_MS) tk.why = 'system';
        else if (playerRef.current?.snapshot().status === 'playing') takeSound(playerRef.current, 'system');
        return;
      }
      callRef.current = null;
      if (tk?.why !== 'system' || !e.resume) return;
      tk.ended = clockNow();
      void currentAudioOutput().then((o) => {
        if (takenRef.current !== tk) return;
        goesOut(o);
        if (sure(tk)) void backRef.current();
      });
    });
    return off;
  }, [on, takeSound, outputBefore, goesOut, sure, endJump, spoil]);

  // Playing: is it moving? Silent: is the song over by now?
  useEffect(() => {
    if (!on || !playing) return;
    let last = -1;
    let still = 0;
    const id = window.setInterval(() => {
      const player = playerRef.current;
      if (!player) return;
      const s = player.snapshot();
      const tk = takenRef.current;
      if (tk) {
        if (s.durationMs != null && placeNow(tk) >= s.durationMs) void overThere(player);
        else {
          // Nothing comes at all.
          if (tk.jump && !tk.jump.held && clockNow() - tk.jump.at > JUMP_MS) {
            endJump(tk, true);
            player.pause();
          }
          look((n) => n + 1);
        }
        return;
      }
      if (s.waiting) {
        still = 0;
        const since = (dryRef.current ??= clockNow());
        if (clockNow() - since >= DRY_MS) takeSound(player, 'stall', since);
        return;
      }
      still = s.status === 'playing' && s.positionMs === last ? still + LOOK_MS : 0;
      last = s.positionMs;
      if (still >= STILL_MS) takeSound(player, 'still', clockNow() - STILL_MS);
    }, LOOK_MS);
    return () => window.clearInterval(id);
  }, [on, playing, silenced, placeNow, overThere, takeSound, endJump]);

  // The signal couldn't: worth asking again once something changed, or in a while.
  const heldAudio = songs.find((s) => s.id === loadedId)?.audio;
  const savedNow = !!heldAudio && cached.has(heldAudio);
  useEffect(() => {
    if (comeback !== 'weak') return;
    const again = () => setComeback(null);
    if (savedNow) {
      again();
      return;
    }
    const id = window.setTimeout(again, WEAK_MS);
    window.addEventListener('online', again);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('online', again);
    };
  }, [comeback, savedNow, setComeback]);

  /** Play song `i` of the live order: it becomes everyone's current song, and its audio plays here. `now`: asked for without the count-in. */
  const play = useCallback(
    async (i: number, now = false) => {
      const song = ctx.current.songs[i];
      if (!on || !song?.id || callOff(song.id)) return;
      if (!leadsRef.current) {
        askLead({ index: i, now });
        return;
      }
      ctx.current.select(i);
      if (inTheMaking(song.id)) {
        setError(null);
        holdPlay(song.id, now ? 'now' : 'play');
        return;
      }
      cueRef.current = null;
      await start({ id: song.id, songId: song.songId, title: song.title, audio: song.audio });
    },
    [on, start, askLead, inTheMaking, holdPlay, callOff],
  );

  /** The song that didn't load, asked for again: at its place when it follows the band's playhead. */
  const tryAgain = useCallback(async () => {
    const asked = askedRef.current;
    if (!on || !asked) return;
    const i = ctx.current.songs.findIndex((s) => s.id === asked[0].id);
    if (i < 0 || (asked[1] != null && cueRef.current?.songId === asked[0].id)) await start(...asked);
    else await play(i);
  }, [on, play, start]);

  // What went wrong is said until the band goes on, or until it is no longer so (its audio came, or the signal).
  const errorOn = useRef<{ error: RegiaError; song: string | null } | null>(null);
  useEffect(() => {
    if (!error) {
      errorOn.current = null;
      return;
    }
    const cur = currentId ?? null;
    if (errorOn.current?.error !== error) errorOn.current = { error, song: cur };
    else if (putBack && errorOn.current.song === putBack.from && cur === putBack.to) errorOn.current.song = cur;
    // Said a moment before the band's song is the one it is about.
    else if ((error.kind === 'load' || error.kind === 'no-audio') && cur === loadedId) errorOn.current.song = cur;
    const file = songs.find((s) => s.id === loadedId)?.audio;
    const over =
      errorOn.current.song !== cur ||
      (error.kind === 'no-audio' && !!file) ||
      (error.kind === 'load' && error.reason !== 'empty' && !!file && cached.has(file));
    if (over) setError(null);
  }, [error, currentId, putBack, songs, loadedId, cached]);
  useEffect(() => {
    if (error?.kind !== 'load' || error.reason !== 'offline') return;
    const back = () => setError(null);
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, [error]);

  /** Play / pause the song in the player (or play the current song when none is loaded). */
  const toggle = useCallback(async () => {
    const player = playerRef.current;
    if (!on || !player) return;
    if (takenRef.current && !passed()) {
      await backInSync();
      return;
    }
    if (takenRef.current) dropTaken();
    const s = player.snapshot().status;
    if (s === 'playing') {
      player.pause();
      return;
    }
    const { songs: list, currentId: cur } = ctx.current;
    if (callOff(cur ?? undefined)) return;
    // Standby: sound to the mixer needs the lead (Pause above never does).
    if (!leadsRef.current) {
      askLead({ index: Math.max(0, list.findIndex((x) => x.id === cur)) });
      return;
    }
    if (inTheMaking(cur ?? undefined)) {
      setError(null);
      // Left paused: it goes on from there once it is made. Else it starts as any Play.
      const midway = s === 'paused' || (s === 'ready' && player.snapshot().positionMs > 0);
      holdPlay(cur!, loadedRef.current?.id === cur && midway ? 'toggle' : 'play');
      return;
    }
    // Its file is on the way in again, or sounds otherwise than asked: that first, at its place.
    const row = list.find((x) => x.id === cur);
    const coming = swapRef.current?.op === playOp.current && swapRef.current.id === cur;
    const otherwise = fileRef.current === cur && !!row?.audio && soundRef.current?.sign !== soundOf(row.audio, howRef.current(row));
    if ((coming || otherwise) && !(await loadAgain())) return;
    // A song is loaded but the band moved on: play the current song instead.
    if (fileRef.current && fileRef.current === cur && (coming || otherwise || (s !== 'idle' && s !== 'error'))) {
      if (standInRef.current?.held) setStandIn({ ...standInRef.current, held: false });
      // The band's playhead went on while it was paused here: from where the band is.
      if (cueRef.current?.songId === cur && standInRef.current?.id !== cur) {
        const want = clockNow() - cueRef.current.zeroAt;
        const { status: left, durationMs: long } = player.snapshot();
        // Past its end: playing it would start it from the top, minutes late.
        if (left !== 'ended' && long != null && want >= long) {
          setOver({ row: cur!, why: 'late' });
          return;
        }
        player.seek?.(Math.max(0, want));
      }
      forgetKept();
      await player.play();
      return;
    }
    const i = Math.max(0, list.findIndex((x) => x.id === cur));
    await play(i);
  }, [on, play, askLead, setStandIn, backInSync, dropTaken, passed, loadAgain, inTheMaking, holdPlay, callOff, forgetKept]);

  /** Pause this device's file; silent, it stays so and is paused where the band is. */
  const pause = useCallback(() => {
    forgetKept();
    const player = playerRef.current;
    if (!player) return;
    const tk = takenRef.current;
    if (!tk) {
      if (player.snapshot().status === 'playing') player.pause();
      return;
    }
    playOp.current += 1;
    const want = placeNow(tk);
    giveBack();
    player.pause();
    player.seek?.(Math.max(0, want));
    setSnap(player.snapshot());
  }, [placeNow, giveBack]);

  /**
   * A key pressed outside the app, looked at before it does anything: `steady` when the output is the one of before.
   * A cable pulled out or a speaker gone pauses the player too, and nobody pressed anything.
   */
  const lookAtOutput = useCallback(async () => {
    const was = outputBefore();
    await new Promise((r) => setTimeout(r, KEY_LOOK_MS));
    goesOut(await currentAudioOutput());
    const { now, since } = routeRef.current;
    return { steady: now === was && clockNow() - since >= ROUTE_MS, output: now };
  }, [outputBefore, goesOut]);

  /** This device goes silent, the song goes on for the band. */
  const goSilent = useCallback(() => {
    const player = playerRef.current;
    if (!player || takenRef.current || player.snapshot().status !== 'playing') return;
    takeSound(player, 'pause');
    player.pause();
  }, [takeSound]);

  /** Stops asked so far: a start that was under way is over (a file removed meanwhile is let go then). */
  const [halts, setHalts] = useState(0);
  /** The file stops here; what waits for another song than `only` (a playhead that stopped) goes on waiting. */
  const halt = useCallback(
    async (only?: string | null) => {
      // A song still loading doesn't start after Stop either.
      playOp.current += 1;
      setOpening(false);
      if (only === undefined) forgetKept();
      else {
        if (keptRef.current?.row === only) setKept(null);
        setOver((o) => (o?.row === only ? null : o));
      }
      cueRef.current = null;
      giveBack();
      await playerRef.current?.stop();
      setHalts((n) => n + 1);
    },
    [giveBack, forgetKept, setKept],
  );
  const stop = useCallback(() => halt(), [halt]);
  /** While the file of a playhead that stopped fades out: a kept Play waits for the silence. */
  const fadingRef = useRef(false);
  const [fading, setFading] = useState(false);

  // The song in the player has a new row: the same file, going on (before the cue on that row is read).
  useLayoutEffect(() => {
    if (!putBack || !loadedRef.current) return;
    const { from, to } = putBack;
    if (loadedRef.current.id !== from) return;
    loadedRef.current = { ...loadedRef.current, id: to };
    if (fileRef.current === from) fileRef.current = to;
    if (takenRef.current?.id === from) takenRef.current.id = to;
    if (cueRef.current?.songId === from) cueRef.current = { ...cueRef.current, songId: to };
    if (standInRef.current?.id === from) setStandIn({ ...standInRef.current, id: to });
    if (soundRef.current?.id === from) holdsSound({ ...soundRef.current, id: to });
    if (askedRef.current?.[0].id === from) askedRef.current = [{ ...askedRef.current[0], id: to }, askedRef.current[1], askedRef.current[2]];
    setLoadedId(to);
    if (keptRef.current?.row === from) setKept({ ...keptRef.current, row: to });
    if (mineRef.current?.on) publish({ on: true });
  }, [putBack, publish, setStandIn, holdsSound]);

  useEffect(() => (on ? followStartOutput() : undefined), [on]);

  // Live v2: the file follows the shared playhead (Play counted in, Sync here, Stop).
  const cueKey = cue ? `${cue.songId}:${Math.round(cue.zeroAt)}:${cue.startAt != null ? Math.round(cue.startAt) : ''}` : null;
  const cueNow = useRef(cue);
  cueNow.current = cue;
  useEffect(() => {
    if (!on) return;
    const next = cueNow.current;
    const prev = cueRef.current;
    if (!next) {
      // The playhead stopped: so does a file that was playing on it. Play on another song is what stopped it, often:
      // that one goes on waiting (a Stop pressed drops it: stop, dropKept).
      if (prev) {
        fadingRef.current = true;
        setFading(true);
        void halt(prev.songId).finally(() => {
          fadingRef.current = false;
          setFading(false);
        });
      }
      return;
    }
    // The same cue, its count-in over and gone: nothing moved.
    if (prev && prev.songId === next.songId && Math.round(prev.zeroAt) === Math.round(next.zeroAt) && (next.startAt == null || next.startAt === prev.startAt)) {
      cueRef.current = next;
      return;
    }
    const song = ctx.current.songs.find((s) => s.id === next.songId);
    // A new count takes the song's file as it is now. Replaced since the start under way and the new one not on
    // this device yet: the one already loaded sounds.
    const pending = startingRef.current;
    const under = pending && pending.op === playOp.current && pending.id === next.songId ? askedRef.current : null;
    if (under && song?.audio && under[0].audio !== song.audio && fileRef.current === song.id && !cachedNow.current.has(song.audio)) {
      cueRef.current = next;
      void start(under[0], next.zeroAt, next.startAt);
      return;
    }
    // A song with no file: the band plays on the count-in alone (no error card every time).
    if (!song?.id || !song.audio) {
      // Its file removed from another phone while it plays: it goes on to its end, or to Stop.
      const sounding = !!song?.id && prev?.songId === song.id && fileRef.current === song.id && playerRef.current?.snapshot().status === 'playing';
      if (prev && !sounding) void stop();
      return;
    }
    // Silent here, and the playhead set again a little: still silent. Counted in again, it is a Play.
    if (takenRef.current?.id === song.id && prev?.songId === song.id && (next.startAt ?? next.zeroAt) <= clockNow()) {
      cueRef.current = next;
      publish({ on: true });
      return;
    }
    const player = playerRef.current;
    const snapNow = player?.snapshot();
    // The previous recording, started by hand, has other bars: left where it is, until the song is counted in again.
    const older = standInRef.current?.id === song.id;
    if (prev && prev.songId === song.id && fileRef.current === song.id && snapNow?.status === 'playing' && !(older && (next.startAt ?? next.zeroAt) > clockNow())) {
      // Same song, moved (Sync here): back on the playhead if it drifted.
      cueRef.current = next;
      if (older) return;
      // Resume, its count-in heard after it (this device just opened Live): silent until its bar.
      if (next.startAt != null && next.startAt > clockNow()) {
        const file = { id: song.id, songId: song.songId, title: song.title, audio: song.audio };
        void player!.stop(0).then(() => {
          if (cueRef.current === next) void start(file, next.zeroAt, next.startAt);
        });
        return;
      }
      const want = clockNow() - next.zeroAt;
      if (Math.abs(want - snapNow.positionMs) > CUE_DRIFT_MS) player?.seek?.(Math.max(0, want));
      publish({ on: true });
      return;
    }
    cueRef.current = next;
    void start({ id: song.id, songId: song.songId, title: song.title, audio: song.audio }, next.zeroAt, next.startAt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, cueKey, start, halt, publish]);

  // Silent, and the band moves on by hand.
  useEffect(() => {
    if (on && passed()) dropTaken();
  }, [on, currentId, dropTaken, passed]);

  /** The song after the one loaded (or the current one), struck-off songs skipped. */
  const nextIndex = useMemo(() => {
    const at = songs.findIndex((s) => s.id === (loadedId ?? currentId));
    // The song played was removed from the setlist: next is the one the band is on now.
    if (at < 0) {
      const now = songs.findIndex((s) => s.id === currentId);
      return now < 0 ? null : now;
    }
    const n = stepOver(songs, at, 1, skipped ?? new Set());
    return n === at ? null : n;
  }, [songs, loadedId, currentId, skipped]);

  /**
   * Play a song from the repertoire that isn't in tonight's setlist: it is
   * added to the gig's setlist right after the current song (saved, so it
   * also shows in the gig afterwards), everyone jumps to it, and it plays.
   * One guarded save (188): written only over the setlist as shown here (row
   * ids), so a song another admin removed meanwhile never comes back. Changed
   * meanwhile: nothing is written, the setlist reloads and the answer is
   * 'changed' (the picker opens again on the latest list). Checked against
   * the stored rows; written in the live order (a move here not saved yet is
   * saved with it, so its own pending save is dropped).
   */
  const playExtra: (song: RegiaExtraSong) => Promise<boolean | 'changed'> = useCallback(
    async (song: RegiaExtraSong): Promise<boolean | 'changed'> => {
      // Locked in Live, the setlist is not added to: the pick waits for the unlock (the sheet may be open already).
      if (lockGate(() => void playExtra(song))) return false;
      const { setlistId: list, songs: ordered, stored, pendingOrder: pendingNow, clearPendingOrder: dropPending, currentId: cur, jumpTo: jump } = ctx.current;
      if (!on || !list) return false;
      if (!leadsRef.current) {
        askLead({ extra: song });
        return false;
      }
      setError(null);
      // The order save pending now is the one this save includes; a move made while it runs isn't.
      const pendingAtStart = pendingNow?.() ?? null;
      const asStored = stored
        .filter((s) => s.id && s.songId)
        .map((s) => ({ id: s.id!, song_id: s.songId!, set_number: s.setNumber ?? 1 }));
      // The song playing may have been removed meanwhile (still shown until it ends): never saved back, its place counts.
      const inStore = new Set(asStored.map((s) => s.id));
      const shown = ordered.filter((s) => s.id && s.songId).map((s) => ({ id: s.id!, songId: s.songId!, setNumber: s.setNumber ?? 1 }));
      const saved = shown.filter((s) => inStore.has(s.id));
      // With nothing current, or a spare: the setlist's last, never among the Spares (366).
      const reserve = new Set(stored.filter((s) => s.spare).map((s) => s.id));
      const curAt = cur && reserve.has(cur) ? -1 : shown.findIndex((s) => s.id === cur);
      const inSets = saved.filter((s) => !reserve.has(s.id)).length || saved.length;
      const insertAt = curAt >= 0 ? shown.slice(0, curAt + 1).filter((s) => inStore.has(s.id)).length : inSets;
      const at = curAt >= 0 ? Math.max(0, insertAt - 1) : inSets - 1;
      const setNumber = saved[at]?.setNumber ?? 1;
      const entries = [
        ...saved.slice(0, insertAt).map((s) => ({ id: s.id, song_id: s.songId, set_number: s.setNumber })),
        { song_id: song.id, set_number: setNumber },
        ...saved.slice(insertAt).map((s) => ({ id: s.id, song_id: s.songId, set_number: s.setNumber })),
      ];
      const reload = () => {
        try {
          window.dispatchEvent(new CustomEvent(SETLIST_ORDER_SAVED, { detail: { setlistId: list } }));
        } catch {
          /* no window */
        }
      };
      // Order saves wait until this one's answer is in (useStageLive): checked
      // against the rows before it, they'd be refused (and roll back) meanwhile.
      const release = ctx.current.holdOrderSaves?.() ?? (() => {});
      holds.current.add(release);
      const done = () => {
        holds.current.delete(release);
        release();
      };
      // An order made here and not sent yet is in this save.
      const me = deviceAccount();
      const waits = waitingLiveOrder(me, list);
      let res: Awaited<ReturnType<typeof replaceSetlistSongs>>;
      try {
        res = await overMine((expected: SetlistExpected) => replaceSetlistSongs(list, entries, { expected }), { songs: asStored }, waits ? versionsUnder(waits) : undefined, entries);
      } catch (e) {
        done();
        throw e;
      }
      if (res.error) {
        done();
        setError({ kind: 'insert' });
        return false;
      }
      if (res.conflict) {
        done();
        setError({ kind: 'changed' });
        reload();
        return 'changed';
      }
      if (waits && me) dropLiveOrder(me, waits);
      const known = new Set(saved.map((s) => s.id));
      const added = res.rows?.find((r) => !known.has(r.id) && r.song_id === song.id);
      // A move made while this was saving (another pending order than at the
      // start): kept, with the new song right after the current one, and
      // saved against the rows as they are now. Otherwise the live order is
      // saved (with the new song): its pending order save would only conflict.
      const pendingAfter = ctx.current.pendingOrder?.() ?? null;
      const moved = !!added && !!res.rows && !!pendingAfter && pendingAfter !== pendingAtStart && !!ctx.current.rebasePendingOrder;
      if (!moved) dropPending?.(pendingAtStart);
      reload();
      // Saved, but the new row's id didn't come back (a database without 188): it shows after the reload.
      if (!added || !res.rows) {
        done();
        return false;
      }
      const rowsAfter = res.rows.map((r) => ({ id: r.id, songId: r.song_id, setNumber: r.set_number ?? 1 }));
      let order = res.rows.map((r) => r.id);
      if (moved) {
        // The moved order (the server wrote the live order plus the new row,
        // so it has every other row), with the new row where the server put
        // it: right after the song current when it was picked, else last.
        const ids = new Set(order);
        const kept = pendingAfter!.filter((id) => ids.has(id) && id !== added.id);
        const afterCur = cur && !reserve.has(cur) ? kept.indexOf(cur) : -1;
        const insertAt = afterCur >= 0 ? afterCur + 1 : kept.filter((id) => !reserve.has(id)).length;
        order = [...kept.slice(0, insertAt), added.id, ...kept.slice(insertAt)];
      }
      jump(added.id, order, rowsAfter);
      if (moved) ctx.current.rebasePendingOrder!(order, rowsAfter);
      done();
      return start({ id: added.id, songId: song.id, title: song.title, audio: song.audio });
    },
    [on, start, askLead],
  );

  /**
   * The next song after the one shown (loaded, or else the current one) that
   * can play here: it has audio, isn't struck off, and its link didn't fail.
   */
  const nextPlayable = useMemo(() => {
    const at = songs.findIndex((s) => s.id === (loadedId ?? currentId));
    let from = at < 0 ? Math.max(0, songs.findIndex((s) => s.id === currentId)) : at + 1;
    // It stops before the Spares; on a spare, what comes next is back in the setlist (366).
    const here = songs.findIndex((s) => s.id === (loadedId ?? currentId));
    if (songs[here]?.spare) from = stepOver(songs, here, 1, skipped ?? new Set());
    for (let i = from; i < songs.length && !songs[i].spare; i++) {
      const s = songs[i];
      if (!s.audio || !s.id || skipped?.has(s.id)) continue;
      const a = audio[s.audio];
      if (a?.state === 'failed' && !cached.has(s.audio)) continue;
      return i;
    }
    return null;
  }, [songs, loadedId, currentId, skipped, audio, cached]);

  /** Songs whose audio couldn't come down, and why (in setlist order). */
  const failed = useMemo(() => {
    const seen = new Set<string>();
    const out: { title: string; reason: AudioFailure }[] = [];
    for (const s of songs) {
      const a = s.audio ? audio[s.audio] : undefined;
      if (!s.audio || a?.state !== 'failed' || seen.has(s.audio)) continue;
      seen.add(s.audio);
      out.push({ title: s.title, reason: a.reason });
    }
    return out;
  }, [songs, audio]);

  // The lead taken (Take the lead after Play on standby): what waited plays now, moving the band.
  // Turned off or Stage closed meanwhile: it is forgotten.
  useEffect(() => {
    const wait = waitingLead.current;
    if (!wait) return;
    if (!on) {
      waitingLead.current = null;
      setLeadAsk(null);
      return;
    }
    if (!leads) return;
    waitingLead.current = null;
    setLeadAsk(null);
    if ('extra' in wait) return void playExtra(wait.extra);
    const i = ctx.current.songs.findIndex((s) => !!s.id && s.id === wait.row);
    if (i < 0) setError({ kind: 'changed' });
    // (Not made yet: it waits for its file first, never a count over silence.)
    else if (wait.now || inTheMaking(wait.row) || !startWith.current?.(i)) void play(i, wait.now);
  }, [leads, on, play, playExtra, inTheMaking]);

  // What makes a kept Play nobody's any more, seen as it happens: the app away or the phone locked, the time gone by,
  // another output, another key or click side. (A call: the system's word, above.)
  useEffect(() => {
    if (!on) return;
    const hidden = () => {
      if (document.hidden) spoil();
    };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', spoil);
    const native = Capacitor.isNativePlatform() ? App.addListener('appStateChange', ({ isActive }) => !isActive && spoil()) : null;
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', spoil);
      void native?.then((h) => h.remove());
    };
  }, [on, spoil]);
  useEffect(() => {
    if (!kept || kept.off) return;
    const id = window.setTimeout(spoil, Math.max(0, kept.until - clockNow()) + 1);
    return () => window.clearTimeout(id);
  }, [kept, spoil]);
  const keptSong = kept ? songs.find((s) => s.id === kept.row) : undefined;
  const keptSign = keptSong?.audio ? soundOf(keptSong.audio, howOf(keptSong)) : null;
  useEffect(() => {
    if (kept && !kept.off && (keptSign !== kept.sign || (kept.output != null && routeRef.current.now !== kept.output))) spoil();
  }, [kept, keptSign, output, spoil]);

  // Its file is there: started once if everything is still as at the tap, else let go and said.
  const keptMix = kept ? mixOf(kept.row) : null;
  useEffect(() => {
    if (!kept || keptMix === 'preparing' || keptMix === 'later' || fadingRef.current) return;
    setKept(null);
    // It couldn't be made: the bar says why, and nothing starts by surprise later.
    if (keptMix !== 'ready') return;
    const i = ctx.current.songs.findIndex((s) => s.id === kept.row);
    if (i < 0) return;
    const player = playerRef.current;
    const cue = cueRef.current;
    const asked = askedRef.current;
    const still =
      !kept.off && !document.hidden && !callRef.current && clockNow() <= kept.until && keptSign === kept.sign && (kept.output == null || routeRef.current.now === kept.output);
    if (kept.then === 'cue') {
      // Nothing at all once the band has stopped or gone on.
      if (asked?.[0].id !== kept.row || cue?.songId !== kept.row) return;
      if (still) void start(...asked);
      else setOver({ row: kept.row, why: 'late' });
      return;
    }
    // Another song sounds, here, on the band's playhead or on another phone: it is never cut.
    const sounding = player?.snapshot().status === 'playing' || (!!cue && cue.songId !== kept.row) || !!remoteRef.current?.state.playing;
    if (!still || sounding || byBand.current) setOver({ row: kept.row, why: 'ready' });
    else if (kept.then === 'toggle') {
      if (cue?.songId === kept.row && clockNow() - bar1Of(cue) > KEPT_JOIN_MS) setOver({ row: kept.row, why: 'late' });
      else void toggle();
    } else if (kept.then === 'now' || !startWith.current?.(i)) void play(i, kept.then === 'now');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when its file is there
  }, [kept, keptMix, fading]);
  // The band went on to another song, or another phone leads: that Play is over.
  useEffect(() => {
    if (keptRef.current && currentId && keptRef.current.row !== currentId) setKept(null);
    setOver((o) => (o && currentId && o.row !== currentId ? null : o));
  }, [currentId, setKept]);
  useEffect(() => {
    if (leads) return;
    if (keptRef.current && keptRef.current.then !== 'cue') setKept(null);
    setOver((o) => (o?.why === 'ready' ? null : o));
  }, [leads, setKept]);

  const readiness: RegiaReadiness = useMemo(() => regiaReadiness(songs, cached), [songs, cached]);
  const otherRegia = remote && remote.state.on ? remote : null;
  const thereRow = otherRegia ? rowHere(otherRegia.state.songId) : null;
  const playingThere = useMemo(() => (otherRegia && thereRow !== otherRegia.state.songId ? { ...otherRegia, state: { ...otherRegia.state, songId: thereRow } } : otherRegia), [otherRegia, thereRow]);

  const front: (typeof songs)[number] | undefined = (kept ? songs.find((s) => s.id === kept.row) : undefined) ?? songs.find((s) => s.id === loadedId) ?? songs[here];
  const frontHow = on && front ? howOf(front) : null;
  const frontJob = front && frontHow && mustBeMade(frontHow) ? { ref: front.audio!, songId: front.songId ?? front.id, how: frontHow } : null;
  const said = frontJob ? mixes.state(frontJob) : 'ready';
  // In front now: it is being made.
  const frontState = said === 'later' ? 'preparing' : said;
  const mix: RegiaMix | null = front && frontJob && frontState !== 'ready' ? { title: front.title, state: frontState, key: frontHow!.shift ? frontHow!.plan!.key : null, to: frontHow!.shift ? front.key : undefined } : null;
  /** This song's file isn't made yet: Play waits. */
  const waits = (i: number) => {
    const s = songs[i];
    const how = on && s ? howOf(s) : null;
    return !!how && mustBeMade(how) && mixes.state({ ref: s.audio!, how }) !== 'ready';
  };
  // The loaded file follows what is asked for now (stereo, the setlist's key). What sounds is never cut: it changes
  // at the next Play. A song stopped or paused, or still counted in, is loaded again at once, when its file is made.
  const held = songs.find((s) => s.id === loadedId);
  const wanted = on && held?.audio ? howOf(held) : null;
  const wantedSign = on && held?.audio ? soundOf(held.audio, wanted) : null;
  const otherwise = !!wantedSign && sound?.id === loadedId && sound.sign !== wantedSign;
  const made = !wanted || !mustBeMade(wanted) || mixes.state({ ref: held!.audio!, how: wanted }) === 'ready';
  useEffect(() => {
    if (!wantedSign) return;
    const pending = startingRef.current;
    if (pending && pending.op === playOp.current) {
      // Asked again for another key or click. Not for another file: the one asked for is the one that sounds.
      const asked = askedRef.current;
      if (pending.id === loadedId && pending.sign !== wantedSign && asked && asked[0].audio === held!.audio) void start(...asked);
      return;
    }
    if (takenRef.current || !made) return;
    const flying = swapRef.current?.op === playOp.current ? swapRef.current : null;
    if (flying ? flying.sign !== wantedSign : otherwise && (status === 'paused' || status === 'ready')) void loadAgain();
  }, [wantedSign, otherwise, made, status, loadedId, start, loadAgain]);
  // Said to the band: the count over this file may leave its click to the file's own drums.
  const readyToken =
    on && held?.audio && fileRef.current === loadedId && sound?.id === loadedId && sound.sign === wantedSign && standIn?.id !== loadedId && !silenced && !opening && ['ready', 'paused', 'playing', 'ended'].includes(snap.status)
      ? drumsToken(held.trackPlan, held.audio, held)
      : null;
  holdsRef.current = readyToken && loadedId ? { row: loadedId, token: readyToken } : null;
  const saidHolds = useRef<string | null>(null);
  useEffect(() => {
    if (saidHolds.current === readyToken) return;
    saidHolds.current = readyToken;
    if (on) publish({ on: true });
  }, [on, readyToken, publish]);
  // Removed from its song meanwhile: what sounds, or is on its way (counted in, loading), goes on; at rest, the
  // file is let go, so Play can't send it again.
  const removed = on && !!held && !held.audio && fileRef.current === loadedId;
  useEffect(() => {
    if (!removed || status === 'playing' || status === 'loading' || startingRef.current?.op === playOp.current) return;
    playOp.current += 1;
    fileRef.current = null;
    playerRef.current?.unload();
    publish({ on: true, playing: false, positionMs: 0, durationMs: null });
  }, [removed, status, publish, halts]);
  // The click goes on the right while the song in front has its own there, or the one sounding still does.
  const clickRight = !!(songs[here] && howOf(songs[here])?.split);
  const clickThere = clickRight || (status === 'playing' && !!sound?.split);
  useEffect(() => {
    setClickRight(clickThere);
    return () => setClickRight(false);
  }, [clickThere]);

  // Ready now: what Play said about it is over.
  useEffect(() => {
    if (!mix) setError((e) => (e?.kind === 'mix' ? null : e));
  }, [!mix]); // eslint-disable-line react-hooks/exhaustive-deps

  // Read again with nothing asked for: silent, and the bar says what it said, so a tap is a Play, not lost.
  const swap = swapRef.current?.op === playOp.current ? swapRef.current : null;

  return {
    /** This device can be the Regia (an admin in Stage mode of a band gig). */
    available,
    on,
    turnOn,
    turnOff,
    /** Name of the admin whose device is the Regia now (when it isn't this one). */
    heldBy: on ? null : otherRegia ? otherRegia.state.name ?? '' : null,
    /** The Regia passed to this admin (shown once on this device). */
    lostTo,
    dismissLost: () => setLostTo(null),
    readiness,
    /** Downloads in progress: songs done, of how many, overall 0–1. */
    downloading,
    cached,
    /** Each song file's state on this device (by songs.audio_url). */
    audio,
    /** Songs whose audio couldn't be downloaded, and why. */
    failed,
    /** Still finding out which songs are already on this device (just turned on). */
    checking: on && refs.length > 0 && Object.keys(audio).length === 0,
    /** Download again the songs that failed. */
    retry: prepare,
    /** Index of the next song that can play here (null: none). */
    nextPlayable,
    error,
    tryAgain,
    mix,
    waits,
    /** Not every track of this setlist fits on the device at once. */
    tracksDontFit: on && mixes.full(),
    /** The file as it is, for this song, because it was asked for. */
    playAsItIs: () => {
      const id = front?.songId ?? front?.id;
      setError(null);
      if (id) setAsItIsFor((was) => new Set(was).add(id));
    },
    retryMix: () => frontJob && mixes.retry(frontJob),
    /** Back to stereo, from the label beside Play. Null: no click on the right here. */
    stereo: clickRight ? () => {
      setTrackOutput('stereo');
      setOutputs((n) => n + 1);
    } : null,
    /** The song sounding was loaded otherwise: what changes at the next Play. */
    nextPlay: otherwise && status === 'playing' && !opening ? (sound!.split && !wanted?.split ? ('stereo' as const) : ('change' as const)) : null,
    /** The song loaded plays its previous recording: why the new one doesn't. */
    previous: standIn && standIn.id === loadedId ? standIn.why : null,
    /** …and it is ready but silent: the band's count doesn't start it, `toggle` does. */
    previousHeld: !!standIn?.held && standIn.id === loadedId,
    /** Where this device's sound comes out (native apps; null in a browser). */
    output,
    /** The output isn't fit for a gig: the device's speaker, or Bluetooth. */
    outputWarning: outputWarning(output),
    /** The player on this device. */
    status: swap ? (swap.was === 'paused' || swap.was === 'ended' ? swap.was : ('ready' as const)) : opening ? ('loading' as const) : status,
    /** The row whose Play waits for its file (it starts by itself); Stop takes it back. */
    kept: kept?.row ?? null,
    /** It still starts by itself when its file is there. */
    keptPlays: !!kept && !kept.off,
    keptAsks: kept?.asks ?? 0,
    /** Stop pressed: what waits is taken back. */
    dropKept: forgetKept,
    /** A kept Play let go: the song is ready and waits for a tap, or its track was too late to join the band. */
    over: over && mixOf(over.row) === 'ready' ? { why: over.why, title: songs.find((s) => s.id === over.row)?.title ?? '', canRestart: leads } : null,
    byBand,
    /** It plays for the band with no sound here (a call, the cable, no signal): `toggle` brings it back in its place. */
    silenced: silenced && !opening,
    /** Silent, streamed: Back in sync is under way (`going`), or the signal is too weak for it now (`weak`). */
    comeback,
    backInSync,
    positionMs: bandSnap(snap).positionMs,
    durationMs: snap.durationMs,
    loadedId,
    nextIndex,
    play,
    toggle,
    pause,
    lookAtOutput,
    goSilent,
    stop,
    playExtra,
    /**
     * Play asked while another admin leads (standby): the song waiting (-1: one added on stage),
     * until the lead is taken (then it plays) or `cancelLeadAsk`. The UI asks "Take the lead?".
     */
    leadAsk,
    cancelLeadAsk,
    /** Set by Live: how a song waiting for the lead starts, as any other Play. */
    startWith,
    /** What the Regia (another device) is playing, for the musicians' "Now playing". */
    nowPlaying: !on && playingThere?.state.songId ? playingThere : null,
    /** A phone plays the songs' files, this one or another. */
    anywhere: on || !!otherRegia,
    /** What the phone that plays holds ready (drumsToken), and whether it sounds. */
    heard: on ? { holds: readyToken, playing: snap.status === 'playing' && !silenced } : otherRegia ? { holds: otherRegia.state.holds ?? null, playing: otherRegia.state.playing } : null,
  };
}

export type StageRegia = ReturnType<typeof useStageRegia>;

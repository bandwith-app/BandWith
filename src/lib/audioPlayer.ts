import { howPlays, mustBeMade, type Playing, setPlaying } from './track/playing';
import { playsFromSong, type PlayedSong } from './track/live';
import { useSyncExternalStore } from 'react';
import { transferHttpStatus } from './fileTransferError';
import { Capacitor } from '@capacitor/core';
import { deviceSoundUrl } from './deviceSound';
import { savedAudioUrl, standInAudio } from './regiaAudio';
import { countNow, measureStart, settle } from './trackStart';
import { noteStart } from './trackStatus';
import { PLAYER_DIR as CACHE_DIR } from './savedAudioEvent';
import { GIVE_UP_MS, LINK_MS, type PreviousWhy } from './previousRecording';
import { googleDriveFileId, playableAudioUrl, resolveSongFileUrl } from './services/songFiles';
import { mayBeOggOpus, needsRewrap, playableSound } from './oggOpus';
import { t } from '@/lib/i18n';
import { holdKeepAwake } from './keepAwake';
import { downloadWhole } from './nativeDownload';
import { holdSound } from './liveMode';
import { onDeviceAccountLeaves } from './deviceAccount';
import { forgetTakenOff, isTakenOff, playerForTakenOff } from './takenOffFiles';
import { playThroughSilentSwitch } from './playbackSession';

/**
 * One in-app audio player for song recordings (stored files and https links,
 * Google Drive share links included). The mini player (MiniPlayer.tsx) shows
 * what's playing with play/pause and stop; nothing opens the system browser.
 *
 * Google Drive answers 403 to any <audio>/<video> request from another site
 * (Sec-Fetch-Site: cross-site, no-cors), and fetch() has no CORS: no app page
 * can stream a Drive file, even one shared with "Anyone with the link" (owner
 * 12-02, iPad). The native app downloads it first, like Stage does, into the
 * cache, and plays the copy; the copy goes when the player stops or the next
 * song starts. On the web it can only be opened in Drive.
 *
 * A song saved on this device (its Options, Files, a gig's setlist, Stage) plays
 * from there, with or without internet (partner, 12-11: offline the player
 * never looked at the saved copies).
 *
 * One its band replaced, with the new one not coming: the previous recording,
 * if it is here, and `previous` says why (PreviousRecording.tsx shows it).
 */

export interface PlayerTrack {
  id: string;
  title: string;
  artist?: string | null;
  /** Shown in the lyrics reader from the mini player. */
  lyrics?: string | null;
  /** The song's own band: it can play while another one is open. */
  bandId?: string | null;
  /** The song itself: what says in which key its file sounds, wherever Play was tapped. */
  song?: PlayedSong;
  /** The key the setlist it is played from has it in, when its own. */
  setKey?: string | null;
}

export interface PlayerState {
  track: PlayerTrack | null;
  /** The recording loaded (playTrack's ref: the song's audio_url), to tell a replaced recording from it. */
  ref?: string | null;
  status: 'idle' | 'loading' | 'playing' | 'paused' | 'error';
  position: number;
  duration: number;
  error: string | null;
  /** The link that failed, so the error can offer to open it elsewhere. */
  sourceUrl: string | null;
  /** It is the song's previous recording that plays: why the new one doesn't. */
  previous?: PreviousWhy | null;
  /** The error is a link that doesn't answer: asked again, it may (retryPlayer). */
  retry?: boolean;
  /** Another key, or the click, couldn't be made: the file as it is, only when asked for. */
  other?: { label: string; play: () => void } | null;
  /** Loading because the file is being made in another key, or with its click. */
  preparing?: boolean;
  /** The error is for lack of signal: the file isn't on this device. */
  noSignal?: boolean;
  /** What Play sounds changed while this one sounds (back to stereo): the next Play reads it again. */
  otherwise?: boolean;
}

const NOTHING: PlayerState = { track: null, ref: null, status: 'idle', position: 0, duration: 0, error: null, sourceUrl: null, previous: null, retry: false, other: null, preparing: false, noSignal: false, otherwise: false };
let state: PlayerState = NOTHING;
const listeners = new Set<() => void>();
// Practising along with the recording or a backing track: the screen stays
// on while it plays (owner, 12-11), and may sleep once it pauses, ends or stops.
let releaseAwake: (() => void) | null = null;
const set = (patch: Partial<PlayerState>) => {
  state = { ...state, ...patch };
  if (state.status === 'playing' && !releaseAwake) {
    const awake = holdKeepAwake();
    const quiet = holdSound();
    releaseAwake = () => {
      quiet();
      awake();
    };
  } else if (state.status !== 'playing' && releaseAwake) {
    releaseAwake();
    releaseAwake = null;
  }
  listeners.forEach((l) => l());
};

let audio: HTMLAudioElement | null = null;
/** The recording stopped to wait for data, at this time (null: it isn't waiting). */
let waiting: { at: number } | null = null;
let loadToken = 0;
/** Its file isn't in the element yet; `held`: paused meanwhile, it waits when it comes. */
let fetching = false;
let held = false;

// ── A link that gives nothing ──────────────────────────────────────────────

/** The load still waiting for its link: no sound from it yet, and nothing else took its place (0: none). */
let linkOf = 0;
const linkPending = (token: number) => token === loadToken && linkOf === token;
/** How many times something else took a link's place: the element's old answers are not about it. */
let takes = 0;
let soon: ReturnType<typeof setTimeout> | undefined;
let late: ReturnType<typeof setTimeout> | undefined;
/** The song's other recording, looked for once per load. */
let other: { token: number; found: Promise<{ url: string; previous: boolean } | null> } | null = null;
/** Its object URL, not in the element yet. */
let spare: string | null = null;

/** The link answered, or isn't waited for any more. */
const linkOver = () => {
  linkOf = 0;
  clearTimeout(soon);
  clearTimeout(late);
};
/** The link gets LINK_MS in all, address and sound; with no other recording here, GIVE_UP_MS. Again from now when bytes of a download come. */
const waitForLink = (token: number) => {
  clearTimeout(soon);
  soon = setTimeout(() => void playOther(token, 'slow'), LINK_MS);
  waitMore(token);
};
const waitMore = (token: number) => {
  clearTimeout(late);
  late = setTimeout(() => stopWaiting(token), GIVE_UP_MS);
};

const SHARE_DRIVE = () =>
  t("Can't play this Drive file. In Google Drive, share it as “Anyone with the link”, or upload the recording (MP3, M4A…) to the song.");
const SHARE_ONEDRIVE = () =>
  t("Can't play this OneDrive file. In OneDrive, share it as “Anyone with the link”, or upload the recording (MP3, M4A…) to the song.");
const NOTHING_IN_IT = () => t('There is nothing to hear in this recording.');
const TAKEN_OFF = () => t('This recording was changed or removed. Open the song to hear the current one.');
const NOT_SAVED = () => t("No internet, and this song isn't saved on this device. Once you're back online, open its Options, then Files, and tap “Save on this device”.");
const SLOW = () => t('The recording isn’t loading. The connection may be too weak.');
const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;
const WEB_DRIVE = () =>
  t("Google Drive doesn't let other sites play its files. Open it in Drive, or upload the recording (MP3, M4A…) to the song.");

// ── Native copy of a Drive file ────────────────────────────────────────────

/** The copy on the device of what's loaded (one at a time). */
let copy: string | null = null;
/** What an app closed while it played left there is gone. */
let swept = false;

let fsModule: Promise<typeof import('@capacitor/filesystem')> | null = null;
/** The plugin, imported once (concurrent first imports would load it twice). */
const fs = () => (fsModule ??= import('@capacitor/filesystem'));

const dropFile = async (path: string) => {
  const { Filesystem, Directory } = await fs();
  await Filesystem.deleteFile({ path, directory: Directory.Cache }).catch(() => undefined);
};
/** The object URL of a saved copy on the web: let go with the song. */
let blobUrl: string | null = null;
const dropCopy = () => {
  if (blobUrl) URL.revokeObjectURL(blobUrl);
  if (spare) URL.revokeObjectURL(spare);
  blobUrl = spare = null;
  const path = copy;
  copy = null;
  if (path) void dropFile(path).catch(() => undefined);
};

/** The first bytes of an audio file (MP3, WAV, M4A/AAC, FLAC, OGG), not a Drive page. */
const looksLikeAudio = (h: Uint8Array) => {
  const ascii = (a: number, b: number) => String.fromCharCode(...h.slice(a, b));
  return (
    ascii(0, 3) === 'ID3' ||
    (h[0] === 0xff && (h[1] & 0xe0) === 0xe0) ||
    ['RIFF', 'fLaC', 'OggS', 'FORM'].includes(ascii(0, 4)) ||
    ascii(4, 8) === 'ftyp'
  );
};

/**
 * Download a Drive file natively (no CORS, no fetch metadata: Drive serves
 * it) and return a URL the WebView can play. Throws with the reason.
 * It is all here before it plays: while bytes come, the link is answering.
 */
async function nativeDriveCopy(url: string, id: string, token: number): Promise<string> {
  const { Filesystem, Directory } = await fs();
  const path = `${CACHE_DIR}/${id.replace(/[^\w-]/g, '_')}-${token}`;
  const at = { path, directory: Directory.Cache };
  if (!swept) {
    swept = true;
    await Filesystem.rmdir({ path: CACHE_DIR, directory: Directory.Cache, recursive: true }).catch(() => undefined);
  }
  await Filesystem.mkdir({ path: CACHE_DIR, directory: Directory.Cache, recursive: true }).catch(() => undefined);
  let page = false;
  await downloadWhole(url, at, {
    onProgress: () => {
      if (linkPending(token)) waitForLink(token);
    },
    ok: async (came) => {
      const { data } = await Filesystem.readFile({ ...came, offset: 0, length: 16 } as never);
      page = !looksLikeAudio(Uint8Array.from(atob(String(data)), (c) => c.charCodeAt(0)));
      return !page;
    },
  }).catch((e: unknown) => {
    throw page ? Object.assign(new Error('not audio'), { drive: true }) : e;
  });
  const { uri } = await Filesystem.getUri(at);
  const sound = await deviceSoundUrl(uri);
  if (!linkPending(token)) {
    // Stopped, or another song or recording started, while it came down.
    if (sound.startsWith('blob:')) URL.revokeObjectURL(sound);
    await dropFile(path);
    throw new Error('stale');
  }
  copy = path;
  if (sound.startsWith('blob:')) blobUrl = sound;
  return sound;
}

const element = (): HTMLAudioElement => {
  if (audio) return audio;
  audio = new Audio();
  audio.preload = 'auto';
  audio.setAttribute('playsinline', '');
  const came = () => {
    if (!fetching && linkPending(loadToken)) linkOver();
  };
  audio.addEventListener('canplay', came);
  // Slow, but coming.
  audio.addEventListener('progress', () => {
    if (!fetching && linkPending(loadToken)) waitMore(loadToken);
  });
  audio.addEventListener('playing', () => {
    came();
    waiting = null;
    set({ status: 'playing', error: null });
  });
  audio.addEventListener('pause', () => {
    if (state.status === 'playing') set({ status: 'paused' });
  });
  audio.addEventListener('timeupdate', () => {
    // Moving on again after a wait (some browsers send no playing event): not waiting any more.
    if (waiting && audio!.currentTime > waiting.at) waiting = null;
    set({ position: audio!.currentTime });
  });
  // Waiting for data: Practice's follow holds still until the recording moves again.
  audio.addEventListener('waiting', () => {
    waiting = { at: audio!.currentTime };
  });
  audio.addEventListener('durationchange', () => {
    // A recording that lasts no time: said, instead of a Play after which nothing happens.
    if (audio!.duration === 0 && state.track && !fetching) {
      linkOver();
      set({ status: 'error', error: NOTHING_IN_IT(), sourceUrl: null, duration: 0 });
      return;
    }
    set({ duration: Number.isFinite(audio!.duration) ? audio!.duration : 0 });
  });
  audio.addEventListener('ended', () => {
    if (state.status === 'error') return;
    const id = state.track?.id ?? null;
    set({ status: 'paused', position: 0 });
    if (id) endedListeners.forEach((l) => l(id));
  });
  audio.addEventListener('error', () => {
    // Nothing in the element yet: it is about the file before.
    if (!state.track || fetching || state.error === NOTHING_IN_IT() || state.error === TAKEN_OFF()) return;
    const src = audio!.currentSrc || audio!.src;
    const token = loadToken;
    if (linkPending(token)) {
      void playOther(token, 'refused').then(() => {
        if (!linkPending(token)) return;
        linkOver();
        failed(src);
      });
      return;
    }
    failed(src);
  });
  const failed = (src: string) => {
    if (!isOnline() && /^https?:/.test(src) && !src.includes('_capacitor_file_')) {
      set({ status: 'error', previous: null, error: NOT_SAVED(), noSignal: true });
      return;
    }
    set({
      status: 'error',
      previous: null,
      error: /drive\.(usercontent\.)?google\.com/.test(src)
        ? Capacitor.isNativePlatform()
          ? SHARE_DRIVE()
          : WEB_DRIVE()
        : /api\.onedrive\.com|\/\/(1drv\.ms|onedrive\.live\.com)\//.test(src)
          ? SHARE_ONEDRIVE()
          : t("Can't play this recording here."),
    });
  };
  return audio;
};

/** In the tap that asks for a sound later (after a count-in): a browser then lets the page start it. */
export function primePlayer(): void {
  const a = element();
  if (!a.getAttribute('src')) a.load();
}

/** The file being made for the song asked for: another song, or Stop, gives it up. */
let making: AbortController | null = null;
/** No url: it can't be made here; `long`: for its length. */
async function mixedFor(ref: string, saved: string | null, how: Playing): Promise<{ url: string | null; long?: boolean }> {
  const run = (making = new AbortController());
  try {
    const [{ mixedUrl }, { soundBytes }] = await Promise.all([import('./track/mix'), import('./tempoFinder/listen')]);
    // With no signal there is nothing to read it from: known at once, not after a link gives up.
    const read = () => (saved ? fetch(saved).then((r) => r.arrayBuffer()) : isOnline() ? soundBytes(ref) : Promise.reject(new Error('offline')));
    const url = await mixedUrl(ref, read, how, run.signal);
    if (url) return { url };
    const { whyNot } = await import('./track/mix');
    return { url: null, long: whyNot(ref, how) === 'long' };
  } catch {
    return { url: null };
  }
}

/** Start playing a song's recording (a stored-file ref or an https link), `at` this second (Resume). */
export async function playTrack(track: PlayerTrack, ref: string, at = 0, asItIs = false): Promise<void> {
  making?.abort();
  const a = element();
  const token = ++loadToken;
  a.pause();
  // The file before goes now: if this one can't load, Play must not bring the old one back.
  if (a.getAttribute('src')) {
    a.removeAttribute('src');
    a.load();
  }
  linkOver();
  dropCopy();
  waiting = null;
  held = false;
  // Asked by a screen that still has a file taken off its song: never that one, and never a Play that does nothing.
  if (isTakenOff(track.id, ref)) {
    fetching = false;
    set({ ...NOTHING, track, ref, status: 'error', error: TAKEN_OFF() });
    return;
  }
  fetching = true;
  set({ ...NOTHING, track, ref, status: 'loading', position: at });
  const saved = await savedAudioUrl(ref);
  if (token !== loadToken) {
    if (saved?.startsWith('blob:')) URL.revokeObjectURL(saved);
    return;
  }
  // In another key, or with its click on the right (Track): made from the file on this device.
  // The click stays on the right where the song page put it.
  if (!asItIs && track.song) setPlaying(ref, playsFromSong(ref, track.song, track.setKey, !!howPlays(ref)?.split));
  const how = asItIs ? null : howPlays(ref);
  if (how && mustBeMade(how)) set({ preparing: true });
  const made = how ? await mixedFor(ref, saved, how) : null;
  const mixed = made?.url;
  if (token === loadToken) set({ preparing: false });
  // Never the file as it is by itself in another key's place: said, and offered.
  if (how && (mixed || token !== loadToken || mustBeMade(how))) {
    if (saved?.startsWith('blob:')) URL.revokeObjectURL(saved);
    if (token !== loadToken) return;
    if (mixed) return start(a, mixed, token, at);
    // Not made because the track isn't here: that is what to say (walk 9 E2).
    if (!saved && !isOnline()) return set({ status: 'error', error: NOT_SAVED(), noSignal: true, retry: true });
    const key = how.shift ? (how.plan?.key ?? '') : '';
    set({
      status: 'error',
      error: !key ? t('The click couldn’t be prepared.') : made?.long ? t('Longer than 7 minutes: its key can’t be changed. Use a file already in the key you play.') : t('This song couldn’t be prepared in the band’s key.'),
      other: { label: key ? t('Play in {key}', { key }) : t('Play without the click'), play: () => void playTrack(track, ref, at, true) },
    });
    return;
  }
  if (saved) {
    if (saved.startsWith('blob:')) blobUrl = saved;
    await start(a, saved, token, at);
    return;
  }
  linkOf = token;
  // The stored files' links are signed by the server: none offline.
  if (isOnline()) waitForLink(token);
  const resolved = isOnline() ? await resolveSongFileUrl(ref) : null;
  if (!linkPending(token)) return;
  if (!resolved) {
    await playOther(token, 'refused');
    if (!linkPending(token)) return;
    linkOver();
    set({ status: 'error', error: isOnline() ? t("This recording's link isn't valid.") : NOT_SAVED() });
    return;
  }
  let url = playableAudioUrl(resolved);
  // Only a link of theirs can be opened elsewhere: a file of ours has none to show.
  if (!ref.startsWith('sb://')) set({ sourceUrl: resolved });
  const driveId = googleDriveFileId(resolved);
  if (driveId && Capacitor.isNativePlatform()) {
    try {
      url = await nativeDriveCopy(url, driveId, token);
    } catch (e) {
      if (!linkPending(token)) return;
      // Drive's answer (403/404: private or deleted) or a page instead of audio: how to share it.
      const notAudio = !!(e as { drive?: boolean } | null)?.drive;
      await playOther(token, 'refused');
      if (!linkPending(token)) return;
      linkOver();
      set({ status: 'error', error: transferHttpStatus(e) || notAudio ? SHARE_DRIVE() : t("Can't play this recording here.") });
      return;
    }
  }
  await start(a, url, token, at);
}

/**
 * Nothing from the link yet (`why`: it hangs, or it was refused): the song's other recording, when its band replaced
 * it and that one is here. Nothing changes when there is none, or when the link answered while it was looked for.
 */
async function playOther(token: number, why: PreviousWhy): Promise<void> {
  const { track, ref } = state;
  if (!track || !ref || !linkPending(token)) return;
  if (other?.token !== token) {
    const look = async () => {
      // Its own copy first, cut as it may be: or it came down meanwhile.
      const own = await savedAudioUrl(ref, true);
      return own ? { url: own, previous: false } : standInAudio(ref, track.id);
    };
    const found = look().catch(() => null).then((f) => {
      if (f?.url.startsWith('blob:')) {
        if (token === loadToken) spare = f.url;
        else URL.revokeObjectURL(f.url);
      }
      return f;
    });
    other = { token, found };
  }
  const found = await other.found;
  if (!found || !linkPending(token)) return;
  linkOver();
  takes++;
  spare = null;
  dropCopy();
  if (found.url.startsWith('blob:')) blobUrl = found.url;
  set({ error: null, sourceUrl: null, previous: found.previous ? (isOnline() ? why : 'offline') : null });
  await start(element(), found.url, token, state.position);
}

/** Nothing came for too long, and there is no other recording here: said, instead of a wait with no end. */
function stopWaiting(token: number): void {
  if (!linkPending(token)) return;
  linkOver();
  takes++;
  fetching = held = false;
  const a = element();
  a.pause();
  a.removeAttribute('src');
  a.load();
  dropCopy();
  set({ status: 'error', error: isOnline() ? SLOW() : NOT_SAVED(), noSignal: !isOnline(), sourceUrl: null, retry: true });
}

/** Try again, after a link that didn't answer. */
export function retryPlayer(): void {
  const { track, ref, position } = state;
  if (track && ref) void playTrack(track, ref, position);
}

async function start(a: HTMLAudioElement, url: string, token: number, at: number): Promise<void> {
  const ref = state.ref ?? '';
  // A voice note on a device that can't play Ogg: the same sound, rewrapped here.
  if (mayBeOggOpus(ref) && needsRewrap()) {
    const sound = await playableSound(url, ref);
    if (token !== loadToken) {
      if (sound !== url) URL.revokeObjectURL(sound);
      return;
    }
    if (sound !== url) url = blobUrl = sound;
  }
  a.src = url;
  if (at > 0) {
    // Before its length is known this is where it starts; a browser that ignores it moves there once it is.
    const there = () => {
      if (token === loadToken && Math.abs(a.currentTime - at) > 1) a.currentTime = at;
    };
    a.addEventListener('loadedmetadata', there, { once: true });
    a.currentTime = at;
  }
  fetching = false;
  if (held) return;
  playThroughSilentSwitch();
  try {
    await a.play();
  } catch (err) {
    if (token !== loadToken) return;
    // Autoplay refusals leave it ready: the play button starts it.
    if ((err as { name?: string })?.name === 'NotAllowedError') set({ status: 'paused' });
  }
}

/** What Play sounds changed under the file that sounds: it goes on as it is, and the next Play reads it again. */
export function changeAtNextPlay(): void {
  if (state.track) set({ otherwise: true });
}

/** `asLoaded`: the file in the player as it is (a count ending: it was counted in for this one). */
export function togglePlay(asLoaded?: boolean, lead?: number): void {
  const a = audio;
  // A recording that couldn't load has nothing to play (the error says why).
  if (!a || !state.track || state.status === 'error') return;
  if (state.otherwise && asLoaded !== true && a.paused && state.ref) {
    // (Ended: from the top, not at its end where it would end again at once.)
    void playTrack(state.track, state.ref, a.ended ? 0 : a.currentTime);
    return;
  }
  if (held) {
    held = false;
    if (fetching) return set({ status: 'loading' });
  }
  // Asked for already and on its way (its length may be here before its sound): told again, it isn't a pause.
  if (state.status === 'loading' && (fetching || !a.paused)) return;
  const token = loadToken;
  const take = takes;
  if (!a.paused) return a.pause();
  // Asked for, and nothing from its link yet.
  if (linkPending(token)) set({ status: 'loading' });
  // Try-out builds only.
  if (import.meta.env.VITE_TRACK_STATUS === '1') noteStart(a, lead);
  // Counted in on Android: told to play `lead` ms before its moment (lib/trackStart).
  const measured = lead == null ? null : measureStart(a);
  const beside = countNow();
  // Refused: paused. Its file can't play: the error stays. Another song or recording since: not its answer.
  playThroughSilentSwitch();
  void a.play()?.then(
    () => void (measured && token === loadToken && settle(a, lead!, measured, beside)),
    () => token === loadToken && take === takes && state.status !== 'error' && set({ status: 'paused' }),
  );
}

/**
 * Where the recording is right now, read from the audio itself (the store's
 * `position` comes with timeupdate, up to a quarter of a second old): for
 * Practice's Follow the tempo. Null when nothing is loaded.
 */
export function playerClock(): { trackId: string; position: number; playing: boolean; stalled: boolean } | null {
  if (!audio || !state.track) return null;
  return {
    trackId: state.track.id,
    position: audio.currentTime,
    playing: state.status === 'playing' && !audio.paused,
    // Seeking, or waiting for data: playing, but not moving. Not the readyState: after a seek some
    // browsers keep it under HAVE_FUTURE_DATA while the recording plays on (CI's Chrome on Linux).
    stalled: audio.seeking || (!!waiting && audio.currentTime <= waiting.at),
  };
}

export function seekTo(seconds: number): void {
  if (audio && Number.isFinite(seconds)) audio.currentTime = Math.max(0, seconds);
}

/**
 * Practice at another song's BPM starts (Codex 12-18 round 3, #5): a
 * recording playing pauses and stays in the mini player; one still loading
 * never starts (nothing was heard yet: the player closes).
 */
export function pausePlayer(): void {
  if (!state.track) return;
  if (state.status === 'loading') {
    stopPlayer();
    return;
  }
  audio?.pause();
  if (state.status === 'playing') set({ status: 'paused' });
}

/** Pause from the system's controls: a recording still on its way stays paused when it comes. */
export function holdPlayer(): void {
  if (state.status === 'playing') togglePlay();
  else if (state.status === 'loading') {
    held = true;
    audio?.pause();
    set({ status: 'paused' });
  }
}

/**
 * Stop (case 47, 12-20): back to the start, paused, and the player stays
 * with its song (Play starts it again from 0:00). Closing it is stopPlayer.
 */
export function rewindPlayer(): void {
  if (!state.track) return;
  if (audio) {
    audio.pause();
    if (audio.getAttribute('src')) {
      try {
        audio.currentTime = 0;
      } catch {
        /* not seekable yet: it is at the start */
      }
    }
  }
  waiting = null;
  set({ status: state.status === 'error' ? 'error' : 'paused', position: 0 });
}

/** The recording loaded, from its start (Practice a setlist: the same song again, or one left paused in the player). */
export function restartPlayer(): void {
  if (!state.track || state.status === 'loading' || state.status === 'error') return;
  seekTo(0);
  if (audio?.paused) togglePlay();
}

const endedListeners = new Set<(trackId: string) => void>();
/** A recording played to its end (Practice a setlist: the next song starts by itself, case 52). */
export function onPlayerEnded(l: (trackId: string) => void): () => void {
  endedListeners.add(l);
  return () => {
    endedListeners.delete(l);
  };
}

/** Fades the recording out, then pauses it where it is. */
export function fadePlayer(ms = 4000): void {
  const a = audio;
  const token = loadToken;
  if (!a || a.paused) return;
  const started = performance.now();
  const from = a.volume;
  const step = () => {
    const part = Math.min(1, (performance.now() - started) / ms);
    if (token !== loadToken || a.paused) {
      a.volume = from;
      return;
    }
    a.volume = from * (1 - part) ** 2;
    if (part < 1) {
      window.setTimeout(step, 40);
      return;
    }
    a.pause();
    window.setTimeout(() => (a.volume = from), 60);
  };
  step();
}

/** Stop and close the player. */
export function stopPlayer(): void {
  making?.abort();
  loadToken++;
  linkOver();
  dropCopy();
  if (audio) {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }
  waiting = null;
  set(NOTHING);
}

playerForTakenOff(({ songId, gone }) => {
  if (state.track?.id === songId && state.ref && gone.includes(state.ref)) stopPlayer();
});

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const getState = () => state;
/** Every change of the player, for code outside React (practiceSession, mediaControls). */
export const onPlayerChange = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
// Its account left the device: the next one never hears it, nor finds it in the system's controls.
onDeviceAccountLeaves(() => {
  forgetTakenOff();
  if (state.track) stopPlayer();
});

export const usePlayer = (): PlayerState => useSyncExternalStore(subscribe, getState, getState);

/** Only what it is doing: a big page doesn't draw again with every tick of the song. */
const getStatus = () => state.status;
export const usePlayerStatus = (): PlayerState['status'] => useSyncExternalStore(subscribe, getStatus, getStatus);

/** The player now, outside React (Practice a setlist: is this song's recording already loaded?). */
export const playerState = (): PlayerState => state;

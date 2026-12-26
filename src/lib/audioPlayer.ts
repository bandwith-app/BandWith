import { useSyncExternalStore } from 'react';
import { transferHttpStatus } from './fileTransferError';
import { Capacitor } from '@capacitor/core';
import { savedAudioUrl } from './regiaAudio';
import { googleDriveFileId, playableAudioUrl, resolveSongFileUrl } from './services/songFiles';
import { t } from '@/lib/i18n';
import { holdKeepAwake } from './keepAwake';
import { onDeviceAccountLeaves } from './deviceAccount';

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
 * A song saved on this device (its Audio tab, a gig's setlist, Stage) plays
 * from there, with or without internet (partner, 12-11: offline the player
 * never looked at the saved copies).
 */

export interface PlayerTrack {
  id: string;
  title: string;
  artist?: string | null;
  /** Shown in the lyrics reader from the mini player. */
  lyrics?: string | null;
  /** The song's own band: it can play while another one is open. */
  bandId?: string | null;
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
}

let state: PlayerState = { track: null, ref: null, status: 'idle', position: 0, duration: 0, error: null, sourceUrl: null };
const listeners = new Set<() => void>();
// Practising along with the recording or a backing track: the screen stays
// on while it plays (owner, 12-11), and may sleep once it pauses, ends or stops.
let releaseAwake: (() => void) | null = null;
const set = (patch: Partial<PlayerState>) => {
  state = { ...state, ...patch };
  if (state.status === 'playing' && !releaseAwake) releaseAwake = holdKeepAwake();
  else if (state.status !== 'playing' && releaseAwake) {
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
/** The load that already plays the song's other recording: tried once. */
let otherTried = 0;

const SHARE_DRIVE = () =>
  t("Can't play this Drive file. In Google Drive, share it as “Anyone with the link”, or upload the recording (MP3, M4A…) to the song.");
const SHARE_ONEDRIVE = () =>
  t("Can't play this OneDrive file. In OneDrive, share it as “Anyone with the link”, or upload the recording (MP3, M4A…) to the song.");
const NOT_SAVED = () => t("No internet, and this song isn't saved on this device. Once you're back online, save it from its Audio tab.");
const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;
const WEB_DRIVE = () =>
  t("Google Drive doesn't let other sites play its files. Open it in Drive, or upload the recording (MP3, M4A…) to the song.");

// ── Native copy of a Drive file ────────────────────────────────────────────

const CACHE_DIR = 'bw-player';
/** The copy on the device of what's loaded (one at a time). */
let copy: string | null = null;

const dropFile = async (path: string) => {
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  await Filesystem.deleteFile({ path, directory: Directory.Cache }).catch(() => undefined);
};
/** The object URL of a saved copy on the web: let go with the song. */
let blobUrl: string | null = null;
const dropCopy = () => {
  if (blobUrl) URL.revokeObjectURL(blobUrl);
  blobUrl = null;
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
 */
async function nativeDriveCopy(url: string, id: string, token: number): Promise<string> {
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const { FileTransfer } = await import('@capacitor/file-transfer');
  const path = `${CACHE_DIR}/${id.replace(/[^\w-]/g, '_')}-${token}`;
  await Filesystem.mkdir({ path: CACHE_DIR, directory: Directory.Cache, recursive: true }).catch(() => undefined);
  const { uri } = await Filesystem.getUri({ path, directory: Directory.Cache });
  try {
    await FileTransfer.downloadFile({ url, path: uri });
    const { data } = await Filesystem.readFile({ path, directory: Directory.Cache, offset: 0, length: 16 } as never);
    const head = Uint8Array.from(atob(String(data)), (c) => c.charCodeAt(0));
    if (!looksLikeAudio(head)) throw Object.assign(new Error('not audio'), { drive: true });
  } catch (e) {
    await dropFile(path);
    throw e;
  }
  if (token !== loadToken) {
    // Stopped, or another song started, while it came down.
    await dropFile(path);
    throw Object.assign(new Error('stale'), { stale: true });
  }
  copy = path;
  return Capacitor.convertFileSrc(uri);
}

const element = (): HTMLAudioElement => {
  if (audio) return audio;
  audio = new Audio();
  audio.preload = 'auto';
  audio.setAttribute('playsinline', '');
  audio.addEventListener('playing', () => {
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
  audio.addEventListener('durationchange', () => set({ duration: Number.isFinite(audio!.duration) ? audio!.duration : 0 }));
  audio.addEventListener('ended', () => {
    const id = state.track?.id ?? null;
    set({ status: 'paused', position: 0 });
    if (id) endedListeners.forEach((l) => l(id));
  });
  audio.addEventListener('error', () => {
    if (!state.track) return;
    const src = audio!.currentSrc || audio!.src;
    // Nothing came from the link: the song's other recording saved here, if its band replaced it.
    if (/^https?:/.test(src) && !src.includes('_capacitor_file_') && !state.duration && otherTried !== loadToken) {
      const token = loadToken;
      void playOther(token, state.position).then((plays) => !plays && token === loadToken && failed(src));
      return;
    }
    failed(src);
  });
  const failed = (src: string) => {
    if (!isOnline() && /^https?:/.test(src) && !src.includes('_capacitor_file_')) {
      set({ status: 'error', error: NOT_SAVED() });
      return;
    }
    set({
      status: 'error',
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

/** Start playing a song's recording (a stored-file ref or an https link), `at` this second (Resume). */
export async function playTrack(track: PlayerTrack, ref: string, at = 0): Promise<void> {
  const a = element();
  const token = ++loadToken;
  a.pause();
  // The file before goes now: if this one can't load, Play must not bring the old one back.
  if (a.getAttribute('src')) {
    a.removeAttribute('src');
    a.load();
  }
  dropCopy();
  waiting = null;
  fetching = true;
  held = false;
  set({ track, ref, status: 'loading', position: at, duration: 0, error: null, sourceUrl: null });
  const saved = await savedAudioUrl(ref, track.id);
  if (token !== loadToken) {
    if (saved?.startsWith('blob:')) URL.revokeObjectURL(saved);
    return;
  }
  if (saved) {
    if (saved.startsWith('blob:')) blobUrl = saved;
    await start(a, saved, token, at);
    return;
  }
  // The stored files' links are signed by the server: none offline.
  const resolved = isOnline() ? await resolveSongFileUrl(ref) : null;
  if (token !== loadToken) return;
  if (!resolved) {
    if (await playOther(token, at)) return;
    if (token !== loadToken) return;
    set({ status: 'error', error: isOnline() ? t("This recording's link isn't valid.") : NOT_SAVED() });
    return;
  }
  let url = playableAudioUrl(resolved);
  set({ sourceUrl: resolved });
  const driveId = googleDriveFileId(resolved);
  if (driveId && Capacitor.isNativePlatform()) {
    try {
      url = await nativeDriveCopy(url, driveId, token);
    } catch (e) {
      if (token !== loadToken || (e as { stale?: boolean })?.stale) return;
      // Drive's answer (403/404: private or deleted) or a page instead of audio: how to share it.
      const notAudio = !!(e as { drive?: boolean } | null)?.drive;
      if (await playOther(token, at)) return;
      if (token !== loadToken) return;
      set({ status: 'error', error: transferHttpStatus(e) || notAudio ? SHARE_DRIVE() : t("Can't play this recording here.") });
      return;
    }
  }
  await start(a, url, token, at);
}

/** With nothing from the link (a weak signal): the song's other recording, when its band replaced it and that one is here. */
async function playOther(token: number, at: number): Promise<boolean> {
  const { track, ref } = state;
  if (!track || !ref || token !== loadToken || otherTried === token) return false;
  otherTried = token;
  const url = await savedAudioUrl(ref, track.id, true).catch(() => null);
  if (token !== loadToken) {
    if (url?.startsWith('blob:')) URL.revokeObjectURL(url);
    return false;
  }
  if (!url) return false;
  dropCopy();
  if (url.startsWith('blob:')) blobUrl = url;
  set({ error: null, sourceUrl: null });
  await start(element(), url, token, at);
  return true;
}

async function start(a: HTMLAudioElement, url: string, token: number, at: number): Promise<void> {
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
  try {
    await a.play();
  } catch (err) {
    if (token !== loadToken) return;
    // Autoplay refusals leave it ready: the play button starts it.
    if ((err as { name?: string })?.name === 'NotAllowedError') set({ status: 'paused' });
  }
}

export function togglePlay(): void {
  const a = audio;
  // A recording that couldn't load has nothing to play (the error says why).
  if (!a || !state.track || state.status === 'error') return;
  if (held) {
    held = false;
    if (fetching) return set({ status: 'loading' });
  }
  const token = loadToken;
  // Refused: paused. Its file can't play: the error stays. Another song since: not its answer.
  if (a.paused) void a.play().catch(() => token === loadToken && state.status !== 'error' && set({ status: 'paused' }));
  else a.pause();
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

/** Stop and close the player. */
export function stopPlayer(): void {
  loadToken++;
  dropCopy();
  if (audio) {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }
  waiting = null;
  set({ track: null, ref: null, status: 'idle', position: 0, duration: 0, error: null, sourceUrl: null });
}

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
  if (state.track) stopPlayer();
});

export const usePlayer = (): PlayerState => useSyncExternalStore(subscribe, getState, getState);

/** Only what it is doing: a big page doesn't draw again with every tick of the song. */
const getStatus = () => state.status;
export const usePlayerStatus = (): PlayerState['status'] => useSyncExternalStore(subscribe, getStatus, getStatus);

/** The player now, outside React (Practice a setlist: is this song's recording already loaded?). */
export const playerState = (): PlayerState => state;

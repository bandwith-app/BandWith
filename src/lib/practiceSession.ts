/**
 * Practice (the reader full screen, the song's recording playing): one song
 * from its page, or a whole setlist in order (cases 51, 52, 12-20).
 *
 * A setlist: the reader shows "2 of 3 · Rooftop set", Previous and Next, and
 * "Next: Valerie · Starts by itself"; when a song's recording (or, with no
 * recording, its run at the BPM) ends, the next one opens and starts by
 * itself. The songs, the place and the setlist's name live here; the reader
 * shows the song LyricsDoc gives it.
 *
 * Every Practice also carries the song's score (case 46), its YouTube video
 * (49) and Spotify track (50), so the reader can show them.
 */
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { useSyncExternalStore } from 'react';
import { onPlayerEnded, playTrack, playerState, stopPlayer } from './audioPlayer';
import { asSongChart, type SongChart } from './ireal';
import { currentLyricsDoc, openLyrics, type LyricsDoc } from './lyrics';
import { practiceSongOf } from './practiceFollow';
import type { SongView } from './songFormat';

/** A song row as Practice reads it (songs columns). */
export interface PracticeSongRow {
  id: string;
  band_id?: string | null;
  title: string;
  artist?: string | null;
  key?: string | null;
  lyrics?: string | null;
  chord_chart?: unknown;
  chart_url?: string | null;
  youtube_url?: string | null;
  spotify_id?: string | null;
  audio_url?: string | null;
  notes?: string | null;
  bpm?: number | null;
  time_signature?: string | null;
  line_timing?: unknown;
  duration_seconds?: number | null;
  count_in_bars?: number | null;
  pickup_beats?: number | null;
  first_downbeat_ms?: unknown;
  arrangement?: unknown;
  track_arrangement?: unknown;
}

export interface PracticeSession {
  songs: PracticeSongRow[];
  index: number;
  /** The setlist's name (null: one song). */
  name: string | null;
  view?: SongView;
}

let session: PracticeSession | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
// Its account left: the next one never finds it open.
onDeviceAccountLeaves(() => {
  session = null;
  emit();
});

/** A Spotify track as a link (songs.spotify_id is an id; a pasted link is kept). */
export function spotifyLink(idOrLink: string | null | undefined): string | null {
  const v = (idOrLink || '').trim();
  if (!v) return null;
  if (/^https:\/\/open\.spotify\.com\//.test(v)) return v;
  return /^[A-Za-z0-9]{10,40}$/.test(v) ? `https://open.spotify.com/track/${v}` : null;
}

/** What the reader shows for a song in Practice. */
export function practiceDocOf(
  song: PracticeSongRow,
  opts: { view?: SongView; chart?: SongChart | null; queue?: LyricsDoc['queue']; autoStart?: boolean; offline?: boolean } = {},
): LyricsDoc {
  return {
    songId: song.id,
    bandId: song.band_id ?? undefined,
    title: song.title,
    artist: song.artist,
    songKey: song.key,
    lyrics: song.lyrics || '',
    chart: opts.chart !== undefined ? opts.chart : asSongChart(song.chord_chart),
    view: opts.view,
    notes: song.notes,
    // Follow the tempo: the line and the chord follow the recording, or the song's BPM.
    practice: practiceSongOf(song),
    score: song.chart_url || null,
    video: song.youtube_url || null,
    spotify: spotifyLink(song.spotify_id),
    ...(opts.queue ? { queue: opts.queue } : {}),
    ...(opts.autoStart ? { autoStart: true } : {}),
    ...(opts.offline ? { offline: true } : {}),
  };
}

let unsubscribeEnded: (() => void) | null = null;
/** A setlist's song played to its end: the next one opens and starts by itself. */
function listenForTheEnd() {
  if (unsubscribeEnded) return;
  unsubscribeEnded = onPlayerEnded((trackId) => {
    const doc = currentLyricsDoc();
    if (!session || !doc?.queue || doc.songId !== trackId || session.songs[session.index]?.id !== trackId) return;
    practiceStep(1, { auto: true });
  });
}

function show(opts: { chart?: SongChart | null; auto?: boolean; offline?: boolean; play?: ((song: PracticeSongRow) => void) | null } = {}) {
  if (!session) return;
  const { songs, index, name, view } = session;
  const song = songs[index];
  if (!song) return;
  const p = playerState();
  if (song.audio_url) {
    // Its recording, not another file of it still in the player (replaced since it was loaded).
    const loaded = opts.play === null || (p.track?.id === song.id && (p.ref ?? song.audio_url) === song.audio_url && p.status !== 'error');
    if (!loaded) {
      if (opts.play) opts.play(song);
      else void playTrack({ id: song.id, title: song.title, artist: song.artist, lyrics: song.lyrics }, song.audio_url);
    }
  } else if (name && p.track && p.track.id !== song.id) {
    // The setlist moved on to a song with no recording: the one before doesn't stay in the player.
    stopPlayer();
  }
  const queue = name && songs.length > 1 ? { index, total: songs.length, name, next: songs[index + 1]?.title ?? null } : null;
  openLyrics(practiceDocOf(song, { view, chart: opts.chart, queue, autoStart: opts.auto, offline: opts.offline }));
}

/**
 * Practice `songs[index]`: the reader opens on it, its recording plays. With
 * a setlist's name, the reader shows where it is in the setlist and the
 * next song starts by itself at the end of each one.
 */
export function startPractice(
  songs: PracticeSongRow[],
  index = 0,
  opts: {
    name?: string | null;
    view?: SongView;
    chart?: SongChart | null;
    offline?: boolean;
    /** How the page plays a recording (the song page's own Play; null: it is loaded already); default: the player. */
    play?: ((song: PracticeSongRow) => void) | null;
  } = {},
): void {
  if (!songs.length) return;
  session = { songs, index: Math.max(0, Math.min(songs.length - 1, index)), name: opts.name ?? null, view: opts.view };
  if (session.name) listenForTheEnd();
  emit();
  show({ chart: opts.chart, offline: opts.offline, play: opts.play });
}

/** The setlist's previous or next song (`auto`: the one before ended; it starts by itself). */
export function practiceStep(delta: 1 | -1, opts: { auto?: boolean } = {}): boolean {
  if (!session) return false;
  const next = session.index + delta;
  if (next < 0 || next >= session.songs.length) return false;
  session = { ...session, index: next };
  emit();
  show({ auto: opts.auto });
  return true;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const get = () => session;
export const usePracticeSession = (): PracticeSession | null => useSyncExternalStore(subscribe, get, get);

/** Test hook. */
export const __resetPracticeSession = () => {
  session = null;
  unsubscribeEnded?.();
  unsubscribeEnded = null;
  emit();
};

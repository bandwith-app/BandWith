/**
 * A song's two files (335): its recording, to learn from, and its backing track, to play over.
 *
 * `audio_url` is the one the band plays the song with, its timings beside it: Stage, the live packs and an
 * app from before know only that one. The other is in `other_audio_url`, its timings in `other_audio_timing`.
 * With both, `backing_track` says which is in front; the database keeps them so, whoever writes, and moves
 * each file's timings with it. So the app says which files a song has (placeFiles) and never moves a timing.
 * A song with one file is as it always was.
 */
import { markedAudio } from './trackBar1';
import { audioKey } from './tempoMap';

export type SongFileRole = 'recording' | 'track';

export interface SongAudio {
  audio_url?: string | null;
  other_audio_url?: string | null;
  backing_track?: boolean | null;
}

/** A backing track's own folder: the link itself says what the file is. */
const TRACK_FOLDER = /^sb:\/\/song-files\/[^/]+\/track\//;
export const isTrackFile = (ref: string | null | undefined): boolean => !!ref && TRACK_FOLDER.test(ref);

export interface SongFiles {
  recording: string | null;
  track: string | null;
}

/** Which file is which. One alone is the recording, unless it was added as a track. */
export function filesOf(song: SongAudio): SongFiles {
  const front = song.audio_url || null;
  const other = song.other_audio_url || null;
  const frontIsTrack = other && isTrackFile(front) === isTrackFile(other) ? !!song.backing_track : isTrackFile(front);
  return frontIsTrack ? { recording: other, track: front } : { recording: front, track: other };
}

/** The columns that say a song has these files. */
export function placeFiles({ recording, track }: SongFiles, backing: boolean): { audio_url: string | null; other_audio_url: string | null } {
  const [front, other] = backing ? [track, recording] : [recording, track];
  return { audio_url: front ?? other, other_audio_url: front ? other : null };
}

/** The song with this one of its files in front, for a player: never what is saved. Its timings are read apart (services/practiceTiming.ts). */
export function songWith<S extends SongAudio>(song: S, role: SongFileRole): S {
  const ref = filesOf(song)[role];
  if (!ref || ref === song.audio_url) return song;
  // The timings in the row are the other file's: none until its own are read. The lines are counted in beats, the same on both.
  return { ...song, audio_url: ref, other_audio_url: song.audio_url, backing_track: role === 'track', first_downbeat_ms: null, track_arrangement: null };
}

/** To listen to and practice with: the recording, or the track when it is all there is. */
export const songHeard = <S extends SongAudio>(song: S): S => songWith(song, filesOf(song).recording ? 'recording' : 'track');

/** What a save changes places between a song's two files with: its own columns say so, or the switch of a song with both. */
export const movesFiles = (song: SongAudio, changes: object): boolean =>
  'other_audio_url' in changes || (!!song.other_audio_url && ('audio_url' in changes || 'backing_track' in changes));

/** A file that only changed place: its timings went with it, nothing is to be placed again. */
export const keptItsFile = (song: SongAudio, changes: SongAudio): boolean => {
  const next = { ...song, ...changes };
  return !!song.audio_url && (next.audio_url === song.other_audio_url || next.other_audio_url === song.audio_url);
};

/**
 * The timings of `ref` in a song's row as stored; null when the song doesn't have that file any more.
 * A song of mine that plays a band's files (My songs) holds their timings and no file: those marked as this
 * file's, else those of its place.
 */
export function timingsOf(row: Record<string, unknown>, ref: string): Record<string, unknown> | null {
  const other = row.other_audio_timing && typeof row.other_audio_timing === 'object' ? (row.other_audio_timing as Record<string, unknown>) : null;
  if (row.audio_url === ref) return row;
  if (row.other_audio_url === ref) return other ?? {};
  if (row.audio_url) return null;
  const key = audioKey(ref);
  const marks = [row, other].map((r) => (r ? markedAudio(r.tempo_map) : null));
  if (marks[0] === key) return row;
  if (marks[1] === key) return other;
  // Marked as another file's: the band has replaced it since, and none of this is this one's.
  const its = other && isTrackFile(ref) !== !!row.backing_track ? 1 : 0;
  return marks[its] ? null : [row, other][its];
}

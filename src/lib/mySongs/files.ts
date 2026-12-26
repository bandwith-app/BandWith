import type { Song } from '@/lib/services/songs';
import type { SongLink } from '@/lib/services/mySongs';
import { filesOf, placeFiles, type SongAudio } from '@/lib/songAudio';

/** The bands' own files on a song of mine that came from them: played and read, never saved on it. */
export interface BandFiles {
  audio_url: string | null;
  /** Its second file (335), and which one the band plays it with. */
  other_audio_url?: string | null;
  backing_track?: boolean | null;
  recordingFrom: string;
  recordingBandId: string | null;
  chart_url: string | null;
  chartFrom: string;
  /** The digital score, where it lives. */
  score: { bandId: string; songId: string } | null;
}

/** From the first band that has each; null when none lends anything. */
export function bandFilesOf(links: readonly SongLink[]): BandFiles | null {
  const audio = links.find((l) => l.files?.audio_url);
  const chart = links.find((l) => l.files?.chart_url);
  const score = links.find((l) => l.files?.score && l.source_song_id);
  if (!audio && !chart && !score) return null;
  return {
    audio_url: audio?.files?.audio_url ?? null,
    other_audio_url: audio?.files?.other_audio_url ?? null,
    backing_track: audio?.files?.backing_track ?? false,
    recordingFrom: audio?.band_name ?? '',
    recordingBandId: audio?.band_id ?? null,
    chart_url: chart?.files?.chart_url ?? null,
    chartFrom: chart?.band_name ?? '',
    score: score ? { bandId: score.band_id, songId: score.source_song_id! } : null,
  };
}

/**
 * My song with them on, for a player: never what is saved. A file of mine comes before the band's of the same
 * kind, and mine says which one the song is played with, however the band plays it now.
 */
export function withBandFiles<S extends SongAudio & { chart_url?: string | null }>(song: S, lent: BandFiles | null | undefined): S {
  if (!lent) return song;
  const mine = filesOf(song);
  const theirs = filesOf(lent);
  const files = { recording: mine.recording || theirs.recording, track: mine.track || theirs.track };
  if (files.recording === mine.recording && files.track === mine.track && (song.chart_url || !lent.chart_url)) return song;
  const { audio_url, other_audio_url } = placeFiles(files, !!song.backing_track);
  return { ...song, audio_url, ...(other_audio_url || song.other_audio_url ? { other_audio_url } : {}), chart_url: song.chart_url || lent.chart_url };
}

/** It played a band's recording that isn't there any more (I left, or the band took it away), and it has none of its own. */
export const recordingStopped = (song: { audio_url?: string | null }, links: readonly SongLink[]): boolean =>
  !song.audio_url && links.some((l) => l.recording) && !links.some((l) => l.files?.audio_url);

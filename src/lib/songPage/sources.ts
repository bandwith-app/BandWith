import { spotifyEmbedUrl, youTubeId } from '@/lib/recordingLinks';

/** What a song can be played from, always in this order. Its file is one or the other: `backing_track` says which. */
export type PlaySource = 'recording' | 'track' | 'youtube' | 'spotify' | 'none';

export function sourcesOf(song: { audio_url?: string | null; backing_track?: boolean | null; youtube_url?: string | null; spotify_id?: string | null }): PlaySource[] {
  return [
    ...(song.audio_url ? ([song.backing_track ? 'track' : 'recording'] as const) : []),
    ...(youTubeId(song.youtube_url) ? (['youtube'] as const) : []),
    ...(spotifyEmbedUrl(song.spotify_id) ? (['spotify'] as const) : []),
  ];
}

/** Played by somebody else's player: its time isn't ours, so nothing lights. */
export const isOutside = (s: PlaySource | null): s is 'youtube' | 'spotify' => s === 'youtube' || s === 'spotify';
export const isFile = (s: PlaySource | null): s is 'recording' | 'track' => s === 'recording' || s === 'track';

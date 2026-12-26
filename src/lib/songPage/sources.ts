import { filesOf, isTrackFile, songWith, type SongAudio } from '@/lib/songAudio';
import { spotifyEmbedUrl, youTubeId } from '@/lib/recordingLinks';

/** What a song can be played from, always in this order. With one file, `backing_track` says whether it is played over. */
export type PlaySource = 'recording' | 'track' | 'youtube' | 'spotify' | 'none';

export function sourcesOf(song: SongAudio & { youtube_url?: string | null; spotify_id?: string | null }): PlaySource[] {
  const files = filesOf(song);
  const one = song.backing_track || isTrackFile(song.audio_url) ? 'track' : 'recording';
  return [
    ...(files.recording && files.track ? (['recording', 'track'] as const) : song.audio_url ? ([one] as const) : []),
    ...(youTubeId(song.youtube_url) ? (['youtube'] as const) : []),
    ...(spotifyEmbedUrl(song.spotify_id) ? (['spotify'] as const) : []),
  ];
}

/** The song as this source plays it: the file it is, in front. */
export const songFor = <S extends SongAudio>(song: S, source: PlaySource): S => (isFile(source) && filesOf(song).recording && filesOf(song).track ? songWith(song, source) : song);

/** Played by somebody else's player: its time isn't ours, so nothing lights. */
export const isOutside = (s: PlaySource | null): s is 'youtube' | 'spotify' => s === 'youtube' || s === 'spotify';
export const isFile = (s: PlaySource | null): s is 'recording' | 'track' => s === 'recording' || s === 'track';

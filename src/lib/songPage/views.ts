import { listIdentity } from '@/lib/songListImport';
import { spotifyEmbedUrl, youTubeId } from '@/lib/recordingLinks';
import type { SongContent, SongView } from '@/lib/songFormat';

/** The words are one tab, with their chords or without. */
export const tabOf = (v: SongView): SongView => (v === 'chords' ? 'lyrics' : v);

/** The tabs of the song page. Unlike `availableViews`: the chart only when the song has one of its own. */
export function viewsOf(song: SongContent): SongView[] {
  return [
    ...(song.lyrics?.trim() || !song.chart ? (['lyrics'] as const) : []),
    ...(song.chart ? (['structure'] as const) : []),
    ...(song.score || song.digital ? (['score'] as const) : []),
  ];
}

/** The view asked for, or the nearest the song has. */
export function viewFor(song: SongContent, want: SongView): SongView {
  const has = (v: SongView) => viewsOf(song).includes(tabOf(v));
  if (has(want)) return want;
  if (want === 'score' && has('structure')) return 'structure';
  return has('chords') ? 'chords' : has('structure') ? 'structure' : 'score';
}

/** Where a song sounds from, in the order used everywhere. */
export type Source = 'rec' | 'youtube' | 'spotify';
export const sourcesOf = (song: { audio_url?: string | null; youtube_url?: string | null; spotify_id?: string | null }): Source[] => [
  ...(song.audio_url ? (['rec'] as const) : []),
  ...(youTubeId(song.youtube_url) ? (['youtube'] as const) : []),
  ...(spotifyEmbedUrl(song.spotify_id) ? (['spotify'] as const) : []),
];
/** A service's own player: the highlight can't follow it. */
export const isOutside = (x: Source | null | undefined) => x === 'youtube' || x === 'spotify';

/** The same song, already there: same title, and an artist that doesn't say otherwise. */
export function sameSong<S extends { title: string; artist?: string | null }>(songs: S[], title: string, artist?: string | null): S | undefined {
  const name = (t: string) => listIdentity(t).split('|')[0], who = (a?: string | null) => listIdentity('', a).split('|')[1];
  const t = name(title), a = who(artist);
  return t ? songs.find((s) => name(s.title) === t && (!a || !who(s.artist) || who(s.artist) === a)) : undefined;
}

/**
 * My songs: a private space that belongs to the person, not to a band. On the
 * server it is a hidden band with an owner and no members (325), so songs,
 * setlists, files and offline copies work there as in any band.
 */
import { supabase } from '../supabase';
import type { LinkState, SongFields, SongPart } from '../mySongs/versions';
import { linkState } from '../mySongs/versions';
import type { BandWithMembers } from './bands';
import type { Song } from './songs';

export interface SongLink {
  id: string;
  song_id: string;
  band_id: string;
  band_name: string;
  source_song_id: string | null;
  base: SongFields;
  member: boolean;
  /** The band's song now; null when it is gone, or I'm no longer in the band. */
  song: SongFields | null;
  proposal: { id: string; status: 'pending' | 'accepted' | 'accepted_edited' | 'rejected' | 'withdrawn'; reason: string | null; created_at: string; reviewed_at: string | null; reviewer: string | null } | null;
}

/** Something of mine changed (a song brought, a proposal sent or answered). */
export const MY_SONGS_CHANGED = 'bw-my-songs-changed';
export const mySongsChanged = () => window.dispatchEvent(new Event(MY_SONGS_CHANGED));

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<{ data: T | null; error: Error | null }> {
  try {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) throw error;
    return { data: data as T, error: null };
  } catch (error) {
    return { data: null, error: error as Error };
  }
}

/**
 * My space; null while I never opened My songs (`create` makes it). The server says only its id
 * (325: no app reads the row), the rest is the same for everybody. `is_personal`: isRealBand.
 */
export const getMySpace = async (create: boolean): Promise<{ data: BandWithMembers | null; error: Error | null }> => {
  const { data, error } = await call<string>('bw_my_space', { p_create: create });
  const space = data && ({ id: data, name: 'My songs', is_personal: true, created_at: '', updated_at: '', members: [], member_count: 1, user_role: 'admin' } as BandWithMembers);
  return { data: space || null, error };
};
export const getSongLinks = (songId?: string) => call<SongLink[]>('bw_my_song_links', { p_song_id: songId ?? null });

export const bringSongs = async (bandId: string, what: { songIds?: string[]; setlistId?: string }) => {
  const res = await call<{ added: number; there: number; setlist_id: string | null }>('bw_bring_songs', { p_band_id: bandId, p_song_ids: what.songIds ?? null, p_setlist_id: what.setlistId ?? null });
  if (res.data) mySongsChanged();
  return res;
};

/** To a band's admins; straight in where I'm one. `seen`: the band's song as I was looking at it. */
export const proposeSong = async (songId: string, bandId: string, message: string, seen: SongFields | null) => {
  const res = await call<{ status: 'pending' | 'added' | 'conflict' }>('bw_propose_song', { p_song_id: songId, p_band_id: bandId, p_message: message.trim() || null, p_seen: seen });
  if (res.data) mySongsChanged();
  return res;
};

/** The band's own changes: the picked parts over mine, the rest of mine kept; either way they are seen. */
export const takeBandSong = async (songId: string, bandId: string, parts: SongPart[]) => {
  const res = await call<Song>('bw_take_band_song', { p_song_id: songId, p_band_id: bandId, p_parts: parts });
  if (res.data) mySongsChanged();
  return res;
};

/** Accept the picked parts, or none. `seen`: the band's song as the admin was looking at it. */
export const reviewSongVersion = (id: string, decision: 'accept' | 'reject', opts: { parts?: SongPart[]; reason?: string; seen?: SongFields }) =>
  call<{ status?: string; conflict?: boolean; current?: SongFields }>('bw_review_song_version', {
    p_id: id,
    p_decision: decision,
    p_parts: opts.parts ?? [],
    p_reason: opts.reason?.trim() || null,
    p_seen: opts.seen ?? null,
  });

export const stateOfLink = (link: SongLink, mine: SongFields): LinkState => linkState({ member: link.member, song: link.song, base: link.base, mine, proposal: link.proposal });

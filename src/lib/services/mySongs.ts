/**
 * My songs: a private space that belongs to the person, not to a band. On the
 * server it is a hidden band with an owner and no members (325), so songs,
 * setlists, files and offline copies work there as in any band.
 */
import { supabase } from '../supabase';
import { deviceAccount } from '../deviceAccount';
import { flushLiveOutbox, readLiveOutbox } from '../liveOutbox';
import { marksCopied } from '../songPage/myMarks';
import type { LinkState, SongFields, SongPart } from '../mySongs/versions';
import { linkState } from '../mySongs/versions';
import { t } from '../i18n';
import { UserError } from '../userError';
import type { BandWithMembers } from './bands';
import type { Song } from './songs';

export interface SongLink {
  id: string;
  song_id: string;
  band_id: string;
  band_name: string;
  source_song_id: string | null;
  base: SongFields;
  /** The band had a recording when I took its song (326). */
  recording?: boolean;
  member: boolean;
  /** The band's song now; null when it is gone, or I'm no longer in the band. */
  song: SongFields | null;
  /** The band's own files, to play while I'm in it; never saved on my song. */
  files: { audio_url: string | null; /** Its second file, and which one it is played with (335). */ other_audio_url?: string | null; backing_track?: boolean | null; chart_url: string | null; score: boolean } | null;
  proposal: { id: string; kind: 'new_song' | 'version'; status: 'pending' | 'accepted' | 'accepted_edited' | 'rejected' | 'withdrawn'; reason: string | null; created_at: string; reviewed_at: string | null; reviewer: string | null } | null;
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

export const mySpace = (id: string): BandWithMembers => ({ id, name: 'My songs', is_personal: true, created_at: '', updated_at: '', members: [], member_count: 1, user_role: 'admin' }) as unknown as BandWithMembers;

/**
 * My space; null while I never opened My songs (`create` makes it). The server says only its id
 * (325: no app reads the row), the rest is the same for everybody. `is_personal`: isRealBand.
 */
export const getMySpace = async (create: boolean): Promise<{ data: BandWithMembers | null; error: Error | null }> => {
  const { data, error } = await call<string>('bw_my_space', { p_create: create });
  return { data: data ? mySpace(data) : null, error };
};
export const getSongLinks = async (songId?: string) => {
  const res = await call<SongLink[]>('bw_my_song_links', { p_song_id: songId ?? null });
  // The server sends of the band's song only what differs from `base` (326).
  return { ...res, data: res.data && res.data.map((l) => ({ ...l, song: l.song && { ...l.base, ...l.song } })) };
};

/** What I wrote on songs and still waits here goes first: the server copies what it has. */
const sendMine = async (): Promise<void> => {
  const me = deviceAccount();
  if (!me || !readLiveOutbox(me).some((o) => o.kind === 'marks' || o.kind === 'note' || o.kind === 'noteDelete')) return;
  const { liveOutboxApi } = await import('./liveOutboxApi');
  await flushLiveOutbox(me, liveOutboxApi).catch(() => undefined);
};

/** A band's songs to my place, with my marks, notes and files on them. */
export const bringSongs = async (bandId: string, what: { songIds?: string[]; setlistId?: string }) => {
  await sendMine();
  const res = await call<{ added: number; there: number; setlist_id: string | null }>('bw_bring_songs', { p_band_id: bandId, p_song_ids: what.songIds ?? null, p_setlist_id: what.setlistId ?? null });
  if (res.data) {
    void marksCopied();
    mySongsChanged();
  }
  return res;
};

/**
 * To a band's admins; straight in where I'm one. `seen`: the band's song as I was looking at it.
 * `linked`: the band already has one by that name; nothing sent, what differs is on the link now.
 */
export const proposeSong = async (songId: string, bandId: string, message: string, seen: SongFields | null) => {
  const res = await call<{ status: 'pending' | 'added' | 'conflict' | 'linked' }>('bw_propose_song', { p_song_id: songId, p_band_id: bandId, p_message: message.trim() || null, p_seen: seen });
  // The server's limits (327): trying again wouldn't help.
  if ((res.error as { code?: string } | null)?.code === '22001') return { data: null, error: new UserError(t('This song is too long to send. Shorten its lyrics or its note.')) };
  if (res.data) mySongsChanged();
  return res;
};

/** The band's own changes: the picked parts over mine, the rest of mine kept; either way they are seen. */
export const takeBandSong = async (songId: string, bandId: string, parts: SongPart[], seen: SongFields) => {
  const res = await call<{ status: 'taken' | 'conflict'; song?: Song }>('bw_take_band_song', { p_song_id: songId, p_band_id: bandId, p_parts: parts, p_seen: seen });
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

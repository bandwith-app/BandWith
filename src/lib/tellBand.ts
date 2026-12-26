/**
 * What the band hears after a save: a setlist changed, a song changed or added. On this device until
 * the server has it (heldWrites.ts), so the app closed right then, or no signal, never leaves the band
 * without it: it goes when the app opens again, or the signal is back, once and by the account that saved.
 *
 * Kept for a day only, and for a gig's setlist never past the gig's day: "2 songs moved" is there to look
 * at the setlist again before playing it. Later everybody has the new one in front of them, and an old
 * push reads as another change.
 */
import { deviceAccount, isDeviceAccount } from './deviceAccount';
import { dropHeld, hold, kept, type Held, type HeldOp, type ToHold } from './heldWrites';
import { isNoAnswer, isOfflineError, isServerUnreachable } from './offline/networkErrors';
import { sessionUserId } from './sessionUser';
import { songFieldsChanged, type SetlistChange, type SongField } from './setlistChanges';
import { supabase } from './supabase';
import { newUuid } from './uuid';

type Placed = { song_id: string; set_number?: number | null };
/** `want`, `seen`: kept before the save was answered. It is told only if the save is found on the server. */
export type BandNews =
  | { what: 'setlist'; setlistId: string; eventId?: string | null; change: SetlistChange | null; renamed?: boolean; want?: { songs: Placed[]; name?: string } }
  | { what: 'song'; songId: string; fields: SongField[]; seen?: string }
  | { what: 'added'; bandId: string; song: { id: string; title: string; artist?: string }; byName?: string };

export const NEWS_KEEP_MS = 24 * 60 * 60 * 1000;
const TYPE = 'bandNews';
type Sent = { error: unknown };

const opOf = (news: BandNews): ToHold => ({ kind: 'tap', key: `news:${newUuid()}`, type: TYPE, payload: { ...news, at: Date.now() } });

/** From before a save: the app closed before its answer, the band still hears of it, if it was saved. */
export const newsBefore = (news: BandNews): Held | null => hold(opOf(news));

/** A song, over the version on screen. */
export const songNewsBefore = (song: { id: string; updated_at?: string | null }, changes: Record<string, unknown>): Held | null =>
  song.updated_at ? newsBefore({ what: 'song', songId: song.id, fields: songFieldsChanged(changes), seen: song.updated_at }) : null;

/** An answer of the server, a refusal too, is the end of it. */
function settle(held: Held | null, error: unknown): void {
  if (error && (isOfflineError(error) || isNoAnswer(error) || isServerUnreachable(error))) held?.letGo();
  else held?.done();
}

/** Tells them now; not sent (no signal), it goes later by itself. */
export async function tellBand(news: BandNews, send: () => PromiseLike<Sent>): Promise<Sent> {
  const held = hold(opOf(news));
  let error: unknown = null;
  try {
    ({ error } = await send());
  } catch (e) {
    error = e;
  }
  settle(held, error);
  return { error };
}

export const sendSetlistSaved = (n: Extract<BandNews, { what: 'setlist' }>): PromiseLike<Sent> =>
  supabase.rpc('bw_notify_setlist_saved', {
    p_setlist_id: n.setlistId,
    p_event_id: n.eventId || null,
    p_moved: n.change?.moved ?? 0,
    p_added: n.change?.added ?? 0,
    p_removed: n.change?.removed ?? 0,
    p_renamed: !!n.renamed,
  });
export const sendSongUpdated = (n: Extract<BandNews, { what: 'song' }>): PromiseLike<Sent> =>
  supabase.rpc('bw_notify_song_updated', { p_song_id: n.songId, p_fields: n.fields });

async function send(news: BandNews): Promise<Sent> {
  if (news.what === 'setlist') return sendSetlistSaved(news);
  if (news.what === 'song') return sendSongUpdated(news);
  const { sendSongAdded } = await import('./services/notifications');
  return sendSongAdded(news);
}

const inOrder = (songs: Placed[]) => songs.map((s, i) => [s.set_number ?? 1, i, s.song_id] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([set, , id]) => `${set}:${id}`).join(' ');
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Read before it goes: saved at all, the song still there, the gig not over. Throws: it can't be read now. */
async function stillNews(news: BandNews, userId: string): Promise<boolean> {
  if (news.what === 'setlist') {
    if (news.eventId) {
      const { data, error } = await supabase.from('events').select('event_date').eq('id', news.eventId).maybeSingle();
      if (error) throw error;
      const day = (data as { event_date?: string | null } | null)?.event_date;
      if (!data || (day && String(day).slice(0, 10) < today())) return false;
    }
    if (!news.want) return true;
    const { data, error } = await supabase.from('setlist_songs').select('song_id, set_number, position').eq('setlist_id', news.setlistId).order('set_number', { ascending: true }).order('position', { ascending: true });
    if (error) throw error;
    if (inOrder((data ?? []) as Placed[]) !== inOrder(news.want.songs)) return false;
    if (news.want.name === undefined) return true;
    const named = await supabase.from('setlists').select('name').eq('id', news.setlistId).maybeSingle();
    if (named.error) throw named.error;
    return (named.data as { name?: string } | null)?.name === news.want.name;
  }
  const id = news.what === 'song' ? news.songId : news.song.id;
  if (news.what === 'song' && !news.seen) return true;
  const { data, error } = await supabase.from('songs').select('updated_at, updated_by').eq('id', id).maybeSingle();
  if (error) throw error;
  const row = data as { updated_at?: string | null; updated_by?: string | null } | null;
  if (!row || news.what === 'added') return !!row;
  // Not written, or somebody else's change since: theirs was told.
  return Date.parse(row.updated_at ?? '') !== Date.parse(news.seen!) && (!row.updated_by || row.updated_by === userId);
}

export const isBandNews = (o: HeldOp): boolean => o.kind === 'tap' && o.type === TYPE;
let telling: Promise<void> | null = null;
/** What no open page is telling any more (offline/handOver.ts), one at a time. */
export function tellKept(userId: string): Promise<void> {
  telling ??= (async () => {
    const mine = kept('tap', userId).filter((o) => isBandNews(o) && !o.held);
    if (!mine.length || (await sessionUserId()) !== userId) return;
    for (const { token: _token, held: _held, ...op } of mine) {
      if (deviceAccount() !== userId) return;
      const { at, ...news } = op.payload as BandNews & { at: number };
      if (Date.now() - at > NEWS_KEEP_MS) {
        dropHeld('tap', op.key);
        continue;
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) continue;
      // Held by this page from here: another one open does not tell it too.
      const held = hold(op);
      if (!held) continue;
      let error: unknown = null;
      try {
        if ((await stillNews(news, userId)) && isDeviceAccount(userId)) ({ error } = await send(news));
      } catch (e) {
        error = e;
      }
      settle(held, error);
    }
  })().finally(() => (telling = null));
  return telling;
}

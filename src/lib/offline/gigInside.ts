/**
 * What is in a gig that doesn't move its own row, its to-dos and the songs of its own setlist: as this phone
 * had it when the gig was deleted here, and again when the delete is sent, maybe a day later.
 */
import { supabase } from '@/lib/supabase';
import { t } from '@/lib/i18n';
import { deviceAccount } from '@/lib/deviceAccount';
import { isGone } from '@/lib/heldDeletes';
import { readLiveOutbox, type GigSince } from '@/lib/liveOutbox';
import { songFromRow } from '@/lib/livePack';
import { withMyKeys } from '@/lib/songPage/setKeyOutbox';

/** Song, set, and the key it has only there (null: its own; undefined: not known here). */
export type SongSeen = [song: string, set: number, key?: string | null];
export interface GigInside {
  /** Ids of its to-dos on this phone, mine not sent yet included. */
  todos?: string[];
  /** They are all it had: any other one is new. */
  allTodos?: true;
  /** Its setlist, in order; missing: not read here. */
  songs?: SongSeen[];
}

export const songSeen = (s: { songId?: string; setNumber?: number; key?: string; ownKey?: string }): SongSeen => [s.songId ?? '', s.setNumber ?? 1, s.ownKey ? (s.key ?? null) : null];

const sameSong = (a: SongSeen, b: SongSeen) => a[0] === b[0] && a[1] === b[1] && (a[2] === undefined || b[2] === undefined || a[2] === b[2]);
const read = async <T>(ask: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> => {
  const { data, error } = await ask;
  if (error) throw error;
  return (data ?? []) as T[];
};
const after = (stored: string | null | undefined, at: string) => !!stored && Date.parse(stored) > Date.parse(at);

async function newTodos(eventId: string, at: string, seen: GigInside): Promise<string[]> {
  const rows = await read<{ id: string; title: string | null; created_at: string | null }>(supabase.from('rehearsal_tasks').select('id, title, created_at').eq('event_id', eventId));
  return rows
    .filter((r) => !seen.todos?.includes(r.id) && !isGone('todo', r.id) && (seen.allTodos || after(r.created_at, at)))
    .map((r) => r.title?.trim() || t('New to-do'));
}

/** Its own setlist goes with it (eventDelete.ts): not one another gig plays too, nor one already gone. */
async function setlistChanged(eventId: string, setlistId: string, at: string, songs?: SongSeen[]): Promise<boolean> {
  const [list, others] = await Promise.all([
    read<{ updated_at: string | null }>(supabase.from('setlists').select('updated_at').eq('id', setlistId)),
    read<{ id: string }>(supabase.from('events').select('id').eq('setlist_id', setlistId).neq('id', eventId)),
  ]);
  if (list.length === 0 || others.length > 0) return false;
  const stored = await read<{ id: string; song_id: string; key?: string | null; set_number: number | null; position: number; created_at: string | null }>(
    supabase.from('setlist_songs').select('*, song:songs(key, chord_chart)').eq('setlist_id', setlistId),
  );
  if (!songs) return after(list[0].updated_at, at) || stored.some((r) => after(r.created_at, at));
  // A song deleted here just before goes first.
  const now = withMyKeys(stored)
    .sort((a, b) => (a.set_number ?? 1) - (b.set_number ?? 1) || a.position - b.position)
    .map((r) => ({ seen: songSeen(songFromRow(r, '')), key: r.key ?? null }))
    .filter(({ seen }) => !isGone('song', seen[0]));
  const was = songs.filter(([id]) => !isGone('song', id));
  if (now.length !== was.length) return true;
  // An order of mine, made on stage, still to be sent: only which songs.
  if (readLiveOutbox(deviceAccount()).some((o) => o.kind === 'order' && o.setlistId === setlistId)) {
    const ids = (l: SongSeen[]) => l.map(([id]) => id).sort().join();
    return ids(now.map((n) => n.seen)) !== ids(was);
  }
  // Its key as the page reads it, or as it is written in the row (a setlist of mine that waited).
  return was.some((s, i) => !sameSong(s, now[i].seen) && !sameSong(s, [now[i].seen[0], now[i].seen[1], now[i].key]));
}

/** What came in it after it was deleted here; null: nothing. Throws when it can't be read: nothing is decided. */
export async function insideSince(p: { eventId: string; setlistId?: string | null; at?: string; inside?: GigInside }): Promise<GigSince | null> {
  if (!p.at) return null;
  const [todos, setlist] = await Promise.all([newTodos(p.eventId, p.at, p.inside ?? {}), p.setlistId ? setlistChanged(p.eventId, p.setlistId, p.at, p.inside?.songs) : false]);
  return todos.length > 0 || setlist ? { ...(todos.length > 0 ? { todos } : {}), ...(setlist ? { setlist } : {}) } : null;
}

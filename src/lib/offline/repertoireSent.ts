import { deviceAccount } from '../deviceAccount';
import { inPlay } from '@/lib/setMarks';
import type { Setlist, SetlistSong, Song } from '../services/songs';
import { keepRepertoire, readRepertoire, type KeptRepertoire } from './repertoire';
import { refusedSongIds, type QueuedSetlist, type QueuedSong, type RepertoireMutationType } from './repertoireReplay';
import { withSongEdit, type QueuedSongEdit } from './songEditReplay';

/** `rows`: as saved, when the server said them. */
export function withSent(kept: KeptRepertoire, type: RepertoireMutationType, payload: unknown, now: number, rows?: readonly Partial<SetlistSong>[]): KeptRepertoire {
  if (type === 'edit_song') {
    const p = payload as QueuedSongEdit;
    const edit = (list: Song[]) => list.map((s) => (s.id === p.songId ? withSongEdit(s, p) : s));
    return { ...kept, songs: edit(kept.songs), ...(kept.archived ? { archived: edit(kept.archived) } : {}) };
  }
  const at = new Date(now).toISOString();
  if (type === 'create_song') {
    const { row } = payload as QueuedSong;
    const song = { created_at: at, updated_at: at, ...row } as Song;
    return { ...kept, songs: [...kept.songs.filter((s) => s.id !== song.id), song] };
  }
  const p = payload as QueuedSetlist;
  const was = kept.setlists.find((s) => s.id === p.setlistId);
  // Made by somebody else since this copy, and only its order changed here: not known enough to add.
  if (!was && type === 'save_setlist') return kept;
  // Each song keeps what this setlist says of it (its note, who sings it).
  const left = [...(was?.rows ?? [])];
  const order = (rows ?? p.songs.map(({ title: _title, ...s }) => s)).map((s, i) => {
    const same = left.findIndex((x) => (s.id && x.id ? x.id === s.id : x.song_id === s.song_id));
    const before = same >= 0 ? left.splice(same, 1)[0] : undefined;
    return { created_at: at, ...before, ...s, setlist_id: p.setlistId, position: i + 1 } as unknown as SetlistSong;
  });
  const base = was ?? ({ id: p.setlistId, band_id: p.bandId, name: p.name, is_template: false, created_at: at } as Setlist);
  const lasts = new Map([...(kept.archived ?? []), ...kept.songs].map((s) => [s.id, Number((s as { duration_seconds?: number | null }).duration_seconds) || 0]));
  const played = inPlay(order);
  const seconds = played.reduce((sum, s) => sum + (lasts.get(s.song_id) ?? 0), 0);
  const next = { ...base, ...(p.keepName ? {} : { name: p.name }), song_count: played.length, total_duration_seconds: seconds, updated_at: at, rows: order, rowsAt: now };
  return { ...kept, setlists: was ? kept.setlists.map((s) => (s.id === p.setlistId ? next : s)) : [next, ...kept.setlists] };
}

/**
 * A song or a setlist saved with no signal has just been sent, or a setlist was saved from a gig's page:
 * the repertoire kept on this device has it at once. It was read again only when Repertoire was opened, or
 * after three hours: with no signal in between, the setlist was the one from before (final review of 1.2.0).
 */
export async function keepSentRepertoire(type: RepertoireMutationType, payload: unknown, rows?: readonly Partial<SetlistSong>[], now = Date.now()): Promise<void> {
  const me = deviceAccount();
  const bandId = (payload as { bandId?: string } | null)?.bandId;
  const kept = me && bandId ? await readRepertoire(me, bandId) : null;
  if (!kept) return;
  // It went without the songs the server had refused.
  const gone = refusedSongIds(me!);
  const { songs } = payload as Partial<QueuedSetlist>;
  const sent = songs && gone.size > 0 ? { ...(payload as object), songs: songs.filter((s) => !gone.has(s.song_id)) } : payload;
  await keepRepertoire(me, bandId!, withSent(kept, type, sent, now, rows));
}

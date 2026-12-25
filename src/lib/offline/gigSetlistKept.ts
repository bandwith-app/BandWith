/** A gig's setlist changed on the gig's page with no signal: what waits to be sent, and how the page shows it. */
import type { QueuedEventExtras } from './eventExtras';
import type { QueuedSetlist } from './repertoireReplay';
import { changeQueuedMutation, enqueueMutation, getPendingMutations, type OfflineMutation } from './syncQueue';

export interface KeptGigSong {
  song_id: string;
  set_number: number;
  key?: string;
  title?: string;
  artist?: string;
}

const ofGig = (eventId: string, setlistId: string | null) => (m: OfflineMutation) =>
  m.type === 'update_event' && m.payload?.eventId === eventId && !!m.payload?.extras?.setlist && (m.payload.extras.setlist.loaded?.id ?? null) === setlistId;

/** A gig with no setlist yet: made and linked when it is sent. Changed again while it waits, it is still one. */
export async function keepNewGigSetlist(
  eventId: string,
  setlist: { bandId: string; name: string; clientId: string; songs: KeptGigSong[]; /** Made already with these songs, not linked to the gig yet. */ made?: { song_id: string; set_number: number }[] },
  owner?: string | null,
): Promise<void> {
  const songs = setlist.songs.map(({ song_id, set_number, key }, position) => ({ song_id, set_number, position, ...(key ? { key } : {}) }));
  const names = Object.fromEntries(setlist.songs.map((s) => [s.song_id, { title: s.title ?? '', ...(s.artist ? { artist: s.artist } : {}) }]));
  const changed = await changeQueuedMutation(
    ofGig(eventId, null),
    (m) => {
      const extras = m.payload.extras as QueuedEventExtras;
      const was = extras.setlist!;
      return { ...m.payload, extras: { ...extras, setlist: { ...was, songs, names: { ...was.names, ...names }, cleared: songs.length === 0, earlier: [...(was.earlier ?? []), was.songs] } } };
    },
    owner,
  );
  if (changed) return;
  await enqueueMutation(
    'update_event',
    { eventId, updates: {}, extrasOnly: true, extras: { setlist: { tell: true, bandId: setlist.bandId, name: setlist.name, clientId: setlist.clientId, songs, names, loaded: { id: null, songs: [] }, ...(setlist.made ? { earlier: [setlist.made.map((s, position) => ({ ...s, position }))] } : {}) } } },
    undefined,
    owner !== undefined ? { owner } : {},
  );
}

/** The gig's setlist as it waits on this device; null: nothing waits. */
export async function waitingGigSetlist(eventId?: string | null, setlistId?: string | null): Promise<{ id: string | null; songs: KeptGigSong[] } | null> {
  const queue = await getPendingMutations().catch(() => [] as OfflineMutation[]);
  const saved = setlistId ? queue.find((m) => m.type === 'save_setlist' && m.payload?.setlistId === setlistId) : undefined;
  if (saved) {
    const p = saved.payload as QueuedSetlist;
    return { id: p.setlistId, songs: p.songs.map(({ song_id, set_number, title, key }) => ({ song_id, set_number, title, ...(key ? { key } : {}) })) };
  }
  const made = eventId ? queue.filter(ofGig(eventId, setlistId ?? null)).pop() : undefined;
  if (!made) return null;
  const s = (made.payload.extras as QueuedEventExtras).setlist!;
  return { id: setlistId ?? s.clientId ?? null, songs: s.songs.map(({ song_id, set_number, key }) => ({ song_id, set_number, ...(key ? { key } : {}), ...s.names?.[song_id] })) };
}

/** The songs on the page as they wait to be sent: the ones already there keep all they have, a new one its title. */
export function withWaitingSongs<S extends { songId?: string; setNumber?: number; title: string; artist?: string }>(shown: S[], waiting: { songs: KeptGigSong[] } | null): S[] {
  if (!waiting) return shown;
  const left = [...shown];
  return waiting.songs.map((w) => {
    const at = left.findIndex((s) => s.songId === w.song_id);
    const was = at >= 0 ? left.splice(at, 1)[0] : ({ songId: w.song_id, title: w.title ?? '', artist: w.artist } as S);
    return { ...was, setNumber: w.set_number };
  });
}

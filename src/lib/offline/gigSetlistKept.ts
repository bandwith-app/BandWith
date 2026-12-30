/** A gig's setlist changed on the gig's page with no signal: what waits to be sent, and how the page shows it. */
import type { QueuedEventExtras } from './eventExtras';
import type { QueuedSetlist } from './repertoireReplay';
import { playedKeyOf, setShift } from '../songPage/setKeys';
import { withSetMarks } from '../setMarks';
import { changeQueuedMutation, enqueueMutation, getPendingMutations, type OfflineMutation } from './syncQueue';

export interface KeptGigSong {
  song_id: string;
  set_number: number;
  /** The key it is played in here, null for the song's own; missing: as its row has it. */
  key?: string | null;
  set_name?: string | null;
  spare?: boolean | null;
  title?: string;
  artist?: string;
}

/** A row as it waits: its own fields, the key and the marks only when they are said. */
const sentRow = ({ song_id, set_number, key, set_name, spare }: Omit<KeptGigSong, 'title' | 'artist'>) =>
  ({ song_id, set_number, ...(key !== undefined ? { key } : {}), ...(spare !== undefined && spare !== null ? { set_name: set_name ?? null, spare } : {}) });

const ofGig = (eventId: string, setlistId: string | null) => (m: OfflineMutation) =>
  m.type === 'update_event' && m.payload?.eventId === eventId && !!m.payload?.extras?.setlist && (m.payload.extras.setlist.loaded?.id ?? null) === setlistId;

/** A gig with no setlist yet: made and linked when it is sent. Changed again while it waits, it is still one. */
export async function keepNewGigSetlist(
  eventId: string,
  setlist: { bandId: string; name: string; clientId: string; songs: KeptGigSong[]; /** Made already with these songs, not linked to the gig yet. */ made?: { song_id: string; set_number: number }[] },
  owner?: string | null,
): Promise<void> {
  const songs = setlist.songs.map(({ title: _title, artist: _artist, ...s }, position) => ({ ...sentRow(s), position }));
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
    return { id: p.setlistId, songs: p.songs.map(({ song_id, set_number, title, key, set_name, spare }) => ({ ...sentRow({ song_id, set_number, key, set_name, spare }), title })) };
  }
  const made = eventId ? queue.filter(ofGig(eventId, setlistId ?? null)).pop() : undefined;
  if (!made) return null;
  const s = (made.payload.extras as QueuedEventExtras).setlist!;
  return { id: setlistId ?? s.clientId ?? null, songs: s.songs.map((w) => ({ ...sentRow(w), ...s.names?.[w.song_id] })) };
}

/** `setKey`: said again if the list is saved once more while it waits. */
const inKey = (own: string | undefined, key: string | null) => {
  const moved = !!own && setShift(key, own) !== 0;
  return { key: moved ? playedKeyOf(key, own!) : own, ownKey: moved ? own : undefined, setKey: key };
};

/** The songs on the page as they wait to be sent: the ones already there keep all they have, in the key they wait with; a new one its title. */
export function withWaitingSongs<S extends { songId?: string; setNumber?: number; setName?: string; spare?: boolean; title: string; artist?: string; key?: string; ownKey?: string }>(shown: S[], waiting: { songs: KeptGigSong[] } | null): S[] {
  if (!waiting) return shown;
  const left = [...shown];
  return withSetMarks(waiting.songs.map((w) => {
    const at = left.findIndex((s) => s.songId === w.song_id);
    const was = at >= 0 ? left.splice(at, 1)[0] : ({ songId: w.song_id, title: w.title ?? '', artist: w.artist } as S);
    return { ...was, ...(w.key !== undefined ? inKey(was.ownKey ?? was.key, w.key) : {}), ...(w.spare !== undefined ? { setName: w.set_name ?? undefined, spare: !!w.spare } : {}), setNumber: w.set_number };
  }));
}

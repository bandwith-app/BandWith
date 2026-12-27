/**
 * My notes on the songs, all of them on this device, as my pencil is (songPage/myMarks.ts): on stage with
 * no signal a song in no saved gig has its notes too. Read when the app opens and the signal is back.
 * Only on songs I can read (bands I'm in, My songs): a note on a line quotes its words, and those of a band left don't come back.
 */
import { supabase } from '../supabase';
import { deviceAccount } from '../deviceAccount';
import type { PersonalNote } from '../personalNotes';
import { readAllPages } from '../services/allPages';
import { changeCopy, keptRead, readCopy } from './keptCopy';

const COPY = 'my_notes';
const COLUMNS = 'id, song_id, anchor, body, created_at, updated_at, song:songs!inner(id)';

export async function keepMyNotes(): Promise<void> {
  const me = deviceAccount();
  if (!me) return;
  // Only to keep them: nothing here shows an answer, so a failure leaves the copy as it is.
  await keptRead<{ data: PersonalNote[]; error: unknown }>(
    COPY,
    null,
    async () => {
      const res = await readAllPages<PersonalNote & { song?: unknown }>((from, to) => supabase.from('song_personal_notes').select(COLUMNS).eq('user_id', me).order('id').range(from, to) as never);
      return { ...res, data: (res.data ?? []).filter((n) => n.song).map(({ song: _song, ...n }) => n as PersonalNote) };
    },
    () => true,
  ).catch(() => undefined);
}

/** Just read, or changed, on its page. */
export const keepSongNotes = (songId: string, notes: PersonalNote[]): Promise<void> =>
  changeCopy<PersonalNote[]>(COPY, null, (was) => [...was.filter((n) => n.song_id !== songId), ...notes]);

/** null: never read on this device. */
export async function keptSongNotes(songId: string): Promise<PersonalNote[] | null> {
  const copy = await readCopy<PersonalNote[]>(COPY, null).catch(() => null);
  if (!Array.isArray(copy?.value)) return null;
  return copy.value
    .filter((n) => n?.song_id === songId && !!n.anchor)
    .sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')));
}

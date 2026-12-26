/**
 * Saves the pages of a song's score (336): the added photos and PDFs go up
 * first, then the whole row at once. When anything stops on the way, what went
 * up is taken away again, the song keeps the pages it had, and it says what to do.
 */
import { supabase } from '@/lib/supabase';
import { isFlagOn } from '@/lib/appFlags';
import { t } from '@/lib/i18n';
import { UserError } from '@/lib/userError';
import { newUuid } from '@/lib/uuid';
import { isStoredSongFile, policyRefusal, SONG_CHART_MAX_BYTES, storageFullError, uploadOverStorage } from '@/lib/services/songFiles';
import { notePlanUse } from '@/lib/planNudge';
import { heldPaper, keepSent, loadPapers, notePaper, PAGES_BUCKET } from '@/lib/pages/store';
import { isAdded, toSend, type PagesDraft } from '@/lib/pages/draft';
import { paperFromRow, startsOn, type Page, type PageFile, type SongPaper } from '@/lib/pages/paper';

const TYPES: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** The files gone up for a save still under way, by the names the draft gives them. */
export type Sent = Map<string, string>;

/** Those files go again: the save didn't get to use them. */
export const takeBack = async (sent: Sent): Promise<void> => {
  const paths = [...sent.values()];
  sent.clear();
  if (paths.length) await supabase.storage.from(PAGES_BUCKET).remove(paths).then(undefined, () => undefined);
};

const isNetwork = (e: { message?: string; status?: unknown; statusCode?: unknown }) => !(e.status ?? e.statusCode) && /fetch|network|load failed|connection/i.test(e.message ?? '');

/** Why a page didn't go up, in words, with what to do. */
async function whyNot(bandId: string, file: File, e: { message?: string; status?: unknown; statusCode?: unknown }, n: number, of: number): Promise<Error> {
  if (isNetwork(e)) {
    return new UserError(
      of > 1
        ? t('The connection stopped at file {n} of {total}. Nothing was changed, your pages are still here: save again when you’re back online.', { n, total: of })
        : t('The connection stopped. Nothing was changed, your pages are still here: save again when you’re back online.'),
    );
  }
  if (policyRefusal(e) && (await uploadOverStorage(bandId, file.size))) return storageFullError(bandId);
  return new UserError(t('“{name}” didn’t go up. Nothing was changed: save again, or take that page out.', { name: file.name }));
}

/**
 * The added files go up, one after the other. All of them, or none: at the
 * first that doesn't, those before it are deleted and it throws in words.
 */
export async function sendPageFiles(bandId: string, songId: string, draft: PagesDraft): Promise<Sent> {
  const sent: Sent = new Map();
  const keys = toSend(draft);
  try {
    for (const [i, key] of keys.entries()) {
      const file = draft.adds[key];
      const ext = TYPES[file.type];
      if (!ext || file.size > SONG_CHART_MAX_BYTES) throw await whyNot(bandId, file, { status: 415 }, i + 1, keys.length);
      const path = `${bandId}/${songId}/${newUuid()}.${ext}`;
      // Named before it goes: an answer that is lost may still have left the file there.
      sent.set(key, path);
      const { error } = await supabase.storage.from(PAGES_BUCKET).upload(path, file, { contentType: file.type, upsert: false, cacheControl: '3600' }).catch((e: unknown) => ({ error: e as Error }));
      if (error) throw await whyNot(bandId, file, error, i + 1, keys.length);
    }
  } catch (e) {
    await takeBack(sent);
    throw e;
  }
  if (sent.size) void notePlanUse(bandId, 'storage_mb');
  return sent;
}

export type PagesSaved = { paper: SongPaper | null; conflict?: false } | { conflict: true; theirs: SongPaper | null; gone: string[] };

/** Someone else's pages, saved while these were being made. */
const CONFLICT = 'conflict';

/** Writes the row, its files already up (sendPageFiles). When it can't, those files go again. */
export async function savePages(userId: string | null | undefined, song: { id: string; band_id: string; chart_url: string }, draft: PagesDraft, sent: Sent): Promise<PagesSaved> {
  const real = (file: string | undefined) => (isAdded(file) ? sent.get(file) : file);
  const pages = draft.pages?.map((p): Page => {
    const { file: _, ...rest } = p;
    const file = real(p.file);
    return file ? { ...rest, file } : rest;
  }) ?? null;
  const used = new Set((pages ?? []).flatMap((p) => p.file ?? []));
  const files: PageFile[] = [
    ...draft.files.filter((f) => used.has(f.path)),
    ...[...sent].map(([key, path]) => ({ path, name: draft.adds[key].name.slice(0, 200) })),
  ];
  const starts = pages ? startsOn(pages, draft.starts) : draft.starts;
  try {
    const { data, error } = await supabase.rpc('bw_save_song_pages', { p_song_id: song.id, p_chart_ref: song.chart_url, p_files: files, p_pages: pages, p_starts: starts, p_seen: draft.seen });
    if (error) throw error;
    const answer = (data ?? {}) as { status?: string; updated_at?: string | null; unused?: string[] };
    if (answer.status === CONFLICT) {
      await takeBack(sent);
      const read = await loadPapers(userId, [song.chart_url]);
      const theirs = heldPaper(userId, song.chart_url, song.id);
      const row = theirs?.songId === song.id ? theirs : null;
      // A photo they took out is deleted with their save: mine can't show it any more.
      const there = new Set((row?.files ?? []).map((f) => f.path));
      return { conflict: true, theirs: row, gone: read ? draft.files.map((f) => f.path).filter((p) => !there.has(p)) : [] };
    }
    if (answer.status !== 'saved') throw new Error('not saved');
    const paper: SongPaper | null = answer.updated_at ? { songId: song.id, bandId: song.band_id, chartRef: song.chart_url, files, pages, starts, updatedAt: answer.updated_at } : null;
    for (const [key, path] of sent) void keepSent(userId, path, draft.adds[key]);
    sent.clear();
    await notePaper(userId, song.chart_url, song.id, paper);
    if (answer.unused?.length) void supabase.storage.from(PAGES_BUCKET).remove(answer.unused).then(undefined, () => undefined);
    void tidyPages(song.band_id);
    return { paper };
  } catch (e) {
    await takeBack(sent);
    throw new UserError(isNetwork(e as Error) ? t('The connection stopped before the pages were saved. They are still here: save again when you’re back online.') : t('The pages weren’t saved. They are still here: save again.'));
  }
}

const tidied = new Map<string, number>();
/** Deletes the band's page files no song uses: those of a song deleted, or of an upload that stopped with the app. Quiet, now and then. */
export async function tidyPages(bandId: string | null | undefined, now = false): Promise<void> {
  if (!bandId || !isFlagOn('song_pages') || (!now && Date.now() - (tidied.get(bandId) ?? 0) < 10 * 60_000)) return;
  tidied.set(bandId, Date.now());
  try {
    const { data } = await supabase.rpc('bw_song_pages_unused', { p_band_id: bandId });
    const names = Array.isArray(data) ? (data as unknown[]).filter((n): n is string => typeof n === 'string') : [];
    if (names.length) await supabase.storage.from(PAGES_BUCKET).remove(names);
  } catch {
    // Another time.
  }
}

/**
 * The files of these songs' pages, before the songs go: once they are gone,
 * nothing says which song they were of (tidyPages finds them, a week later).
 */
export async function pageFilesOf(songIds: readonly string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!songIds.length || !isFlagOn('song_pages')) return out;
  try {
    const { data } = await supabase.from('song_pages').select('song_id, files').in('song_id', [...songIds]);
    for (const r of (data ?? []) as { song_id: string; files: PageFile[] | null }[]) out.set(r.song_id, (r.files ?? []).map((f) => f.path));
  } catch {
    // The song goes all the same.
  }
  return out;
}
export const removePageFiles = async (paths: readonly string[]): Promise<void> => {
  if (paths.length) await supabase.storage.from(PAGES_BUCKET).remove([...paths]).then(undefined, () => undefined);
};

/**
 * The pages of a song for its copy in another band, which can't read the first
 * band's files: they are copied too. Nothing left behind when it can't be done.
 * False: not done, to be tried again. Already there: nothing to do.
 */
export async function copyPages(from: { id: string; chart_url?: string | null }, to: { id: string; band_id: string; chart_url: string | null }): Promise<boolean> {
  if (!isFlagOn('song_pages') || !isStoredSongFile(from.chart_url) || !to.chart_url) return true;
  const { data, error } = await supabase.from('song_pages').select('song_id, band_id, chart_ref, files, pages, starts, updated_at').in('song_id', [from.id, to.id]);
  if (error) return false;
  const rows = ((data ?? []) as Record<string, unknown>[]).map(paperFromRow);
  const was = rows.find((r) => r.songId === from.id && r.chartRef === from.chart_url);
  if (!was || rows.some((r) => r.songId === to.id)) return true;
  const bucket = supabase.storage.from(PAGES_BUCKET);
  const made = new Map<string, string>();
  try {
    for (const f of was.files) {
      const path = `${to.band_id}/${to.id}/${newUuid()}.${f.path.split('.').pop()}`;
      made.set(f.path, path);
      const { error: e } = await bucket.copy(f.path, path);
      if (e) throw e;
    }
    const { data: saved, error: e } = await supabase.rpc('bw_save_song_pages', {
      p_song_id: to.id,
      p_chart_ref: to.chart_url,
      p_files: was.files.map((f) => ({ ...f, path: made.get(f.path)! })),
      p_pages: was.pages?.map((p) => (p.file ? { ...p, file: made.get(p.file) } : p)) ?? null,
      p_starts: was.starts,
      p_seen: null,
    });
    if (e || (saved as { status?: string } | null)?.status !== 'saved') throw e ?? new Error('not saved');
    return true;
  } catch {
    if (made.size) await bucket.remove([...made.values()]).then(undefined, () => undefined);
    return false;
  }
}

/**
 * A song’s digital score (320): added from a file, its parts
 * given out, taken away. Band admins only (the database checks it).
 */
import { asAnchor, type Anchor } from '@/lib/score/move';
import { supabase } from '@/lib/supabase';
import { newRowKey } from '@/lib/uuid';
import { musicXmlForm, musicXmlText } from '@/lib/musicxml';
import { scoreParts, type ScoreForm, type ScorePart } from '@/lib/score/parts';
import { zipScore } from '@/lib/score/mxl';
import { noteScore, SCORE_BUCKET, type SongScore } from '@/lib/score/store';

export type ScoreSource = 'file' | 'photo';
export type ScoreProblem = 'not-musicxml' | 'too-large' | 'no-parts' | 'offline' | 'refused' | 'failed';

/** Part id → the members who play it (a section shares one). */
export type ScorePlayers = Record<string, string[]>;

export interface ScoreFile {
  xml: string;
  fileName: string | null;
  parts: ScorePart[];
  form: ScoreForm;
}

const MIME_XML = 'application/vnd.recordare.musicxml+xml';
const MIME_MXL = 'application/vnd.recordare.musicxml';
/** The bucket's own limit (320). */
const MAX_BYTES = 20 * 1024 * 1024;

const problemOf = (e: unknown): ScoreProblem => {
  const m = e instanceof Error ? e.message : '';
  return m === 'too-large' ? 'too-large' : 'not-musicxml';
};

/** What is in a score, before anything is saved. */
export function readScoreText(xml: string, fileName: string | null): { file: ScoreFile; problem: null } | { file: null; problem: ScoreProblem } {
  try {
    const parts = scoreParts(xml);
    if (!parts.length) return { file: null, problem: 'no-parts' };
    return { file: { xml, fileName, parts, form: musicXmlForm(xml) }, problem: null };
  } catch (e) {
    return { file: null, problem: problemOf(e) };
  }
}

export async function readScoreFile(file: File): Promise<ReturnType<typeof readScoreText>> {
  if (file.size > MAX_BYTES) return { file: null, problem: 'too-large' };
  try {
    return readScoreText(await musicXmlText(new Uint8Array(await file.arrayBuffer())), file.name.slice(0, 200));
  } catch (e) {
    return { file: null, problem: problemOf(e) };
  }
}

const refusal = (error: { code?: string; message?: string }): ScoreProblem =>
  error.code === '42501' ? 'refused' : /fetch|network|load failed/i.test(error.message ?? '') ? 'offline' : 'failed';

/** What bw_save_score and bw_remove_score answer: the song's files no score uses any more. */
type Unused = { unused?: string[] } | null;
const removeFiles = async (paths: string[] | null | undefined) => {
  if (paths?.length) await supabase.storage.from(SCORE_BUCKET).remove(paths).catch(() => undefined);
};

/** The score files of songs about to be deleted, by song: they go once the songs are gone (removeScoreFiles). */
export async function scoreFilesOf(songs: { id: string }[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  try {
    // Whatever the flag says: scores added while it was on leave their files too.
    const ids = songs.map((s) => s.id);
    if (!ids.length) return out;
    const { data } = await supabase.from('song_scores').select('song_id, path').in('song_id', ids);
    for (const r of (data ?? []) as { song_id: string; path: string }[]) out.set(r.song_id, r.path);
  } catch {
    // The song goes all the same.
  }
  return out;
}
export const removeScoreFiles = removeFiles;

type Saved = { score: SongScore; problem: null } | { score: null; problem: ScoreProblem };

/** The anchor as the database kept it; null: not read (or a database without 346). */
async function storedAnchor(songId: string): Promise<Anchor | null> {
  try {
    const { data } = await supabase.from('song_scores').select('anchor').eq('song_id', songId).maybeSingle();
    return asAnchor((data as { anchor?: unknown } | null)?.anchor);
  } catch {
    return null;
  }
}

/** Uploads a score and makes it the song's, with who plays what. The one it replaces goes. */
export async function saveScore(
  userId: string | null | undefined,
  bandId: string,
  songId: string,
  file: ScoreFile,
  /** `anchor`: the song as the editor had it when the file was picked. Without it the database takes the song as stored. */
  opts: { source: ScoreSource; players: ScorePlayers; anchor?: Anchor },
): Promise<Saved> {
  const zipped = await zipScore(file.xml);
  const body = new Blob([(zipped ?? file.xml) as BlobPart], { type: zipped ? MIME_MXL : MIME_XML });
  if (body.size > MAX_BYTES) return { score: null, problem: 'too-large' };
  const path = `${bandId}/${songId}/${newRowKey('score')}.${zipped ? 'mxl' : 'musicxml'}`;
  try {
    const up = await supabase.storage.from(SCORE_BUCKET).upload(path, body, { contentType: body.type, upsert: false });
    if (up.error) return { score: null, problem: refusal(up.error as { message?: string }) };
    const send = (form: unknown) =>
      supabase.rpc('bw_save_score', {
        p_song_id: songId,
        p_path: path,
        p_file_name: file.fileName,
        p_parts: file.parts,
        p_form: form,
        p_source: opts.source,
        p_players: opts.players,
      });
    let { data, error } = await send(opts.anchor ? { ...file.form, anchor: opts.anchor } : file.form);
    // A form at the size limit: the file is worth more than its anchor.
    if (opts.anchor && error?.code === '23514') ({ data, error } = await send(file.form));
    if (error) {
      // The song keeps the score it had; the file nobody uses goes.
      await removeFiles([path]);
      return { score: null, problem: refusal(error) };
    }
    const players = Object.fromEntries(Object.entries(opts.players).flatMap(([part, users]) => users.map((u) => [u, part])));
    const score: SongScore = {
      songId, bandId, path, fileName: file.fileName, parts: file.parts, form: file.form, source: opts.source, updatedAt: new Date().toISOString(), players,
    };
    const anchor = (await storedAnchor(songId)) ?? opts.anchor;
    if (anchor) score.anchor = anchor;
    await noteScore(userId, bandId, songId, score, file.xml);
    void removeFiles((data as Unused)?.unused);
    return { score, problem: null };
  } catch {
    return { score: null, problem: 'offline' };
  }
}

export async function assignParts(userId: string | null | undefined, score: SongScore, players: ScorePlayers): Promise<Saved> {
  try {
    const { error } = await supabase.rpc('bw_assign_score_parts', { p_song_id: score.songId, p_players: players });
    if (error) return { score: null, problem: refusal(error) };
    const next = { ...score, players: Object.fromEntries(Object.entries(players).flatMap(([part, users]) => users.map((u) => [u, part]))) };
    await noteScore(userId, score.bandId, score.songId, next);
    return { score: next, problem: null };
  } catch {
    return { score: null, problem: 'offline' };
  }
}

export async function removeScore(userId: string | null | undefined, score: SongScore): Promise<ScoreProblem | null> {
  try {
    const { data, error } = await supabase.rpc('bw_remove_score', { p_song_id: score.songId });
    if (error) return refusal(error);
    await noteScore(userId, score.bandId, score.songId, null);
    void removeFiles((data as Unused)?.unused);
    return null;
  } catch {
    return 'offline';
  }
}

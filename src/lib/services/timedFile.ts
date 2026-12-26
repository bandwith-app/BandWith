/**
 * A song's timing belongs to the file it was made on (335: a song may have two, and they change places).
 *
 * What is saved carries that file's key (`audio`), so the database puts it beside the right one, wherever it is
 * by then. Taking a timing away carries nothing: it is written only while the file it was taken from is still in front.
 */
import { t } from '../i18n';
import { UserError } from '../userError';

type Written = { data: unknown; error: unknown };
type Update = PromiseLike<Written> & { eq(column: string, value: string): Update; select(columns: string): PromiseLike<Written> };

/** Runs an update of a timing. `audio`: the file it was made on; `cleared`: it is being taken away. */
export async function writeTiming(update: unknown, audio: string | undefined, cleared: boolean): Promise<{ error: unknown }> {
  const q = update as Update;
  if (!cleared || !audio) return { error: (await q).error ?? null };
  const { data, error } = await q.eq('audio_url', audio).select('id');
  if (error) return { error };
  return { error: (data as unknown[] | null)?.length ? null : new UserError(t('Changed elsewhere. Reload to see the latest.')) };
}

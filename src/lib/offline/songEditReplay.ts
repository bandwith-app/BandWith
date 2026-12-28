/**
 * Dec 23 (partner: "Ready to Learning offline blocks the app"): changes to a
 * song of the band made with no signal. The queue keeps the song's fields as
 * they were when it was opened and as they are wanted; sent, they are written
 * over the song as it is THEN, field by field: what a bandmate changed
 * meanwhile stays, and the same field changed by both is never written over
 * without asking (it goes to the not-saved list, with Use mine / Keep theirs).
 *
 * Kept free of the queue itself (repertoireReplay imports this).
 */
import { updateSong, type Song } from '@/lib/services/songs';
import { readSongNow, saveSongDraft } from '@/lib/songDraftSave';
import { asEdited, draftChanges, DRAFT_FIELDS, draftOf, mergedShift, sameField, type DraftField, type SongDraft } from '@/lib/songDraft';
import { marksText } from '@/lib/songPage/signWords';
import { validLineTiming } from '@/lib/lineTiming';
import { clockText } from '@/lib/songClock';
import { isRefusal } from '@/lib/saveAction';
import { SONG_SAVED } from '@/lib/songEdit';

export interface QueuedSongEdit {
  songId: string;
  bandId: string;
  owner?: string;
  /** For the not-saved list's words. */
  title: string;
  /** The song's fields as they were when it was opened (lyrics as the editor reads them). */
  base: SongDraft;
  /** The fields as wanted. Files picked and not uploaded are never here (they need a connection). */
  draft: SongDraft;
  /** The song's line timing when it was opened, for times read from a .lrc file. */
  timing?: unknown;
  /** The word the chords link is saved under. */
  chordsLabel?: string;
  /** Earlier versions of this change, maybe already sent: met on the server, they are mine. */
  mine?: SongDraft[];
  /** "Use mine", for these fields: written over a bandmate's change too. */
  over?: DraftField[];
}

/** How many earlier versions are kept (each holds the lyrics). */
export const MINE_KEPT = 8;

/** The fields this change is about, any version of it. One it was kept without (an older version of the app) is no change. */
export const touchedFields = (p: Pick<QueuedSongEdit, 'base' | 'draft' | 'mine'>): DraftField[] =>
  DRAFT_FIELDS.filter((k) => p.base[k] !== undefined && [p.draft, ...(p.mine ?? [])].some((v) => v[k] !== undefined && !sameField(k, p.base, v)));

/** The change on the song as it is now. The score's number is never written as it was: it goes from theirs (mergedShift). */
const withFields = (on: SongDraft, p: Pick<QueuedSongEdit, 'base' | 'draft'>, fields: DraftField[]): SongDraft => ({
  ...on,
  ...(Object.fromEntries(fields.filter((k) => p.draft[k] !== undefined).map((k) => [k, p.draft[k]])) as Partial<SongDraft>),
  ...(fields.includes('scoreShift') ? { scoreShift: mergedShift(p.base, p.draft, on) } : {}),
});

/** A song as this phone shows it while its change waits. */
export function withSongEdit<S extends Song>(song: S, p: QueuedSongEdit): S {
  const seen = asEdited(song);
  const next = withFields(draftOf(seen), p, touchedFields(p).filter((k) => k !== 'lineTimes'));
  return { ...song, ...(draftChanges(seen, next, p.chordsLabel) as Partial<Song>) } as S;
}

export type SongEditOutcome = { ok: true } | { ok: false; error: unknown; refused?: boolean; reason?: 'changed' };

const changedBy = (): SongEditOutcome => ({
  ok: false,
  error: Object.assign(new Error('BW_SONG_CHANGED'), { code: 'BW_SONG_CHANGED' }),
  refused: true,
  reason: 'changed',
});

/** Someone else timed the lines meanwhile (times from a file, mine sent before, are mine). */
const timedByThem = (now: Song, p: QueuedSongEdit) =>
  JSON.stringify(now.line_timing ?? null) !== JSON.stringify(p.timing ?? null) &&
  !!validLineTiming(now.line_timing, now.lyrics) &&
  (now.line_timing as { from?: unknown } | null)?.from !== 'lrc';

/** Sends one queued change. Sent twice (a reply lost), the second finds its own values and writes nothing. */
export async function replaySongEdit(p: QueuedSongEdit): Promise<SongEditOutcome> {
  const fail = (error: unknown): SongEditOutcome => ({ ok: false, error, ...(isRefusal(error) ? { refused: true } : {}) });
  const fields = touchedFields(p);
  const versions = [p.draft, ...(p.mine ?? [])];
  try {
    for (let i = 0; i < 3; i++) {
      const now = await readSongNow(p.songId);
      // Removed from the band, or no longer a member: nothing to write on.
      if (!now) return { ok: false, error: { code: 'PGRST116', message: 'song not found' }, refused: true };
      const song = asEdited(now);
      const have = draftOf(song);
      const theirs = fields.some((k) =>
        // The number is nobody's own change: it follows the key and the chords.
        k !== 'scoreShift' &&
        !p.over?.includes(k) &&
        (k === 'lineTimes' ? timedByThem(now, p) : !sameField(k, have, p.base) && !versions.some((v) => v[k] !== undefined && sameField(k, have, v))));
      if (theirs) return changedBy();
      const next = withFields(have, p, fields);
      // "Use mine": over whatever they are by now.
      for (const k of ['clock', 'lines', 'parts'] as const) if (next[k] && p.over?.includes(k)) (next as unknown as Record<string, unknown>)[k] = { ...next[k], was: undefined };
      const res = await saveSongDraft(song, next, p.chordsLabel, asEdited);
      // Saved by someone between the read and the write: looked at again.
      if (res.conflict) continue;
      if (fields.includes('status') && next.status !== res.saved!.status) {
        const { error } = await updateSong(p.songId, { status: next.status });
        if (error) return fail(error);
        try {
          window.dispatchEvent(new CustomEvent(SONG_SAVED, { detail: { id: p.songId, patch: { status: next.status } } }));
        } catch {
          /* no window */
        }
      }
      return { ok: true };
    }
    return changedBy();
  } catch (error) {
    return fail(error);
  }
}

type T = (key: string, vars?: Record<string, string | number>) => string;

/** A field's value in words. */
export function draftValueText(k: DraftField, d: SongDraft, t: T): string {
  switch (k) {
    case 'status':
      return d.status === 'ready' ? t('Ready') : d.status === 'learning' ? t('Learning') : d.status === 'suggested' ? t('Suggested') : String(d.status);
    case 'genres':
      return d.genres.join(', ');
    case 'backingTrack':
      return d.backingTrack ? t('Yes') : t('No');
    case 'chart':
      return d.chart ? t('{n} sections', { n: d.chart.sections.length }) : t('None');
    case 'marks':
      return marksText(d.marks ?? null, t) || t('None');
    case 'audio':
    case 'track':
    case 'score':
      return d[k].link.trim() || (d[k].ref ? t('Yes') : t('None'));
    case 'durationSeconds':
      return d.durationSeconds ? `${Math.floor(d.durationSeconds / 60)}:${String(d.durationSeconds % 60).padStart(2, '0')}` : t('None');
    case 'clock':
      return d.clock ? clockText(d.clock, t) : t('Set in the app');
    case 'lines':
    case 'parts':
      return d[k] ? t('Set here') : t('Set in the app');
    case 'lineTimes':
      return t('Times from a .lrc file');
    default:
      return String(d[k] ?? '').trim() || t('None');
  }
}

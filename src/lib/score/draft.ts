/** The digital score in the song's editor, before it is saved: Save sends it, after the song. */
import type { SongDraft } from '@/lib/songDraft';
import { assignParts, removeScore, saveScore, type ScoreFile, type ScorePlayers, type ScoreProblem } from '@/lib/services/songScores';
import type { Anchor } from './move';
import { heldScore, loadScores } from './store';

export interface DigitalDraft {
  /** Read here, not sent yet. null: the score the song has, with other players. */
  file: ScoreFile | null;
  players: ScorePlayers;
  /** The song in the editor when the file was picked: kept with the score as its anchor (346). */
  anchor?: Anchor;
  /** Taken away. */
  gone?: true;
  /** The file of the score it was made on (null: the song had none). */
  on: string | null;
  /** What a song without them took from the score: it goes with it. */
  filled?: Partial<Pick<SongDraft, 'bpm' | 'timeSignature'>>;
}

/** member → part, as part → members. */
export const byPart = (players: Record<string, string>): ScorePlayers => {
  const out: ScorePlayers = {};
  for (const [user, part] of Object.entries(players)) (out[part] ??= []).push(user);
  return out;
};
export const byMember = (players: ScorePlayers): Record<string, string> =>
  Object.fromEntries(Object.entries(players).flatMap(([part, users]) => users.map((u) => [u, part])));

/** Live follows the song's own tempo and time signature: a song without them takes the score's, and is seen to. */
export function withDigital(d: SongDraft, next: DigitalDraft | null): SongDraft {
  const had = d.digital?.filled;
  const clean: SongDraft = {
    ...d,
    ...(had?.bpm && d.bpm === had.bpm ? { bpm: '' } : {}),
    ...(had?.timeSignature && d.timeSignature === had.timeSignature ? { timeSignature: '' } : {}),
  };
  if (!next?.file) return { ...clean, digital: next };
  const { bpm, time } = next.file.form.chart;
  const filled = {
    ...(!clean.bpm.trim() && bpm ? { bpm: String(Math.round(bpm)) } : {}),
    ...(!clean.timeSignature && time ? { timeSignature: time } : {}),
  };
  return { ...clean, ...filled, digital: { ...next, filled } };
}

/** What of it the device can keep: a file read here can't be. */
export const digitalToKeep = (d: Pick<SongDraft, 'digital'>): DigitalDraft | null => (d.digital && !d.digital.file ? d.digital : null);

/** 'changed': the song has another score than the one this was made on, and keeps it. */
export async function saveDigital(userId: string | null | undefined, song: { id: string; band_id: string }, d: DigitalDraft): Promise<ScoreProblem | 'changed' | null> {
  if (!(await loadScores(userId, song.band_id, [song.id]))) return 'offline';
  const now = heldScore(userId, song.id);
  if (d.gone && !now) return null;
  if ((now?.path ?? null) !== d.on) return 'changed';
  if (d.file) return (await saveScore(userId, song.band_id, song.id, d.file, { source: 'file', players: d.players, anchor: d.anchor })).problem;
  if (!now) return 'changed';
  return d.gone ? removeScore(userId, now) : (await assignParts(userId, now, d.players)).problem;
}

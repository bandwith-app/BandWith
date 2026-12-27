/**
 * A change to a band's song that a member writes and hasn't sent: kept on the
 * device, per account and song, until it is sent or thrown away.
 *
 * Two ways of writing one: the editor's own screen (song_page_v2), and the
 * sheet that was there before it, now for a note alone. What the sheet kept is
 * taken over by the editor, never lost.
 */
import { formDraftKey, readFormDraft } from './formDraft';
import type { Song } from './services/songs';
import { asEdited, draftOf, sameField, type SongDraft } from './songDraft';

// ── The sheet's ────────────────────────────────────────────────────────────

export type SheetTab = 'text' | 'note' | 'details';
/**
 * Only the tabs that were filled, each with the song's values it was written
 * against: if the song changed since, that tab says so and shows the draft, to
 * use or delete (put back unasked, it would undo someone else's change; it
 * never goes without a word: audit of #725, M4).
 */
export interface SheetDraft {
  v: 2;
  /** Lyrics and chords, and the lyrics they were edited from. */
  text?: { value: string; base: string };
  /** Key, tempo and length, and the song's values then. */
  details?: { key: string; bpm: string; duration?: number; base: string; message: string };
  note?: string;
  message: string;
  /** The message of the key, tempo and length tab, written with none of them changed. */
  detailsMessage?: string;
}
export const sheetDraftKey = (userId: string, songId: string) => `bw:suggest-draft:${userId}:${songId}`;
export const readSheetDraft = (k: string): SheetDraft | null => {
  try {
    const raw = localStorage.getItem(k);
    const d = raw ? (JSON.parse(raw) as SheetDraft) : null;
    return d && d.v === 2 ? d : null;
  } catch {
    return null;
  }
};
/** False: this device didn't keep it (private mode, no room). */
export const writeSheetDraft = (k: string, d: SheetDraft | null): boolean => {
  try {
    if (d && (d.text || d.details || d.note || d.message.trim() || d.detailsMessage?.trim())) localStorage.setItem(k, JSON.stringify(d));
    else localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
};

// ── The editor's ───────────────────────────────────────────────────────────

/** What of the song a member can change: what a suggestion can carry (108), and nothing else. */
export const SUGGEST_FIELDS = ['lyrics', 'chart', 'key', 'bpm', 'durationSeconds'] as const;
export type SuggestField = (typeof SUGGEST_FIELDS)[number];
export type SuggestValues = Pick<SongDraft, SuggestField>;
/** The song's draft, with what goes with a suggestion. */
export type SuggestDraft = SongDraft & { note: string; message: string };

export interface KeptSuggestion {
  /** The song's own values when it was written. */
  base: Partial<SuggestValues>;
  mine: Partial<SuggestValues>;
  note: string;
  message: string;
}

export const suggestDraftKey = (userId: string | null | undefined, songId: string) => formDraftKey('song-suggest', userId, songId);

const pick = (d: SongDraft, fields: readonly SuggestField[]): Partial<SuggestValues> => Object.fromEntries(fields.map((f) => [f, d[f]]));

/** The fields that say something else than the song. */
export const suggestedFields = (song: Song, draft: SongDraft): SuggestField[] => {
  const now = draftOf(song);
  return SUGGEST_FIELDS.filter((f) => !sameField(f, now, draft));
};

export const keptSuggestionOf = (song: Song, draft: SuggestDraft): KeptSuggestion => {
  const fields = suggestedFields(song, draft);
  return { base: pick(draftOf(song), fields), mine: pick(draft, fields), note: draft.note, message: draft.message };
};

/** The sheet's draft as the editor keeps its own. */
function fromSheet(d: SheetDraft): KeptSuggestion {
  const base: Partial<SuggestValues> = {};
  const mine: Partial<SuggestValues> = {};
  if (d.text) {
    // The sheet had the words as they are stored, the editor has them in its own format.
    const edited = (lyrics: string) => asEdited({ lyrics } as Song).lyrics ?? '';
    base.lyrics = edited(d.text.base);
    mine.lyrics = edited(d.text.value);
  }
  if (d.details) {
    const [key, bpm, seconds] = JSON.parse(d.details.base) as [string, number | null, number | null];
    Object.assign(base, { key, bpm: bpm ? String(bpm) : '', durationSeconds: seconds && seconds > 0 ? seconds : 0 });
    Object.assign(mine, { key: d.details.key, bpm: d.details.bpm, durationSeconds: d.details.duration ?? 0 });
  }
  return { base, mine, note: d.note ?? '', message: [d.message, d.details?.message ?? d.detailsMessage ?? ''].map((m) => m.trim()).filter(Boolean).join('\n') };
}

const both = (a: KeptSuggestion | null, b: KeptSuggestion | null): KeptSuggestion | null =>
  a && b
    ? {
        base: { ...b.base, ...a.base },
        mine: { ...b.mine, ...a.mine },
        note: !b.note || a.note.includes(b.note) ? a.note : [a.note, b.note].filter(Boolean).join('\n\n'),
        message: a.message || b.message,
      }
    : (a ?? b);

export const blankSuggestion = (song: Song): SuggestDraft => ({ ...draftOf(song), note: '', message: '' });

/**
 * What was written on a song, over the song as it is now: only what the member
 * had changed, the rest is the song's (never an undo of someone else's change).
 * `behind`: the band changed one of those very things meanwhile, and it is said.
 * Null: nothing is kept, or the song has it all by now.
 */
export function readKeptSuggestion(userId: string | null | undefined, song: Song): { draft: SuggestDraft; behind: boolean } | null {
  if (!userId) return null;
  try {
    const old = readSheetDraft(sheetDraftKey(userId, song.id));
    const kept = both(readFormDraft<KeptSuggestion>(suggestDraftKey(userId, song.id))?.value ?? null, old && fromSheet(old));
    if (!kept) return null;
    const now = draftOf(asEdited(song));
    const draft = { ...now, note: kept.note ?? '', message: kept.message ?? '' };
    const was = { ...now, ...kept.base } as SongDraft;
    const mine = { ...was, ...kept.mine } as SongDraft;
    let behind = false;
    for (const f of SUGGEST_FIELDS) {
      if (!(f in kept.mine) || sameField(f, was, mine) || sameField(f, mine, now)) continue;
      Object.assign(draft, { [f]: mine[f] });
      if (!sameField(f, was, now)) behind = true;
    }
    return suggestedFields(asEdited(song), draft).length || draft.note.trim() || draft.message.trim() ? { draft, behind } : null;
  } catch {
    return null;
  }
}

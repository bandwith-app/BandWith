import React from 'react';
import { Send } from '@/app/components/icons';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { dismissAppToast, showAppToast } from '@/lib/appToast';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useFormDraft, writeFormDraft } from '@/lib/formDraft';
import { intlLocale, useT } from '@/lib/i18n';
import { useSaveAction } from '@/lib/saveAction';
import { suggestSongChange } from '@/lib/services/songSuggestions';
import type { Song } from '@/lib/services/songs';
import { detailsChanges, encodeDetailsMessage } from '@/lib/songDetailsSuggestion';
import { asEdited, changedFields, draftOf, sameField, type SongDraft } from '@/lib/songDraft';
import { normalizeLyrics } from '@/lib/songFormat';
import { withoutEmptyNames } from '@/lib/songPage/shownWords';
import { lyricsTooLong, MAX_LYRICS_LENGTH, savedLyricsLength } from '@/lib/songPayload';
import { correctionKind } from '@/lib/songSuggestions';
import { phrasesSigned } from '@/lib/transpose';
import { blankSuggestion, keptSuggestionOf, readKeptSuggestion, readSheetDraft, sheetDraftKey, suggestDraftKey, suggestedFields, SUGGEST_FIELDS, writeSheetDraft, type SuggestDraft } from '@/lib/suggestDraft';
import { userMessage, UserError } from '@/lib/userError';
import { detailsLines } from '../SongDetailsChange';
import { useDraftTools, type SongEdit } from '../useSongEdit';
import type { Suggesting } from './suggesting';

/** "Draft kept": it goes when the song is opened to suggest again. */
let leftToast: string | undefined;

/**
 * A member's change to a band's song, on the editor's own screen: the same
 * draft over the song as it is, and one button that sends it to the admins
 * (108). The words and the chart go as one suggestion, key, tempo and length as
 * one, the note as one: how they are stored, and read by the apps out there,
 * doesn't change. Nothing here writes on the song.
 */
export function useSongSuggest({ song, onDone }: { song: Song; onDone: () => void }): { edit: SongEdit; suggest: Suggesting } {
  const t = useT();
  const userId = useOptionalAuth()?.user?.id;
  const key = suggestDraftKey(userId, song.id);
  const [atOpen] = React.useState(() => readKeptSuggestion(userId, song));
  const [loaded, setLoaded] = React.useState<Song>(() => asEdited(song));
  const [draft, setAll] = React.useState<SuggestDraft>(() => atOpen?.draft ?? blankSuggestion(asEdited(song)));
  const [keptBack, setKeptBack] = React.useState<{ fileLost: boolean } | null>(atOpen ? { fileLost: false } : null);
  const [behind, setBehind] = React.useState(!!atOpen?.behind);
  // The editor's steps are of the song: the note and the message go along in the same draft.
  const setDraft = setAll as unknown as React.Dispatch<React.SetStateAction<SongDraft>>;
  const tools = useDraftTools(draft, setDraft, song.band_id);
  const [beforeAnalysis, setBeforeAnalysis] = React.useState<SongEdit['beforeAnalysis']>(null);

  // What the sheet before this one had kept is in here now.
  React.useEffect(() => {
    dismissAppToast(leftToast);
    if (!userId || !atOpen || !readSheetDraft(sheetDraftKey(userId, song.id))) return;
    if (writeFormDraft(key, keptSuggestionOf(asEdited(song), atOpen.draft))) writeSheetDraft(sheetDraftKey(userId, song.id), null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  }, []);

  // An admin saves the song while this is written: what I didn't touch is the song's, what I did stays mine, and it is said.
  const over = React.useRef(loaded);
  const written = React.useRef(draft);
  written.current = draft;
  React.useEffect(() => {
    const [was, now] = [over.current, asEdited(song)];
    if (!changedFields(was, draftOf(now)).length) return;
    over.current = now;
    setLoaded(now);
    const [a, b] = [draftOf(was), draftOf(now)];
    const minesOf = (d: SongDraft) => SUGGEST_FIELDS.filter((f) => !sameField(f, a, d) && !sameField(f, b, d));
    if (minesOf(written.current).some((f) => !sameField(f, a, b))) setBehind(true);
    setAll((d) => ({ ...b, ...Object.fromEntries(minesOf(d).map((f) => [f, d[f]])), note: d.note, message: d.message }) as SuggestDraft);
  }, [song]);

  // ── What it sends ──
  const fields = suggestedFields(loaded, draft);
  const lyrics = fields.includes('lyrics') ? normalizeLyrics(withoutEmptyNames(draft.lyrics)) : null;
  const kind = lyrics === null ? null : correctionKind(normalizeLyrics(loaded.lyrics), lyrics);
  const chart = fields.includes('chart') && draft.chart ? phrasesSigned(draft.chart) : null;
  const details = detailsChanges(loaded, { key: draft.key, bpm: draft.bpm, durationSeconds: draft.durationSeconds || undefined });
  const note = draft.note.trim();
  const dirty = !!kind || !!chart || !!details || !!note;
  const typed = dirty || fields.length > 0 || !!draft.message.trim();

  const toKeep = React.useMemo(() => keptSuggestionOf(loaded, draft), [loaded, draft]);
  const { clear, store } = useFormDraft(key, toKeep, typed);
  const wasTyped = React.useRef(typed);
  React.useEffect(() => {
    if (wasTyped.current && !typed) {
      clear();
      setKeptBack(null);
      setBehind(false);
    }
    wasTyped.current = typed;
  }, [typed, clear]);

  const tooLong = fields.includes('lyrics') && lyricsTooLong(draft.lyrics);
  const tooLongText = t('The lyrics are too long to save: {count} characters, the limit is {max}. Shorten them, the full text stays here.', {
    count: savedLyricsLength(draft.lyrics).toLocaleString(intlLocale()),
    max: MAX_LYRICS_LENGTH.toLocaleString(intlLocale()),
  });

  const persist = useSaveAction(
    async (): Promise<'sent' | 'queued'> => {
      if (tooLong) throw new UserError(tooLongText);
      const to = { bandId: song.band_id, songId: song.id };
      const now = draftOf(loaded);
      let message = draft.message;
      const words = !!kind || !!chart;
      const parts: { on: boolean; send: () => ReturnType<typeof suggestSongChange>; sent: Partial<SuggestDraft> }[] = [
        {
          on: words,
          send: () => suggestSongChange({ ...to, kind: kind ?? 'chords', ...(kind ? { lyrics: lyrics! } : {}), ...(chart ? { chordChart: chart } : {}), message }),
          sent: { lyrics: now.lyrics, chart: now.chart, marks: now.marks },
        },
        {
          on: !!details,
          send: () => suggestSongChange({ ...to, kind: 'note', note: detailsLines(t, loaded, details!), message: encodeDetailsMessage(details!, message) }),
          sent: { key: now.key, bpm: now.bpm, durationSeconds: now.durationSeconds },
        },
        { on: !!note, send: () => suggestSongChange({ ...to, kind: 'note', note, message }), sent: { note: '' } },
      ];
      let queued = false;
      let some = false;
      for (const part of parts) {
        if (!part.on) continue;
        const r = await part.send();
        if (r.error) {
          const why = userMessage(r.error, t('Could not send the suggestion.'));
          throw new UserError(some ? `${t('One part was sent, this is what’s left.')} ${why}` : why);
        }
        queued ||= !!r.queued;
        some = true;
        // The word to the admins went with the first; what is sent leaves the draft, so Try again sends only the rest.
        message = '';
        setAll((d) => ({ ...d, ...part.sent, message: '' }));
      }
      return queued ? 'queued' : 'sent';
    },
    {
      fallback: t('Could not send the suggestion.'),
      saved: false,
      onSaved: (how) => {
        clear();
        setAll(blankSuggestion(loaded));
        setKeptBack(null);
        setBehind(false);
        if (how === 'queued') showAppToast(t('Saved on this device. It goes to the admin when you’re back online.'), 'info');
        else showAppToast(t('Sent. The band’s song changes when an admin accepts it.'), 'success');
        onDone();
      },
    },
  );
  // The error stays until it is sent again or something else is written.
  const errorDraft = React.useRef<SongDraft | null>(null);
  React.useEffect(() => {
    errorDraft.current = persist.state.status === 'error' ? (errorDraft.current ?? draft) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the state changes
  }, [persist.state.status]);
  React.useEffect(() => {
    if (persist.state.status === 'error' && errorDraft.current && errorDraft.current !== draft) persist.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on a change of the draft
  }, [draft]);

  const discard = () => {
    clear();
    setAll(blankSuggestion(loaded));
    tools.setMoved(0);
    setKeptBack(null);
    setBehind(false);
  };
  // Only where the device can't keep it, or another page takes over.
  const guard = useLeaveGuard({ dirty: typed, busy: persist.saving, kind: 'draft', onSave: () => store(), saveError: persist.error, onDiscard: discard });
  const leave = (close: () => void) => {
    if (persist.saving) return;
    if (!typed || !key || !store()) return guard.leave(close);
    leftToast = showAppToast(t('Draft kept. Not sent yet.'), 'info');
    close();
  };

  const edit: SongEdit = {
    ...tools,
    userId,
    loaded,
    storedLyrics: song.lyrics ?? null,
    setLoaded: () => {},
    draft,
    setDraft,
    changed: fields,
    dirty,
    keptBack,
    discard,
    persist: persist as unknown as SongEdit['persist'],
    guard,
    leave,
    conflictSheet: <></>,
    tooLong,
    tooLongText,
    beforeAnalysis,
    setBeforeAnalysis,
    // No times: a suggestion has the words and the chords, not when they are sung.
    timesFor: { bpm: draft.bpm, lyrics: draft.lyrics, durationSeconds: null, timed: true, cut: true },
  };
  const suggest: Suggesting = {
    details: {
      note: draft.note,
      setNote: (v) => setAll((d) => ({ ...d, note: v })),
      message: draft.message,
      setMessage: (v) => setAll((d) => ({ ...d, message: v })),
    },
    under: t('A suggestion for the band'),
    act: { label: t('Send to the band'), short: t('Send', { context: 'verb' }), icon: <Send className="w-4 h-4" /> },
    added: t('Added. Not sent yet'),
    hasChart: !!draftOf(loaded).chart,
    behind,
  };
  return { edit, suggest };
}

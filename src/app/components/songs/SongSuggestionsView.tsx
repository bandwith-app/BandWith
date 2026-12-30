import { LinkedText } from '@/app/components/ui/LinkedText';
import React from 'react';
import { AccText } from '@/app/components/ui/Accidentals';
import { drawnKey } from '@/lib/accidentalShapes';
import { raiseAboveOpenPanes } from '@/lib/raiseLayer';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { FormError, PillButton, Selector } from '@/app/components/bw';
import { BwSheet, Card, ScreenHeader } from '@/app/components/bw/Screen';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { AlertTriangle, BookOpen, Check, ChevronRight, Edit3, FileText, Flag, Loader2, Mic, Music2, Play, RotateCcw, X } from '@/app/components/icons';
import { SongInfoSheet } from '@/app/components/songs/SongSectionSheets';
import { SongDetailsChange } from '@/app/components/songs/SongDetailsChange';
import { parseDetailsMessage } from '@/lib/songDetailsSuggestion';
import { detailsMoved, detailsPatch, detailsWay, readDetailsNow, type DetailsWay } from '@/lib/services/songDetailsAccept';
import { saveSongEdit } from '@/lib/songEdit';
import { useBand } from '@/lib/BandContext';
import { useAuth } from '@/lib/AuthContext';
import { useKeptReason } from '@/lib/keptReason';
import { useLeavesWithList } from '@/app/nav/useLeavesWithList';
import { useSystemBack } from '@/lib/backStack';
import { useBeneath, usePageInFront } from '@/app/nav/useBeneath';
import { supabase } from '@/lib/supabase';
import { dateName, useT } from '@/lib/i18n';
import { personName } from '@/lib/personName';
import { openReport } from '@/lib/moderation';
import { showAppToast } from '@/lib/appToast';
import { authorName } from '@/lib/formerMember';
import { notifySongUpdated } from '@/lib/services/setlistNotify';
import { newsBefore } from '@/lib/tellBand';
import type { SongField } from '@/lib/setlistChanges';
import { userMessage } from '@/lib/userError';
import { retapLabel } from '@/lib/lineTimingCarry';
import { lineTimesNotSaved, sendKeptLineTimes } from '@/lib/services/suggestedLineTimes';
import { useAskBeforeUnload, useUnsavedGuard } from '@/lib/unsavedGuard';
import { openLyrics } from '@/lib/lyrics';
import { playTrack, usePlayer } from '@/lib/audioPlayer';
import { openSongResource } from '@/lib/services/songFiles';
import type { Song } from '@/lib/services/songs';
import {
  diffLines,
  notesWithNote,
  chartChangedSince,
  songChangedSince,
  wordsWithBandSingers,
  type SongSuggestion,
  type SuggestionStatus,
} from '@/lib/songSuggestions';
import {
  openSongSuggestions,
  type SuggestionsScreen,
  closeSongSuggestions,
  countSongSuggestions,
  getSongSuggestion,
  listSongSuggestions,
  reviewSongSuggestion,
  type SongTexts,
  SUGGESTIONS_CHANGED,
  useSongSuggestionsScreen,
  withdrawSongSuggestion,
} from '@/lib/services/songSuggestions';
import { hasVoiceMarkers, keepVoiceParts, stripVoiceMarkers } from '@/lib/voiceParts';
import { asEdited, draftOf, sameField, type SongDraft } from '@/lib/songDraft';
import { openMarks } from '@/lib/songPage/bandMarks';
import { withoutEmptyNames } from '@/lib/songPage/shownWords';
import { phrasesSigned } from '@/lib/transpose';
import type { SongChart } from '@/lib/ireal';
import { ChordChartView } from '@/app/components/ui/ChordChart';
import { LyricsText } from '@/app/components/ui/LyricsViewer';
import { useAnsweredHere } from '@/app/hooks/useAnsweredHere';
import { useToastClear } from '@/app/hooks/useToastClear';
import { useMusicPage } from '@/lib/musicPlace';
import { Facts } from '@/app/components/strong/Facts';
import { SONG_TITLE, SongFactsRow, songRow } from '@/app/components/strong/SongRows';
import { DiffView } from './DiffView';
import { listWords } from '@/lib/listWords';
import { AskToPractiseSheet, type Asked } from './AskToPractise';
import { SongDiff } from './SongDiff';
import { canDraw, ChartPair } from './ChartPair';
import { SongReviewPage } from './editor/SongReviewPage';
import { VersionReview } from './VersionReview';
import { MiniPlayerEndSpacer } from '@/app/components/ui/MiniPlayerEndSpacer';
import { EmptyState } from '@/app/components/ui/EmptyState';

const SUGGESTED_COLUMNS = 'id, band_id, title, artist, key, bpm, duration_seconds, status, lyrics, notes, audio_url, chart_url, youtube_url, genre, chord_chart, band_marks, time_signature, created_at, updated_at, priority';

type SongRow = Pick<Song, 'id' | 'band_id' | 'title' | 'artist' | 'key' | 'bpm' | 'duration_seconds' | 'status' | 'lyrics' | 'notes' | 'audio_url' | 'chart_url' | 'youtube_url' | 'genre' | 'chord_chart' | 'band_marks' | 'time_signature' | 'created_at' | 'updated_at' | 'priority' | 'backing_track' | 'track_plan'>;

/**
 * Suggestions from members (108). Admins: the band's suggestions, to accept,
 * accept with changes or reject (with a reason the member receives). Members:
 * their own, with the outcome, and they can take a pending one back.
 * A `bw-pane-detail`: full screen on a phone and the closed Duo, the trailing
 * page beside the repertoire on the open Duo and iPad. Mounted once
 * (AuthenticatedApp), opened with openSongSuggestions().
 */
export const SongSuggestionsView: React.FC<{ /** The gig or chat on screen (its key): one opened after this page is in front of it. */ frontKey?: number | null; /** What this page shows while it is what the user sees, else false. */ pageInFrontRef?: React.MutableRefObject<false | SuggestionsScreen> }> = ({ frontKey, pageInFrontRef }) => {
  const t = useT();
  const screen = useSongSuggestionsScreen();
  const ctx = useBand();
  const { user } = useAuth();
  // The Repertoire can show another of my bands than the open one: its suggestions, with my role there.
  const other = screen?.bandId && screen.bandId !== ctx.selectedBand?.id ? ctx.bands.find((b) => b.id === screen.bandId) : undefined;
  const selectedBand = other ?? ctx.selectedBand;
  const isAdmin = other ? other.user_role === 'admin' : ctx.isAdmin;
  const bandId = selectedBand?.id;
  const open = !!screen && !!bandId;
  const shownNow = !useBeneath(open ? screen : null, frontKey) && open;
  usePageInFront(pageInFrontRef, shownNow && !!screen && screen);

  // The line times of words accepted with the signal gone right after: they go when it is back.
  const me = user?.id;
  React.useEffect(() => {
    if (!me) return;
    const send = () => void sendKeptLineTimes(me).then((done) => done.forEach((k) => showAppToast(t('{song}: the line times are saved.', { song: k.title }), 'success')));
    const seen = () => document.visibilityState === 'visible' && send();
    send();
    window.addEventListener('online', send);
    document.addEventListener('visibilitychange', seen);
    return () => {
      window.removeEventListener('online', send);
      document.removeEventListener('visibilitychange', seen);
    };
  }, [me, t]);

  const [tab, setTab] = React.useState<Tab>('pending');
  const [songs, setSongs] = React.useState<Record<string, SongRow>>({});
  // Dec 20 feedback 60: the songs whose read failed, and those read (found or
  // not). A song not loaded is "couldn't load", never "no longer in the repertoire".
  const [songReads, setSongReads] = React.useState<{ failed: Record<string, true>; read: Record<string, true> }>({ failed: {}, read: {} });
  const [loadError, setLoadError] = React.useState<string | null>(null);
  /** No list read has worked yet (cases 61, 304): said as such, never as "Nothing to review". */
  const [listFailed, setListFailed] = React.useState(false);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  // Its recording belongs to the suggestion it was heard from.
  useMusicPage(shownNow && selectedId ? `suggestion:${selectedId}` : null, { again: () => openSongSuggestions({ suggestionId: selectedId ?? undefined, bandId }) });

  // Each tab asks the server for its own status, a page at a time (keyset:
  // older than the last one shown, so no row cap hides the oldest): an old
  // correction still waiting never hides behind newer reviewed ones, and a
  // notification's suggestion is fetched by id (audit 09 #10).
  const [pages, setPages] = React.useState<Record<Tab, SongSuggestion[]>>({ pending: [], reviewed: [] });
  const [more, setMore] = React.useState<Record<Tab, boolean>>({ pending: false, reviewed: false });
  const [extra, setExtra] = React.useState<SongSuggestion | null>(null);
  // Each tab's total on the server (null: not known, the loaded rows count).
  const [totals, setTotals] = React.useState<Record<Tab, number | null>>({ pending: null, reviewed: null });
  // The notification target the shown items were loaded for (until then, a
  // target missing from the old items is not "gone": it is being fetched).
  const [loadedFor, setLoadedFor] = React.useState<{ focus: string | undefined } | null>(null);
  const pagesRef = React.useRef(pages);
  pagesRef.current = pages;
  const focusId = screen?.suggestionId;
  const mine = React.useMemo(() => (isAdmin || !user?.id ? {} : { createdBy: user.id }), [isAdmin, user?.id]);
  // Whose list is shown: a response for another band (or person) is dropped,
  // and another band's pages never set how far a refresh pages down.
  const scope = `${bandId ?? ''}|${mine.createdBy ?? ''}`;
  const scopeRef = React.useRef(scope);
  scopeRef.current = scope;
  const pagesScope = React.useRef<string | null>(null);
  // The request generation: each refresh starts a new one. A response of an
  // older one is dropped (a refresh, or a "Load older" page read before it:
  // it could bring back a suggestion withdrawn or reviewed since).
  const loadSeq = React.useRef(0);
  // The rows each "Load older" page added, by the generation it ran in: a
  // refresh merges only the ones added during its own run (read after it
  // started), never older ones it no longer finds.
  const moreRows = React.useRef(new Map<string, { gen: number; tab: Tab }>());
  // The notification target that failed to load (kept selected, with Try again).
  const [focusError, setFocusError] = React.useState<string | null>(null);

  const loadSongs = React.useCallback(async (list: SongSuggestion[]) => {
    const ids = [...new Set(list.map((s) => s.song_id).filter((id): id is string => !!id))];
    if (!ids.length) return;
    // A request per 100 ids: every page of a long list in one `in.(...)`
    // would pass the URL length the server accepts.
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += SONG_CHUNK) chunks.push(ids.slice(i, i + SONG_CHUNK));
    const results = await Promise.all(
      chunks.map(async (chunk) => {
        const read = (more: string) => supabase.from('songs').select(`${SUGGESTED_COLUMNS}${more}`).in('id', chunk);
        // What says its key when played; a database without the plan yet (360) is read without it.
        const res = await read(', backing_track, track_plan');
        return res.error && /track_plan/.test(String(res.error.message)) ? read('') : res;
      }),
    );
    const rows = results.flatMap((r) => (r.error ? [] : ((r.data || []) as unknown as SongRow[])));
    setSongs((prev) => ({ ...prev, ...Object.fromEntries(rows.map((r) => [r.id, r])) }));
    setSongReads((prev) => {
      const failed = { ...prev.failed };
      const read = { ...prev.read };
      results.forEach((r, i) => {
        for (const id of chunks[i]) {
          if (r.error) failed[id] = true;
          else {
            delete failed[id];
            read[id] = true;
          }
        }
      });
      return { failed, read };
    });
  }, []);

  /** One tab from the newest, page by page, down to `through` (what was shown before a refresh). */
  const fetchTab = React.useCallback(
    async (tab: Tab, through?: SongSuggestion) => {
      if (!bandId) return { data: null, more: false, error: null as Error | null };
      const out: SongSuggestion[] = [];
      let before: SongSuggestion | undefined;
      for (let n = 0; n < 200; n++) {
        const { data, error } = await listSongSuggestions(bandId, { ...mine, status: STATUS[tab], limit: PAGE + 1, before });
        if (error || !data) return { data: null, more: false, error };
        const page = data.slice(0, PAGE);
        out.push(...page);
        const hasMore = data.length > PAGE;
        const last = page[page.length - 1];
        if (!hasMore || !last || !through || !olderThan(through, last)) return { data: out, more: hasMore, error: null };
        before = last;
      }
      return { data: out, more: true, error: null };
    },
    [bandId, mine],
  );

  const load = React.useCallback(async () => {
    if (!bandId || !user?.id) return;
    const seq = ++loadSeq.current;
    const forScope = scope;
    const shown = pagesScope.current === forScope ? pagesRef.current : { pending: [], reviewed: [] };
    const [p, r, nPending, nReviewed] = await Promise.all([
      fetchTab('pending', shown.pending[shown.pending.length - 1]),
      fetchTab('reviewed', shown.reviewed[shown.reviewed.length - 1]),
      countSongSuggestions(bandId, { ...mine, status: STATUS.pending }),
      countSongSuggestions(bandId, { ...mine, status: STATUS.reviewed }),
    ]);
    // A newer load, or another band meanwhile: this one is stale.
    if (seq !== loadSeq.current || scopeRef.current !== forScope) return;
    if (p.error || r.error || !p.data || !r.data) {
      setLoadError(userMessage(p.error || r.error, t('Couldn’t load the suggestions.')));
      // Nothing shown yet: the list says it couldn't load (not "Nothing to review").
      if (pagesScope.current !== forScope) setListFailed(true);
      // Not loaded for the notification target: it stays selected until a
      // load succeeds (the next refresh, or reopening), then opens.
      setLoadedFor((prev) => prev ?? { focus: undefined });
      return;
    }
    let one: SongSuggestion | null = null;
    let oneFailed = false;
    if (focusId && !p.data.some((s) => s.id === focusId) && !r.data.some((s) => s.id === focusId)) {
      const { data, error } = await getSongSuggestion(focusId);
      if (seq !== loadSeq.current || scopeRef.current !== forScope) return;
      if (error) oneFailed = true;
      else if (data && data.band_id === bandId && data.status !== 'withdrawn' && (!mine.createdBy || data.created_by === mine.createdBy)) one = data;
    }
    setLoadError(null);
    setListFailed(false);
    setFocusError(oneFailed && focusId ? focusId : null);
    const samePages = pagesScope.current === forScope;
    pagesScope.current = forScope;
    // Per tab (Codex review of 28cb3199, M2): a tab "Load older" added rows
    // to while this ran keeps them (those past its range) and its "more";
    // the other tab takes this load's rows and "more".
    const added: Record<Tab, Set<string>> = { pending: new Set(), reviewed: new Set() };
    for (const [id, v] of moreRows.current) if (v.gen === seq) added[v.tab].add(id);
    // Read by the next refresh again (they are shown): no longer needed.
    moreRows.current.clear();
    const keeps = (tab: Tab) => samePages && added[tab].size > 0;
    const merge = (tab: Tab, prev: SongSuggestion[], fresh: SongSuggestion[]) => {
      if (!keeps(tab)) return fresh;
      const last = fresh[fresh.length - 1];
      const ids = new Set(fresh.map((s) => s.id));
      return [...fresh, ...prev.filter((s) => !ids.has(s.id) && added[tab].has(s.id) && (!last || olderThan(s, last)))];
    };
    setPages((prev) => ({ pending: merge('pending', prev.pending, p.data), reviewed: merge('reviewed', prev.reviewed, r.data) }));
    setMore((prev) => ({ pending: keeps('pending') ? prev.pending : p.more, reviewed: keeps('reviewed') ? prev.reviewed : r.more }));
    // A failed fetch keeps what was shown for the target.
    setExtra((prev) => one ?? (oneFailed && prev?.id === focusId ? prev : null));
    setTotals({ pending: nPending, reviewed: nReviewed });
    // A target that failed to load is not "loaded": it stays selected.
    setLoadedFor({ focus: oneFailed ? undefined : focusId });
    await loadSongs([...p.data, ...r.data, ...(one ? [one] : [])]);
  }, [bandId, user?.id, t, focusId, fetchTab, loadSongs, scope, mine]);

  const [loadingMore, setLoadingMore] = React.useState(false);
  // Another band (or person): the pages shown are of the old one until it loads.
  React.useEffect(() => {
    setLoadingMore(false);
    setPages({ pending: [], reviewed: [] });
    setMore({ pending: false, reviewed: false });
    setTotals({ pending: null, reviewed: null });
    setExtra(null);
    setAsking(null);
    setLoadedFor(null);
    setListFailed(false);
    setFocusError(null);
    pagesScope.current = null;
    moreRows.current.clear();
  }, [scope]);
  const showMore = async () => {
    const last = pages[tab][pages[tab].length - 1];
    if (!bandId || !last || loadingMore || pagesScope.current !== scope) return;
    const forScope = scope;
    const forTab = tab;
    const gen = loadSeq.current;
    setLoadingMore(true);
    const { data, error } = await listSongSuggestions(bandId, { ...mine, status: STATUS[forTab], limit: PAGE + 1, before: last });
    // The user moved to another band meanwhile: drop it.
    if (scopeRef.current !== forScope || pagesScope.current !== forScope) return;
    setLoadingMore(false);
    // A refresh started after this was asked: its rows may be out of date
    // (one withdrawn meanwhile would come back). Dropped; "Load older"
    // stays to ask again.
    if (loadSeq.current !== gen) return;
    if (error || !data) {
      setLoadError(userMessage(error, t('Couldn’t load the suggestions.')));
      return;
    }
    setLoadError(null);
    const page = data.slice(0, PAGE);
    for (const s of page) moreRows.current.set(s.id, { gen, tab: forTab });
    setPages((prev) => ({ ...prev, [forTab]: [...prev[forTab], ...page.filter((s) => !prev[forTab].some((x) => x.id === s.id))] }));
    setMore((prev) => ({ ...prev, [forTab]: data.length > PAGE }));
    void loadSongs(page);
  };

  // Said yes with no signal (371): not waiting any more, on this device already. The ask gone, they stay out until the list is read again.
  const kept = useAnsweredHere(me, bandId);
  const [answered, setAnswered] = React.useState(kept);
  const loadNow = React.useRef(load);
  loadNow.current = load;
  React.useEffect(() => {
    let alive = true;
    const left = open && [...answered].some((id) => !kept.has(id));
    if (left) void loadNow.current().finally(() => alive && setAnswered(kept));
    else setAnswered(kept);
    return () => {
      alive = false;
    };
  }, [kept, open]); // eslint-disable-line react-hooks/exhaustive-deps

  const all = React.useMemo(() => {
    if (!loadedFor) return null;
    // One row per suggestion: a page loaded later can hold one already shown
    // in the other tab (reviewed meanwhile). Its latest status wins: a
    // review only ever moves it out of pending.
    const byId = new Map<string, SongSuggestion>();
    for (const s of [...pages.pending, ...pages.reviewed, ...(extra ? [extra] : [])]) {
      const seen = byId.get(s.id);
      if (!seen || (seen.status === 'pending' && s.status !== 'pending')) byId.set(s.id, s);
    }
    return [...byId.values()];
  }, [pages, extra, loadedFor]);
  const items = React.useMemo(() => all && all.filter((s) => s.status !== 'pending' || !(answered.has(s.id) || kept.has(s.id))), [all, answered, kept]);
  const answeredCount = all && items ? all.length - items.length : 0;

  React.useEffect(() => {
    if (!open) return;
    setSelectedId(screen?.suggestionId ?? null);
    setAsking(null);
    setTab('pending');
  }, [open, screen]); // eslint-disable-line react-hooks/exhaustive-deps
  // Opening (also again, from a notification), another band: (re)load.
  React.useEffect(() => {
    if (open) void load();
  }, [open, screen, load]); // eslint-disable-line react-hooks/exhaustive-deps

  // A suggestion arrives or is reviewed elsewhere: refresh.
  React.useEffect(() => {
    if (!open || !bandId) return;
    const reload = () => void load();
    window.addEventListener(SUGGESTIONS_CHANGED, reload);
    const ch = supabase
      .channel(`song-suggestions:${bandId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'song_suggestions', filter: `band_id=eq.${bandId}` }, reload)
      .subscribe();
    return () => {
      window.removeEventListener(SUGGESTIONS_CHANGED, reload);
      void supabase.removeChannel(ch);
    };
  }, [open, bandId, load]);

  const selected = items?.find((s) => s.id === selectedId) ?? null;
  /** To practice (371): the sheet stays on its song while its ideas are replaced, taken back or answered by another admin. */
  const [asking, setAsking] = React.useState<{ id: string; song: Asked } | null>(null);
  if (isAdmin && selected?.kind === 'practice' && selected.status === 'pending' && selected.song_id && asking?.id !== selected.id)
    setAsking({ id: selected.id, song: { id: selected.song_id, band_id: selected.band_id, title: selected.song_title } });
  const ask = isAdmin && asking && asking.id === selectedId ? asking.song : null;
  // Opened from a notification on a suggestion that is no longer listed (once
  // the items were loaded for it: before that it is still being fetched).
  React.useEffect(() => {
    if (!items || !selectedId || loadedFor?.focus !== focusId || focusError === selectedId) return;
    if (!ask && !items.some((s) => s.id === selectedId)) setSelectedId(null);
  }, [items, selectedId, loadedFor, focusId, focusError, ask]);

  // The open suggestion's own Back first: edits made in "Accept with changes" are asked about (case 61).
  const detailLeave = React.useRef<(() => boolean) | null>(null);
  const back = () => {
    const leave = screen?.leave;
    // Opened from a notification: back to where it was tapped, not through a list nobody opened.
    setAsking(null);
    if ((selected || ask) && !(leave && selectedId === focusId)) return setSelectedId(null);
    closeSongSuggestions();
    leave?.();
  };
  const systemBack = () => {
    if (selected && detailLeave.current?.()) return;
    back();
  };
  useLeavesWithList(shownNow, closeSongSuggestions, { typed: true });
  useSystemBack(shownNow, () => {
    systemBack();
    return true;
  });

  const pending = (items || []).filter((s) => s.status === 'pending');
  const reviewed = (items || []).filter((s) => s.status !== 'pending');
  // To practice (371): the same song from two members is one row, with both names.
  const together = (s: SongSuggestion) => (isAdmin && s.kind === 'practice' && s.status === 'pending' ? pending.filter((x) => x.kind === 'practice' && x.song_id === s.song_id) : [s]);
  const rows = pending.filter((s) => together(s)[0] === s);
  const shown = tab === 'pending' ? rows : reviewed;
  /** Answered on the same sheet that asks the band, over the list. */
  const ideas = ask && pending.filter((x) => x.kind === 'practice' && x.song_id === ask.id);
  // The list as read from the server (not while loading, nor after a failed first read).
  const ready = !!items && !listFailed;
  const songStatus = (s: SongSuggestion): SongStatus =>
    !s.song_id ? 'gone' : songs[s.song_id] ? 'ok' : songReads.failed[s.song_id] ? 'failed' : songReads.read[s.song_id] ? 'gone' : 'loading';

  return createPortal(
    <AnimatePresence>
      {shownNow && (
        <motion.div
          key="song-suggestions"
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
          // Laptop pose: a form that scrolls as one (`.bw-fold-form`): its
          // header (the first child) holds the Display and the review
          // scrolls on the Deck, so nothing rests across the fold.
          className="bw-pane-detail bw-fold-form bw-suggestion fixed inset-0 z-[74] bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden"
          style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
          role="dialog"
          aria-label={t('Suggestions')}
        >
          {selected?.kind === 'version' && isAdmin && selected.status === 'pending' && selected.song_id && songs[selected.song_id] ? (
            <VersionReview
              key={selected.id}
              userId={me}
              s={selected}
              song={songs[selected.song_id]}
              onBack={back}
              onDone={() => {
                back();
                void load();
              }}
            />
          ) : selected && !ideas ? (
            <SuggestionDetail
              key={selected.id}
              userId={me}
              s={selected}
              song={selected.song_id ? songs[selected.song_id] : undefined}
              songStatus={songStatus(selected)}
              onRetrySong={() => loadSongs([selected])}
              isAdmin={isAdmin}
              isMine={selected.created_by === user?.id}
              onBack={back}
              onDone={() => {
                back();
                void load();
              }}
              leaveRef={detailLeave}
            />
          ) : (
            <>
              <ScreenHeader
                pane
                onBack={back}
                overline={selectedBand?.name}
                title={isAdmin ? t('Suggestions') : t('My suggestions')}
              >
                <div className="flex flex-wrap gap-2 pb-1" role="group" aria-label={isAdmin ? t('Suggestions') : t('My suggestions')}>
                  <Selector size="md" selected={tab === 'pending'} onClick={() => setTab('pending')} count={ready ? totals.pending != null ? Math.max(0, totals.pending - answeredCount) : pending.length : undefined}>
                    {t('Waiting')}
                  </Selector>
                  <Selector size="md" selected={tab === 'reviewed'} onClick={() => setTab('reviewed')} count={ready ? totals.reviewed ?? reviewed.length : undefined}>
                    {t('Reviewed')}
                  </Selector>
                </div>
              </ScreenHeader>
              <div className="flex flex-col gap-3 px-4 pt-3 w-full" style={{ paddingBottom: 'calc(var(--safe-bottom) + 32px)' }}>
                {!items && !loadError && (
                  <div role="status" aria-label={t('Loading suggestions')} className="flex justify-center py-10">
                    <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-hidden />
                  </div>
                )}
                {/* Also over an older list: the read can be tried again from here. */}
                {loadError && <LoadFailed message={loadError} onRetry={() => void load()} />}
                {focusError && focusError === selectedId && (
                  <div className="flex flex-col items-start gap-2">
                    <FormError>{t('Could not load this suggestion.')}</FormError>
                    <PillButton size="md" variant="outline" onClick={() => void load()}>
                      {t('Try again')}
                    </PillButton>
                  </div>
                )}
                {ready && shown.length === 0 && (tab !== 'pending' ? (
                    <EmptyState title={t('No reviewed suggestions yet')} />
                  ) : isAdmin ? (
                    <EmptyState title={t('Nothing to review')}>{t('Members’ suggestions for songs appear here.')}</EmptyState>
                  ) : (
                    <EmptyState title={t('Nothing waiting')}>{t('In the repertoire, open a song’s menu and choose Suggest a change.')}</EmptyState>
                  ))}
                {shown.length > 0 && (
                  <ul className="flex flex-col divide-y divide-border" aria-label={isAdmin ? t('Suggestions') : t('My suggestions')}>
                    {shown.map((s) => (
                      <li key={s.id}>
                        <button type="button" onClick={() => setSelectedId(s.id)} className={songRow(false)}>
                          <span className="flex-1 min-w-0 flex flex-col gap-1.5">
                            <span className={SONG_TITLE}>{s.song_title || t('Song')}</span>
                            <SongFactsRow artist={songs[s.song_id ?? '']?.artist} songKey={songs[s.song_id ?? '']?.key} state={kindLabel(s, t)} />
                            <Facts className="bw-label-xs text-muted-foreground">
                              {s.status !== 'pending' && <span className="text-foreground">{statusLabel(s.status, t)}</span>}
                              {isAdmin && <span className="[overflow-wrap:anywhere]">{listWords([...new Set(together(s).map((x) => authorName(x.created_by, x.author, t('Member'), t('Former member'))))])}</span>}
                              <span className="whitespace-nowrap">{shortDate(s.created_at)}</span>
                            </Facts>
                          </span>
                          <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {items && more[tab] && (
                  <PillButton size="md" variant="outline" loading={loadingMore} onClick={() => void showMore()}>
                    {t('Load older suggestions')}
                  </PillButton>
                )}
              </div>
            </>
          )}
          {/* The last suggestion rests above the mini player (12-20 case 26). */}
          {/* (One to answer: its bar does.) */}
          {!(selected && !ideas && isAdmin && selected.status === 'pending') && <MiniPlayerEndSpacer />}
          {ideas && (
            <AskToPractiseSheet
              key={ask!.id}
              open
              song={ask!}
              ideas={ideas}
              onClose={() => {
                back();
                void load();
              }}
            />
          )}
          <span ref={raiseAboveOpenPanes} hidden aria-hidden />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};

/** Suggestions per page, in each tab. */
const PAGE = 100;
/** Song ids per request (URL length). */
const SONG_CHUNK = 100;
type Tab = 'pending' | 'reviewed';
const STATUS: Record<Tab, SuggestionStatus | SuggestionStatus[]> = {
  pending: 'pending',
  reviewed: ['accepted', 'accepted_edited', 'rejected'],
};
/** `a` comes after `b` in the list (older, or as old with a smaller id). */
const olderThan = (a: Pick<SongSuggestion, 'created_at' | 'id'>, b: Pick<SongSuggestion, 'created_at' | 'id'>) =>
  a.created_at < b.created_at || (a.created_at === b.created_at && a.id < b.id);

const kindLabel = ({ kind: k, message }: Pick<SongSuggestion, 'kind' | 'message'>, t: (s: string) => string) =>
  k === 'practice' ? t('To practice') : k === 'note' && parseDetailsMessage(message) ? t('Key, tempo or length') : k === 'new_song' ? t('New song') : k === 'lyrics' ? t('Lyrics correction') : k === 'chords' ? t('Chords correction') : k === 'version' ? t('Their own version') : t('Note for the band');

const shortDate = (iso?: string | null) => {
  if (!iso) return '';
  try {
    return dateName(new Date(iso), { day: 'numeric', month: 'short' });
  } catch {
    return '';
  }
};

const statusLabel = (status: SuggestionStatus, t: (s: string) => string) =>
  status === 'accepted' ? t('Accepted') : status === 'accepted_edited' ? t('Accepted with changes') : status === 'rejected' ? t('Not accepted') : status === 'withdrawn' ? t('Withdrawn') : t('Waiting');

// ───────────────────────────── Detail ─────────────────────────────

type View = 'changes' | 'before' | 'after';
/** The suggestion's song: shown, still loading, its read failed, or really gone (60). */
type SongStatus = 'ok' | 'loading' | 'failed' | 'gone';

/** Its words and its chart as the song's page draws them, never the text they are kept in. */
const SongAsRead: React.FC<{ lyrics: string; chart?: SongChart | null }> = ({ lyrics, chart }) => {
  const t = useT();
  return (
    <Card className="gap-6">
      {lyrics.trim() && <LyricsText lyrics={lyrics} size={18} showLegend={false} assign={false} className="w-full flex flex-col gap-5" />}
      {chart && (canDraw(chart) ? <ChordChartView chart={chart} size={18} className="w-full flex flex-col gap-4" /> : <p className="bw-body-md">{t('This chart can’t be shown here.')}</p>)}
      {!lyrics.trim() && !chart && <p className="bw-body-md text-muted-foreground">{t('Empty')}</p>}
    </Card>
  );
};
/** What changes, marked: in the words, and in the bars of the chart. */
const SongAsChanged: React.FC<{ from: string; to: string; charts: { band?: SongChart | null; theirs: SongChart; name: string } | null }> = ({ from, to, charts }) => {
  const t = useT();
  const [undrawn, setUndrawn] = React.useState(false);
  return (
    <>
      {(from !== to || !charts) && (
        <Card className="gap-3 !px-2">
          <SongDiff from={from} to={to} />
        </Card>
      )}
      {charts && (
        <Card className="gap-3">
          <span className="bw-label-sm text-muted-foreground">{t('Chart')}</span>
          <ChartPair band={charts.band} theirs={charts.theirs} name={charts.name} drawn={!undrawn && canDraw(charts.band) && canDraw(charts.theirs)} onFail={() => setUndrawn(true)} />
        </Card>
      )}
    </>
  );
};

/** My text over the song as it is now: its parts (another admin's too), and mine on the lines it has none for. */
const partsOfBoth = (now: string | null | undefined, mine: string) => {
  const my = mine.split('\n');
  return keepVoiceParts(now, stripVoiceMarkers(mine))
    .split('\n')
    .map((line, i) => (hasVoiceMarkers(line) || !hasVoiceMarkers(my[i]) ? line : my[i]))
    .join('\n');
};

export const SuggestionDetail: React.FC<{
  s: SongSuggestion;
  song?: SongRow;
  /** Default: shown when `song` is given, else gone. */
  songStatus?: SongStatus;
  onRetrySong?: () => Promise<unknown>;
  isAdmin: boolean;
  isMine: boolean;
  onBack: () => void;
  onDone: () => void;
  /** The screen's system Back asks here first: true when it was held (edits to keep or discard). */
  leaveRef?: React.MutableRefObject<(() => boolean) | null>;
  /** Who answers: a reason being written is kept under them. */
  userId?: string;
}> = ({ s, song: loadedSong, songStatus, onRetrySong, isAdmin, isMine, onBack, onDone, leaveRef, userId }) => {
  const t = useT();
  /** The song's texts as another admin saved them while this was open (304), over the row that was loaded. */
  const [latest, setLatest] = React.useState<{ over: SongRow; texts: SongTexts & Partial<Pick<SongRow, 'key' | 'bpm' | 'duration_seconds'>> } | null>(null);
  const song = React.useMemo(() => (loadedSong && latest?.over === loadedSong ? { ...loadedSong, ...latest.texts } as SongRow : loadedSong), [loadedSong, latest]);
  /** Accepting stopped because the song changed: both versions, to choose. */
  const [conflict, setConflict] = React.useState<null | 'accept' | 'edit'>(null);
  /** The band's chart changed since the suggestion was sent: seen first, then the admin chooses. */
  const [since, setSince] = React.useState(false);
  const songState: SongStatus = song ? 'ok' : songStatus ?? 'gone';
  const [retryingSong, setRetryingSong] = React.useState(false);
  const retrySong = async () => {
    if (!onRetrySong || retryingSong) return;
    setRetryingSong(true);
    try {
      await onRetrySong();
    } finally {
      setRetryingSong(false);
    }
  };
  const [view, setView] = React.useState<View>('changes');
  const [reason, setReason, dropReason] = useKeptReason('suggestion-reason', userId, s.id);
  const [editing, setEditing] = React.useState(false);
  const [edited, setEdited] = React.useState('');
  /** The suggestion open in the song's editor, to accept it with changes, and as it was opened. */
  const [work, setWork] = React.useState<{ song: Song; start: SongDraft; now: SongDraft } | null>(null);
  /** The text "Accept with changes" opened on: edits are what differ from it. */
  const [editStart, setEditStart] = React.useState('');
  /**
   * The song my edited text was written against (R1 of the review of #765): the list can reload with
   * another admin's text while I type. `rebased`: replaced by the newer one after both were shown.
   */
  const [editFrom, setEditFrom] = React.useState<(SongTexts & { rebased?: boolean }) | null>(null);
  /** Back with edits made (case 61): "Keep your edits?" */
  const [askLeave, setAskLeave] = React.useState(false);
  /** The move that asked (a notification, a menu item), run once the edits are discarded. */
  const leaveTo = React.useRef<{ proceed: () => void; cancel: () => void } | null>(null);
  const hasEdits = editing && (work ? !sameField('lyrics', work.start, work.now) || !sameField('chart', work.start, work.now) : edited !== editStart);
  const leave = () => {
    if (hasEdits) setAskLeave(true);
    else onBack();
  };
  React.useEffect(() => {
    if (!leaveRef) return;
    leaveRef.current = () => {
      if (!hasEdits) return false;
      setAskLeave(true);
      return true;
    };
    return () => {
      leaveRef.current = null;
    };
  }, [leaveRef, hasEdits]);
  useUnsavedGuard(hasEdits, (proceed, cancel) => {
    leaveTo.current?.cancel();
    leaveTo.current = { proceed, cancel };
    setAskLeave(true);
  });
  useAskBeforeUnload(hasEdits);
  // Gone while it asks (withdrawn meanwhile): whoever asked hears "keep".
  React.useEffect(
    () => () => {
      leaveTo.current?.cancel();
      leaveTo.current = null;
    },
    [],
  );
  const keepEdits = () => {
    setAskLeave(false);
    leaveTo.current?.cancel();
    leaveTo.current = null;
  };
  const [busy, setBusy] = React.useState<null | 'accept' | 'edit' | 'reject' | 'apply' | 'values' | 'withdraw'>(null);
  const [confirmWithdraw, setConfirmWithdraw] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [editSong, setEditSong] = React.useState(false);
  // A key / tempo / length suggestion (song editor, 12-15): applied in Song info, never added to the notes.
  const details = s.kind === 'note' ? parseDetailsMessage(s.message) : null;
  const [applyOpen, setApplyOpen] = React.useState(false);
  /** Accepted in one tap, or what a new tempo would move. Until it is read, what the row says. */
  const [way, setWay] = React.useState<DetailsWay | null>(null);

  const pending = s.status === 'pending';
  const canReview = isAdmin && pending;
  // The app's messages show above it, not over Accept.
  const answerBarRef = useToastClear();
  const author = authorName(s.created_by, s.author, t('Member'), t('Former member'));
  const changedSince = pending && songChangedSince(s, song);
  const chartMoved = pending && chartChangedSince(s, song);

  // What the song has now, and what it would have.
  const text = React.useMemo(() => {
    if (s.kind === 'lyrics' || s.kind === 'chords') {
      const before = pending ? song?.lyrics ?? s.original?.lyrics ?? '' : s.original?.lyrics ?? '';
      const after = s.status === 'accepted_edited' && s.applied && 'lyrics' in s.applied ? s.applied.lyrics ?? '' : s.proposed.lyrics ?? before;
      return { before, after };
    }
    if (s.kind === 'note' && !details) {
      const before = pending ? song?.notes ?? '' : s.original?.notes ?? '';
      const after =
        s.status === 'accepted_edited' && s.applied && 'notes' in s.applied ? s.applied.notes ?? '' : notesWithNote(before, s.proposed.note || '');
      return { before, after };
    }
    return null;
  }, [s, song, pending, details]);
  const isLyrics = s.kind === 'lyrics' || s.kind === 'chords';
  // Voice part markers never show: compare and show the words.
  const words = (v: string | undefined) => (isLyrics ? stripVoiceMarkers(v) : v ?? '');
  const diff = React.useMemo(() => (text ? diffLines(words(text.before), words(text.after)) : []), [text]); // eslint-disable-line react-hooks/exhaustive-deps
  const hasChartChange = !!s.proposed.chord_chart;
  // The charts as they are read, the band's signs on their bars.
  const charts = React.useMemo(() => {
    const theirs = s.status === 'accepted_edited' && s.applied && 'chord_chart' in s.applied ? s.applied.chord_chart : s.proposed.chord_chart;
    if (!theirs) return null;
    return { band: pending ? (song ? openMarks({ chord_chart: song.chord_chart, band_marks: song.band_marks }).chart : null) : s.original?.chord_chart ?? null, theirs };
  }, [s, song, pending]);
  /** What the editor sends in the place of the suggestion: its words, and its chart if it isn't the song's. */
  const workOf = (w: NonNullable<typeof work>) => ({ lyrics: withoutEmptyNames(w.now.lyrics), chart: w.now.chart && !sameField('chart', draftOf(w.song), w.now) ? phrasesSigned(w.now.chart) : null });

  const newTempo = canReview && !!details && 'bpm' in details.proposed;
  const songId = song?.id;
  React.useEffect(() => {
    if (!newTempo || !songId) return;
    let live = true;
    readDetailsNow(songId)
      .then((now) => live && now && setWay(detailsWay(now, details!.proposed)))
      .catch(() => {}); // Read again at the tap.
    return () => {
      live = false;
    };
  }, [newTempo, songId, s.message]); // eslint-disable-line react-hooks/exhaustive-deps -- the message holds the values
  const oneTap = way ? way === 'accept' : !newTempo || !song?.audio_url;

  const run = async (kind: 'accept' | 'edit' | 'reject' | 'apply' | 'values') => {
    if (busy) return;
    const mine = kind === 'edit' && work ? workOf(work) : null;
    if (!conflict && (kind === 'accept' || kind === 'edit') && chartMoved && (kind === 'accept' || mine?.chart)) {
      setSince(true);
      return setConflict(kind);
    }
    setBusy(kind);
    setError(null);
    // Accepting as it is keeps who sings what in the song now (changed or marked after the suggestion was sent).
    const kept = kind === 'accept' && isLyrics && text && s.proposed.lyrics != null ? wordsWithBandSingers(text.before, s.original?.lyrics, s.proposed.lyrics) : null;
    const applied =
      kind === 'apply' || kind === 'values'
        ? // Saved on the song already: handled, nothing written here (267). Never the notes as
          // opened: another admin's notes saved since would be lost (Codex final audit 12-18, #8).
          {}
        : kind === 'edit' && text
        ? s.kind === 'note'
          ? { notes: edited }
          : { lyrics: editFrom?.rebased ? partsOfBoth(editFrom.lyrics, mine!.lyrics) : mine!.lyrics, ...(mine!.chart ? { chord_chart: mine!.chart } : {}) }
        : kept != null && kept !== s.proposed.lyrics
          ? { lyrics: kept, ...(s.proposed.chord_chart ? { chord_chart: s.proposed.chord_chart } : {}) }
          : undefined;
    // The texts this writes over, as shown here: changed since, nothing is written (304).
    const over = kind !== 'accept' && kind !== 'edit' ? null : isLyrics ? 'lyrics' : kind === 'edit' && s.kind === 'note' ? 'notes' : null;
    const from: SongTexts | null | undefined = kind === 'edit' ? editFrom : song;
    const seen = from && over ? { [over]: from[over] ?? null, ...(over === 'lyrics' && (mine ? mine.chart : hasChartChange) ? { chord_chart: from.chord_chart ?? null } : {}) } : undefined;
    const { error: e, conflict: now, times } = await reviewSongSuggestion(s, kind === 'reject' ? 'reject' : 'accept', {
      reason,
      applied,
      edited: kind === 'edit' || kind === 'apply',
      song: song ? { audio_url: song.audio_url, chart_url: song.chart_url } : null,
      ...(seen ? { seen } : {}),
    });
    setBusy(null);
    if (now && loadedSong) {
      setLatest({ over: loadedSong, texts: now });
      if (kind === 'edit') setEditFrom({ ...now, rebased: true });
      setSince(false);
      setConflict(kind as 'accept' | 'edit');
      return;
    }
    setConflict(null);
    if (e) return setError(userMessage(e, t('Could not save the review.')));
    dropReason();
    setEditing(false);
    setAnswered(true);
    // Said where it takes you back to, as for a member's version of a song.
    const unsaved = lineTimesNotSaved(times);
    if (unsaved) showAppToast(unsaved.text, unsaved.type);
    else {
      const again = times?.state === 'saved' && times.lines.length ? ` ${retapLabel(times.lines, t)}` : '';
      showAppToast(kind !== 'reject' ? t('Accepted. The whole band has it now.') + again : s.author ? t('{name} will see your answer.', { name: author }) : t('Not accepted'), 'success');
    }
  };
  // Once the edits are let go (the page's own question would ask about them): the next one to answer, or where it was opened from.
  const [answered, setAnswered] = React.useState(false);
  React.useEffect(() => {
    if (answered) onDone();
  }, [answered]); // eslint-disable-line react-hooks/exhaustive-deps -- once per answer

  // The band hears of a change made in Song info after the answer: its author has just read "accepted" (327).
  const news = React.useRef<{ fields: SongField[]; held: ReturnType<typeof newsBefore> } | null>(null);
  // Saved, the answer still to go: kept, should the app close in between.
  const keepNews = (fields: SongField[]) => {
    if (s.song_id) news.current = { fields, held: newsBefore({ what: 'song', songId: s.song_id, fields }) };
  };
  const answerThenTell = async (kind: 'apply' | 'edit' | 'values') => {
    await run(kind);
    const told = news.current;
    news.current = null;
    if (told && s.song_id) void notifySongUpdated(s.song_id, told.fields);
    told?.held?.done();
  };

  /** Yes to a key, a tempo or a length: written over the values shown here, and nothing else. */
  const acceptValues = async () => {
    if (busy || !details || !loadedSong || !song) return;
    setBusy('values');
    setError(null);
    const stop = (said: string | null) => {
      setBusy(null);
      setError(said);
    };
    try {
      const [now, mine] = await Promise.all([readDetailsNow(song.id), getSongSuggestion(s.id)]);
      if (!now) return stop(t('This song is no longer in the repertoire.'));
      const to = detailsWay(now, details.proposed);
      setWay(to);
      if (to !== 'accept') return stop(null);
      if (detailsMoved(song, now, details.proposed)) {
        setLatest({ over: loadedSong, texts: { ...(latest?.over === loadedSong ? latest.texts : {}), key: now.key ?? undefined, bpm: now.bpm ?? undefined, duration_seconds: now.duration_seconds ?? undefined } });
        return stop(t('The song changed while you were looking. Check it again.'));
      }
      // Answered by another admin meanwhile: the song is left alone, the answer below says so.
      if (!mine.data || mine.data.status === 'pending') {
        const res = await saveSongEdit({ ...song, ...now } as unknown as Song, detailsPatch(details.proposed), { tell: keepNews });
        if (!res.saved) return stop(userMessage(res.error, t('Could not save the song.')));
      }
    } catch (e) {
      return stop(userMessage(e, t('Could not save the song.')));
    }
    await answerThenTell('values');
  };

  const withdraw = async () => {
    if (busy) return;
    setBusy('withdraw');
    setError(null);
    const { error: e } = await withdrawSongSuggestion(s.id);
    setBusy(null);
    if (e) return setError(userMessage(e, t('Could not withdraw the suggestion.')));
    onDone();
  };

  const startEdit = () => {
    if (s.kind === 'new_song') {
      setEditSong(true);
      return;
    }
    if (isLyrics && text && song) {
      const base = asEdited(song as unknown as Song);
      const lyrics = asEdited({ lyrics: wordsWithBandSingers(text.before, s.original?.lyrics, text.after) } as Song).lyrics ?? '';
      const start: SongDraft = { ...draftOf(base), lyrics, ...(s.proposed.chord_chart ? { chart: s.proposed.chord_chart } : {}) };
      setWork({ song: base, start, now: start });
    }
    const start = text?.after ?? '';
    setEdited(start);
    setEditStart(start);
    setEditFrom({ lyrics: song?.lyrics ?? null, chord_chart: song?.chord_chart ?? null, notes: song?.notes ?? null });
    setEditing(true);
  };

  const stopEditing = () => {
    setEditing(false);
    setWork(null);
    setError(null);
  };

  const sheets = (
    <>
      <BwSheet
        open={askLeave}
        onClose={keepEdits}
        overline={t('Accept with changes')}
        title={t('Keep your edits?')}
        closeLabel={t('Close')}
        tone="light"
        zIndex={170}
        portal
        footer={
          <div className="flex flex-col gap-2">
            <PillButton onClick={keepEdits}>{t('Keep')}</PillButton>
            <PillButton
              variant="outline"
              onClick={() => {
                setAskLeave(false);
                stopEditing();
                const to = leaveTo.current;
                leaveTo.current = null;
                if (to) to.proceed();
                // The editor closes, the suggestion is still there to answer.
                else if (!work) onBack();
              }}
            >
              {t('Discard')}
            </PillButton>
          </div>
        }
      >
        <p className="bw-body-md text-muted-foreground">{t('Your changes to this suggestion are not accepted yet. Discard them, or keep editing.')}</p>
      </BwSheet>
      {conflict && text && (
        <SongChangedSheet
          now={words(text.before)}
          mine={words(conflict !== 'edit' ? text.after : work ? work.now.lyrics : edited)}
          edited={conflict === 'edit'}
          read={isLyrics}
          band={charts?.band ?? null}
          chart={conflict === 'edit' && work ? workOf(work).chart : charts?.theirs ?? null}
          name={conflict === 'edit' ? null : author}
          since={since}
          busy={!!busy}
          onUse={() => void run(conflict)}
          onKeep={() => setConflict(null)}
        />
      )}
    </>
  );
  if (editing && work)
    return (
      <>
        <SongReviewPage
          song={work.song}
          author={author}
          start={work.start}
          draft={work.now}
          onDraft={(next) => setWork((w) => w && { ...w, now: typeof next === 'function' ? next(w.now) : next })}
          busy={busy === 'edit'}
          error={conflict ? null : error}
          onAccept={() => run('edit')}
          onRetried={() => setError(null)}
          onClose={() => (hasEdits ? setAskLeave(true) : stopEditing())}
        />
        {sheets}
      </>
    );

  return (
    <>
      <ScreenHeader pane onBack={leave} overline={kindLabel(s, t)} title={s.song_title || t('Song')} titleSize="h1" />
      {sheets}
      <div className="flex flex-col gap-4 px-4 pt-2 w-full" style={{ paddingBottom: 'calc(var(--safe-bottom) + 32px)' }}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="bw-body-sm text-muted-foreground">
            {isMine ? t('You suggested this · {date}', { date: shortDate(s.created_at) }) : t('{name} suggested this · {date}', { name: author, date: shortDate(s.created_at) })}
          </span>
          <span className="bw-label-sm">{statusLabel(s.status, t)}</span>
          {!isMine && (
            <button
              type="button"
              className="ml-auto inline-flex items-center gap-1.5 min-h-11 px-3 rounded-full border border-border bw-label-sm"
              aria-label={t('Report this suggestion')}
              aria-haspopup="dialog"
              onClick={() => openReport({ kind: 'song_suggestion', id: s.id, person: s.created_by ? { id: s.created_by, name: author } : null })}
            >
              <Flag className="w-4 h-4" aria-hidden /> {t('Report')}
            </button>
          )}
        </div>

        {s.message && !details && (
          <Card className="gap-1">
            <span className="bw-label-sm text-muted-foreground">{t('Message')}</span>
            <p className="bw-body-md whitespace-pre-wrap [overflow-wrap:anywhere]"><LinkedText text={s.message} /></p>
          </Card>
        )}

        {details && (
          <Card className="gap-2">
            <span className="bw-label-sm text-muted-foreground">{t('Key, tempo or length')}</span>
            <SongDetailsChange song={song ?? {}} proposed={details.proposed} />
            {details.message && <p className="bw-body-md whitespace-pre-wrap [overflow-wrap:anywhere]"><LinkedText text={details.message} /></p>}
          </Card>
        )}

        {s.kind === 'note' && !details && (
          <Card className="gap-1">
            <span className="bw-label-sm text-muted-foreground">{t('Note for the band')}</span>
            <p className="bw-body-md whitespace-pre-wrap [overflow-wrap:anywhere]"><LinkedText text={s.proposed.note} /></p>
          </Card>
        )}

        {changedSince && (
          <p className="flex items-start gap-2 bw-body-sm text-muted-foreground" role="note">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            {t('The song changed after this suggestion: you are comparing with its current version.')}
          </p>
        )}

        {/* Dec 20 feedback 60: a song that didn't load is not a song that's gone. */}
        {songState === 'failed' && (
          <LoadFailed message={t('Couldn’t load the song')} onRetry={onRetrySong ? () => void retrySong() : undefined} retrying={retryingSong} />
        )}
        {songState === 'gone' && pending && s.kind !== 'new_song' && (
          <p className="bw-body-sm text-muted-foreground">{t('This song is no longer in the repertoire.')}</p>
        )}

        {details || s.kind === 'practice' ? null : s.kind === 'new_song' ? (
          <NewSongSummary song={song} gone={songState === 'gone'} />
        ) : editing && !work ? (
          <label className="flex flex-col gap-2 p-4 rounded-[24px] bg-field border border-border focus-within:border-2 focus-within:border-foreground transition-[border-color]">
            <span className="bw-label-sm text-muted-foreground">{t('Song notes after your changes')}</span>
            <textarea value={edited} onChange={(e) => setEdited(e.target.value)} rows={12} className="w-full bg-transparent outline-none bw-body-lg text-foreground min-h-[220px] resize-y" />
          </label>
        ) : (
          <>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('Before and after')}>
              <Selector size="md" selected={view === 'changes'} onClick={() => setView('changes')}>{t('Changes')}</Selector>
              <Selector size="md" selected={view === 'before'} onClick={() => setView('before')}>{t('Before')}</Selector>
              <Selector size="md" selected={view === 'after'} onClick={() => setView('after')}>{t('After')}</Selector>
            </div>
            {isLyrics ? (
              view === 'changes' ? (
                <SongAsChanged from={words(text?.before)} to={words(text?.after)} charts={charts && { ...charts, name: author }} />
              ) : (
                <SongAsRead lyrics={(view === 'before' ? text?.before : text?.after) ?? ''} chart={charts && (view === 'before' ? charts.band : charts.theirs)} />
              )
            ) : view === 'changes' ? (
              <DiffView diff={diff} />
            ) : (
              <pre className="rounded-[24px] bg-card text-card-foreground p-4 font-mono text-[14px] leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]">
                {words(view === 'before' ? text?.before : text?.after) || <span className="text-muted-foreground">{t('Empty')}</span>}
              </pre>
            )}
          </>
        )}

        {!pending && s.reason && (
          <Card className="gap-1">
            <span className="bw-label-sm text-muted-foreground">
              {t('Reason from {name}', { name: personName(s.reviewer || {}, t('the admin')) })}
            </span>
            <p className="bw-body-md whitespace-pre-wrap [overflow-wrap:anywhere]"><LinkedText text={s.reason} /></p>
          </Card>
        )}

        {canReview && (
          <>
            <label className="flex flex-col gap-2 p-4 rounded-[24px] bg-field border border-border focus-within:border-2 focus-within:border-foreground transition-[border-color]">
              <span className="bw-label-sm text-muted-foreground">{t('Reason (optional, {name} will see it)', { name: author })}</span>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={2}
                maxLength={1000}
                placeholder={t('e.g. Thanks, we’ll try it at the next rehearsal')}
                className="w-full bg-transparent outline-none bw-body-lg text-foreground placeholder:text-muted-foreground/60 min-h-[56px] resize-none"
              />
            </label>
          </>
        )}

        {!isAdmin && isMine && pending && (
          <>
            {error && <FormError>{error}</FormError>}
            {/* One tap would withdraw at once: ask first. */}
            {confirmWithdraw ? (
              <div className="flex flex-col gap-3 p-4 rounded-[24px] bg-field border border-border">
                <p className="bw-body-md text-foreground">{t('Withdraw this suggestion? The admins will no longer see it.')}</p>
                <div className="flex flex-wrap gap-2">
                  <PillButton size="md" icon={<RotateCcw className="w-4 h-4" />} onClick={() => void withdraw()} loading={busy === 'withdraw'} disabled={!!busy} fullWidth={false}>
                    {t('Withdraw suggestion')}
                  </PillButton>
                  <PillButton size="md" variant="outline" onClick={() => setConfirmWithdraw(false)} disabled={!!busy} fullWidth={false}>
                    {t('Keep it')}
                  </PillButton>
                </div>
              </div>
            ) : (
              <PillButton size="md" variant="outline" icon={<RotateCcw className="w-4 h-4" />} onClick={() => setConfirmWithdraw(true)} fullWidth={false} className="self-start">
                {t('Withdraw suggestion')}
              </PillButton>
            )}
          </>
        )}
      </div>

      {/* The answer stays in view, however long the lyrics are (1.0.37: opened from a notification to answer). */}
      {canReview && (
        <div ref={answerBarRef} className="bw-answer-bar @container px-4 pt-3 bg-background" data-testid="suggestion-answer">
          {error && <FormError className="pb-3">{error}</FormError>}
          {details && !oneTap && way && (
            <p role="note" className="bw-body-sm text-muted-foreground pb-3">
              {way === 'map' ? t('This song has a tempo map: check the new tempo in Song info.') : t('This song has a recording: check the new tempo in Song info.')}
            </p>
          )}
          {/* Wraps on the real width: in the iPad/Duo pane a viewport breakpoint squeezed three labels into one row. */}
          <div className="flex flex-wrap gap-2 [&>*]:flex-[1_1_13rem]">
            {details ? (
              <>
                {oneTap ? (
                  <PillButton size="md" icon={<Check className="w-4 h-4" />} onClick={() => void acceptValues()} loading={busy === 'values'} disabled={!!busy || !song} className="!flex-[1_1_8rem]">
                    {t('Accept')}
                  </PillButton>
                ) : (
                  <PillButton size="md" icon={<Edit3 className="w-4 h-4" />} onClick={() => setApplyOpen(true)} disabled={!!busy || !song} className="!flex-[2_1_13rem]">
                    {t('Apply in Song info')}
                  </PillButton>
                )}
                <PillButton size="md" variant="outline" icon={<X className="w-4 h-4" />} onClick={() => void run('reject')} loading={busy === 'reject'} disabled={!!busy} className={oneTap ? '!flex-[1_1_8rem]' : undefined}>
                  {t('Reject')}
                </PillButton>
              </>
            ) : editing && !work ? (
              <>
                <PillButton spoken={t('Accept with these changes')} size="md" icon={<Check className="w-4 h-4" />} onClick={() => void run('edit')} loading={busy === 'edit'} disabled={!!busy} className="!flex-[2_1_13rem]">
                  {t('Accept')}
                </PillButton>
                <PillButton size="md" variant="outline" onClick={stopEditing} disabled={!!busy}>
                  {t('Cancel')}
                </PillButton>
              </>
            ) : (
              <>
                <PillButton size="md" icon={<Check className="w-4 h-4" />} onClick={() => void run('accept')} loading={busy === 'accept'} disabled={!!busy || !song} className="!flex-[1_1_8rem]">
                  {t('Accept')}
                </PillButton>
                <PillButton size="md" variant="outline" icon={<X className="w-4 h-4" />} onClick={() => void run('reject')} loading={busy === 'reject'} disabled={!!busy} className="!flex-[1_1_8rem]">
                  {t('Reject')}
                </PillButton>
                {/* Narrow: a line of its own, so the bar is two lines and not three. */}
                <PillButton size="md" variant="outline" icon={<Edit3 className="w-4 h-4" />} onClick={startEdit} disabled={!!busy || !song} className="!flex-[1_1_100%] @min-[560px]:!flex-[1_1_13rem]">
                  {t('Accept with changes')}
                </PillButton>
              </>
            )}
          </div>
        </div>
      )}

      {details && song && (
        // Saving there marks the suggestion handled; the band notes stay as they are.
        <SongInfoSheet
          open={applyOpen}
          onClose={() => setApplyOpen(false)}
          song={song as unknown as Song}
          initial={details.proposed}
          overline={t('Suggested by {name}', { name: author })}
          onTell={keepNews}
          onSaved={() => {
            setApplyOpen(false);
            void answerThenTell('apply');
          }}
        />
      )}
      {s.kind === 'new_song' && song && (
        // Edit the suggested song's info, then it joins the songs as edited
        // (song editor, 12-15: the same Song info sheet as the song page).
        <SongInfoSheet
          open={editSong}
          onClose={() => setEditSong(false)}
          song={song as unknown as Song}
          onTell={keepNews}
          onSaved={() => {
            setEditSong(false);
            void answerThenTell('edit');
          }}
        />
      )}
    </>
  );
};

/**
 * Another admin saved the song while this suggestion was open: nothing was
 * accepted. Both versions, to choose (audit of #725, M5).
 */
const SongChangedSheet: React.FC<{ now: string; mine: string; edited: boolean; /** Words and chords, not a note: drawn as the song. */ read: boolean; band: SongChart | null; chart: SongChart | null; /** Null: it's mine. */ name: string | null; /** Changed before it was opened, not while. */ since: boolean; busy: boolean; onUse: () => void; onKeep: () => void }> = ({
  now, mine, edited, read, band, chart, name, since, busy, onUse, onKeep,
}) => {
  const t = useT();
  const [view, setView] = React.useState<'now' | 'mine' | 'changes'>(since ? 'changes' : 'now');
  const mineLabel = edited ? t('Your version') : t('The suggestion');
  return (
    <BwSheet
      open
      onClose={() => !busy && onKeep()}
      overline={t('Nothing accepted yet')}
      title={since ? t('The band’s chart changed') : t('The song changed meanwhile')}
      closeLabel={t('Close')}
      tone="light"
      zIndex={170}
      portal
      footer={
        // Side by side where they fit (a phone on its side): the lyrics to compare keep their room.
        <div className="flex flex-wrap gap-2 [&>*]:flex-[1_1_18rem]">
          <PillButton spoken={t('Keep the song as it is now')} onClick={onKeep} disabled={busy}>{t('Keep it', { context: 'song' })}</PillButton>
          <PillButton variant="outline" onClick={onUse} loading={busy}>
            {edited ? t('Use your version') : t('Use the suggestion')}
          </PillButton>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="bw-body-md text-muted-foreground">
          {since
            ? t('The band changed the chart after this suggestion was sent: using the suggestion replaces the whole chart. Compare the two versions and choose. If you keep the song, the suggestion stays waiting.')
            : t('Someone saved this song after you opened the suggestion. Compare the two versions and choose. If you keep the song, the suggestion stays waiting.')}
        </p>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('The two versions')}>
          <Selector size="md" selected={view === 'now'} onClick={() => setView('now')}>{t('The song now')}</Selector>
          <Selector size="md" selected={view === 'mine'} onClick={() => setView('mine')}>{mineLabel}</Selector>
          <Selector size="md" selected={view === 'changes'} onClick={() => setView('changes')}>{t('Changes')}</Selector>
        </div>
        {read ? (
          view === 'changes' ? <SongAsChanged from={now} to={mine} charts={chart && { band, theirs: chart, name: name ?? t('You') }} /> : <SongAsRead lyrics={view === 'now' ? now : mine} chart={chart && (view === 'now' ? band : chart)} />
        ) : view === 'changes' ? (
          <DiffView diff={diffLines(now, mine)} />
        ) : (
          <pre className="rounded-[24px] bg-card text-card-foreground p-4 font-mono text-[14px] leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]">
            {(view === 'now' ? now : mine) || <span className="text-muted-foreground">{t('Empty')}</span>}
          </pre>
        )}
      </div>
    </BwSheet>
  );
};

const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec) % 60).padStart(2, '0')}`;

/**
 * A suggested new song (Dec 20 feedback, case 59): its lyrics, chord chart,
 * chart and recording each open from here, before Accept / Decline.
 */
const NewSongSummary: React.FC<{ song?: SongRow; gone: boolean }> = ({ song, gone }) => {
  const t = useT();
  const [playError, setPlayError] = React.useState<string | null>(null);
  const player = usePlayer();
  if (!song) return gone ? <p className="bw-body-sm text-muted-foreground">{t('This song is no longer in the repertoire.')}</p> : null;
  const facts = [
    song.artist,
    song.key ? t('Key {key}', { key: drawnKey(song.key) }) : null,
    song.bpm ? `${song.bpm} BPM` : null,
    song.duration_seconds ? mmss(song.duration_seconds) : null,
  ].filter(Boolean);
  const doc = { songId: song.id, bandId: song.band_id, title: song.title, artist: song.artist, lyrics: song.lyrics || '', songKey: song.key };
  const play = async () => {
    setPlayError(null);
    try {
      await playTrack({ id: song.id, title: song.title, artist: song.artist, lyrics: song.lyrics, bandId: song.band_id, song }, song.audio_url!);
    } catch (e) {
      setPlayError(userMessage(e, t('Could not play the recording.')));
    }
  };
  // A file or link that doesn't open says so, under the rows (as Play does).
  const open = async (ref: string | null | undefined, name: string) => {
    setPlayError(null);
    if (!(await openSongResource(ref))) setPlayError(t('{name} didn’t open. Check your connection and try again.', { name }));
  };
  const rows: { key: string; icon: React.ReactNode; label: string; action: string; onClick: () => void }[] = [];
  if (song.lyrics?.trim()) rows.push({ key: 'lyrics', icon: <BookOpen className="w-5 h-5" />, label: t('Lyrics'), action: t('Open', { context: 'verb' }), onClick: () => openLyrics({ ...doc, view: 'lyrics' }) });
  if (song.chord_chart)
    rows.push({ key: 'chords', icon: <Music2 className="w-5 h-5" />, label: t('Chord chart'), action: t('Open', { context: 'verb' }), onClick: () => openLyrics({ ...doc, chart: song.chord_chart, view: 'structure' }) });
  if (song.chart_url) rows.push({ key: 'chart', icon: <FileText className="w-5 h-5" />, label: t('Chart', { context: 'file' }), action: t('Open', { context: 'verb' }), onClick: () => void open(song.chart_url, t('Chart', { context: 'file' })) });
  if (song.audio_url)
    rows.push({
      key: 'audio',
      icon: <Mic className="w-5 h-5" />,
      label: t('Recording'),
      action: song.duration_seconds ? t('Play {time}', { time: mmss(song.duration_seconds) }) : t('Play'),
      onClick: () => void play(),
    });
  if (song.youtube_url) rows.push({ key: 'video', icon: <Play className="w-5 h-5" />, label: 'YouTube', action: t('Open', { context: 'verb' }), onClick: () => void open(song.youtube_url, 'YouTube') });
  return (
    <Card className="gap-2">
      <span className="bw-h3">{song.title}</span>
      {facts.length > 0 && <span className="bw-body-sm text-muted-foreground"><AccText text={facts.join(' · ')} /></span>}
      {rows.length > 0 && (
        <ul className="flex flex-col -mx-2" aria-label={t('What the song has')}>
          {rows.map((r) => (
            <li key={r.key}>
              <button
                type="button"
                onClick={r.onClick}
                className="w-full min-h-12 px-2 py-2 rounded-2xl flex items-center gap-3 text-left hover:bg-foreground/[0.04] active:bg-foreground/[0.08]"
              >
                <span className="shrink-0 flex" aria-hidden>
                  {r.icon}
                </span>
                <span className="flex-1 min-w-0 bw-label-md">{r.label}</span>{' '}
                <span className="shrink-0 bw-label-sm text-muted-foreground">{r.action}</span>
                <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {player.track?.id === song.id && player.preparing && <p role="status" className="bw-body-sm text-muted-foreground">{t('Preparing…')}</p>}
      {player.track?.id === song.id && player.status === 'error' && <FormError>{player.error}</FormError>}
      {playError && <FormError>{playError}</FormError>}
      {song.notes?.trim() && <p className="bw-body-sm whitespace-pre-wrap [overflow-wrap:anywhere]"><LinkedText text={song.notes} /></p>}
    </Card>
  );
};

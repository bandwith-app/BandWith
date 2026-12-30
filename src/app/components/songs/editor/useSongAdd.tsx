import React from 'react';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { showAppToast } from '@/lib/appToast';
import { useIsPresent } from 'motion/react';
import { useKeptOnTheWayOut } from '@/lib/keptOnTheWayOut';
import { useAuth } from '@/lib/AuthContext';
import { clearFormDraft, formDraftKey, listFormDraftKeys, readFormDraft, useFormDraft, writeFormDraft } from '@/lib/formDraft';
import { useOnlyMine } from '@/lib/songBand';
import { intlLocale, useT } from '@/lib/i18n';
import { useOnline } from '@/lib/offline/useOnline';
import { useSaveAction } from '@/lib/saveAction';
import { pagesOf, type PagesDraft } from '@/lib/pages/draft';
import { linkFields, quickAddSong } from '@/lib/services/quickAddSong';
import { digitalToKeep, saveDigital } from '@/lib/score/draft';
import { saveSongDraft } from '@/lib/songDraftSave';
import { savePages, sendPageFiles } from '@/lib/services/songPages';
import type { Song } from '@/lib/services/songs';
import type { CatalogSong } from '@/lib/songCatalog';
import { OfflineFileSheet, withoutSays } from './offline';
import { changedFields, clockOn, draftChanges, draftOf, hasPickedFile, linesOn, partsOn, slotValue, spotifyLink, timesToKeep, timesWithFiles, withoutPicked, type SongDraft } from '@/lib/songDraft';
import { noteNewSong } from '@/lib/songNextStep';
import { withoutEmptyNames } from '@/lib/songPage/shownWords';
import { lyricsTooLong, MAX_LYRICS_LENGTH, savedLyricsLength } from '@/lib/songPayload';
import { joinGenres, parseGenres } from '@/lib/songGenres';
import { UserError } from '@/lib/userError';
import { newUuid } from '@/lib/uuid';
import type { KeptHow, KeptSong } from '../QuickAddSong';
import { linkProblem, useDraftTools, type SongEdit } from '../useSongEdit';

/** What is typed and not added yet, as kept on the device (files picked can't be). */
interface KeptNew {
  draft: SongDraft;
  picked: CatalogSong | null;
  fileLost: boolean;
  /** The title it was opened with (the list's search). */
  from: string;
}

/** A song that isn't one yet. A band learns a new song: Ready is said when it is. Marks: none, and known to be none (what is on its chart is written beside it). */
const blankSong = (bandId: string): Song => ({ id: '', band_id: bandId, title: '', status: 'learning', band_marks: null }) as Song;

/** Songs being saved right now: their draft is not offered to another opening. */
const saving = new Set<string>();
const same = (a: string | undefined, b: string) => (a ?? '').trim().toLowerCase() === b.trim().toLowerCase();

/** A song typed in the short sheet (1.1.0's Add song, or the setlist's), as this page has it. */
function fromSheet(k: KeptSong): KeptNew {
  const link = linkFields(k.link ?? '');
  const empty = draftOf(blankSong(''));
  return {
    draft: {
      ...empty,
      title: k.title,
      artist: k.artist ?? '',
      key: k.key ?? '',
      bpm: k.bpm ?? '',
      durationSeconds: k.duration ?? 0,
      genres: parseGenres(k.genre),
      status: k.status === 'ready' ? 'ready' : 'learning',
      lyrics: k.lyrics ?? '',
      chart: k.chart ?? null,
      lineTimes: k.lineTimes ?? null,
      youtubeUrl: link.youtube_url ?? '',
      spotify: spotifyLink(link.spotify_id),
      audio: { ...empty.audio, link: link.spotify_id || link.youtube_url ? '' : k.link ?? '' },
    },
    picked: k.picked ?? null,
    fileLost: !!k.fileLost,
    from: k.from ?? '',
  };
}

/**
 * Several songs can be typed and not added yet, one draft each: another song
 * never writes over the one that waits. A title brought from the search finds
 * its own again, no title the last one typed.
 */
function lastKept(form: string | null, sheet: string | null, from: string): { key: string; value: KeptNew } | null {
  if (!form) return null;
  const all: { key: string; value: KeptNew; savedAt: string; was?: string }[] = listFormDraftKeys(form).flatMap((key) => {
    const d = saving.has(key) ? null : readFormDraft<KeptNew>(key);
    return d?.value?.draft ? [{ key, ...d }] : [];
  });
  for (const was of sheet ? listFormDraftKeys(sheet) : []) {
    const d = readFormDraft<KeptSong>(was);
    if (typeof d?.value?.title === 'string') all.push({ key: `${form}:${newUuid()}`, value: fromSheet(d.value), savedAt: d.savedAt, was });
  }
  const mine = from.trim() ? all.filter((d) => same(d.value.draft.title, from) || same(d.value.from, from)) : all;
  const last = mine.sort((a, b) => b.savedAt.localeCompare(a.savedAt))[0];
  if (!last) return null;
  // From here on it is this page's; left as it was where the device can't store it again.
  if (last.was && writeFormDraft(last.key, last.value, last.savedAt)) clearFormDraft(last.was);
  return last;
}

/** The other pages of a song just added: they need the song to be there. False: none of them is. */
const addPages = (userId: string | undefined, song: Song, pages: PagesDraft): Promise<boolean> =>
  sendPageFiles(song.band_id, song.id, pages)
    .then((sent) => savePages(userId, { id: song.id, band_id: song.band_id, chart_url: song.chart_url! }, pages, sent))
    .then((r) => !r.conflict, () => false);

/**
 * Add song on the editor's own screen: the same draft over a song that isn't
 * there yet, saved by quickAddSong (the duplicate check, the phone's queue
 * with no signal, the files' upload, the band's inbox note: as before).
 */
export function useSongAdd({
  bandId,
  initialTitle,
  backBy,
  onClose,
  duplicate,
  onSaved,
  onKept,
}: {
  bandId: string;
  initialTitle: string;
  /** The button that opened it, as written on it: "… brings it back". */
  backBy?: string;
  onClose: () => void;
  /** The band has it, and this says so: adding it anyway is a choice. */
  duplicate: boolean;
  onSaved: (song: Song) => void;
  /** Waiting on the phone to be sent, and/or saved after this was closed. */
  onKept: (song: Song, how: KeptHow) => void;
}) {
  const t = useT();
  const mine = useOnlyMine();
  const { user, profile } = useAuth();
  const online = useOnline();
  const form = formDraftKey('song-new', user?.id, bandId);
  const [blank] = React.useState(() => blankSong(bandId));
  const [atOpen] = React.useState(() => lastKept(form, mine ? null : formDraftKey('song-add', user?.id, bandId), initialTitle));
  const [keptKey, setKeptKey] = React.useState(() => atOpen?.key ?? (form && `${form}:${newUuid()}`));
  const empty = React.useMemo(() => draftOf(blank), [blank]);
  const [draft, setDraft] = React.useState<SongDraft>(() => (atOpen ? { ...empty, ...atOpen.value.draft } : { ...empty, title: initialTitle }));
  const [picked, setPicked] = React.useState<CatalogSong | null>(atOpen?.value.picked ?? null);
  const [keptBack, setKeptBack] = React.useState<{ fileLost: boolean } | null>(() => (atOpen ? { fileLost: atOpen.value.fileLost } : null));
  /** The band's list on the server has it: said once, Save again adds it. */
  const [duplicateOf, setDuplicateOf] = React.useState<string | null>(null);
  React.useEffect(() => setDuplicateOf(null), [draft.title, draft.artist]);
  const tools = useDraftTools(draft, setDraft, bandId);
  // Chord analyzer prototype (local dev flag), as in the song's own editor.
  const [beforeAnalysis, setBeforeAnalysis] = React.useState<SongEdit['beforeAnalysis']>(null);

  const changed = changedFields(blank, draft);
  // The title the list's search brought isn't work to lose.
  const dirty = changed.some((k) => k !== 'title') || (!!draft.title.trim() && !same(draft.title, initialTitle));
  const withoutFile = (s: SongDraft['audio']) => ({ ...s, file: null });
  const toKeep = React.useMemo<KeptNew>(
    () => ({
      draft: { ...draft, audio: withoutFile(draft.audio), track: withoutFile(draft.track), score: withoutFile(draft.score), pages: null, digital: digitalToKeep(draft), ...timesToKeep(draft) },
      picked,
      fileLost: hasPickedFile(draft) || !!keptBack?.fileLost,
      from: initialTitle,
    }),
    [draft, picked, keptBack, initialTitle],
  );
  const { clear: clearKept, store } = useFormDraft(keptKey, toKeep, dirty);
  const wasDirty = React.useRef(dirty);
  React.useEffect(() => {
    if (wasDirty.current && !dirty) {
      clearKept();
      setKeptBack(null);
    }
    wasDirty.current = dirty;
  }, [dirty, clearKept]);

  const tooLong = lyricsTooLong(draft.lyrics);
  const tooLongText = t('The lyrics are too long to save: {count} characters, the limit is {max}. Shorten them, the full text stays here.', {
    count: savedLyricsLength(draft.lyrics).toLocaleString(intlLocale()),
    max: MAX_LYRICS_LENGTH.toLocaleString(intlLocale()),
  });
  // Files need a connection: said over the form, and Save asks before it goes without them.
  const noSignal = !online && hasPickedFile(draft);
  const [asking, setAsking] = React.useState(false);
  const goWithout = React.useRef(false);

  const here = React.useRef(true);
  React.useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);

  const persist = useSaveAction(
    async () => {
      if (tooLong) throw new UserError(tooLongText);
      const badLink = linkProblem(draft, changed, t);
      if (badLink) throw new UserError(badLink);
      const withoutFiles = hasPickedFile(draft) && navigator.onLine === false;
      if (withoutFiles && !goWithout.current) return setAsking(true);
      goWithout.current = false;
      const key = keptKey;
      if (key) saving.add(key);
      try {
        const cols = draftChanges(blank, draft, t('Chords'));
        const link = (s: SongDraft['audio']) => (s.file ? null : slotValue(s));
        const res = await quickAddSong({
          bandId,
          isAdmin: true,
          userId: user?.id,
          title: draft.title,
          artist: draft.artist,
          key: draft.key,
          bpm: draft.bpm,
          durationSeconds: draft.durationSeconds || undefined,
          status: draft.status === 'ready' ? 'ready' : 'learning',
          lyrics: withoutEmptyNames(draft.lyrics),
          chordChart: draft.chart,
          lineTimes: draft.lineTimes,
          clock: withoutFiles ? null : clockOn(draft),
          lines: withoutFiles && linesOn(draft)?.timing?.mode !== 'bars' ? null : timesWithFiles(draft, draft).lines,
          parts: withoutFiles ? null : partsOn(draft),
          ...(withoutFiles ? {} : { recording: draft.audio.file, track: draft.track.file, chart: draft.score.file }),
          catalog: picked ? { title: picked.title, artist: picked.artist } : null,
          allowDuplicate: duplicate || duplicateOf !== null,
          more: {
            ...(draft.genres.length ? { genre: joinGenres(draft.genres) ?? undefined } : {}),
            ...(cols.notes ? { notes: cols.notes } : {}),
            ...(draft.timeSignature ? { time_signature: draft.timeSignature } : {}),
            ...(draft.countInBars !== empty.countInBars ? { count_in_bars: draft.countInBars } : {}),
            ...(draft.pickupBeats ? { pickup_beats: draft.pickupBeats } : {}),
            ...(draft.backingTrack && !(withoutFiles && draft.track.file) ? { backing_track: true } : {}),
            // Signs, style names, colors and shapes: the band's, from the first save.
            ...(cols.band_marks ? { band_marks: cols.band_marks } : {}),
            ...(cols.youtube_url ? { youtube_url: cols.youtube_url } : {}),
            ...(cols.spotify_id ? { spotify_id: cols.spotify_id } : {}),
            ...(link(draft.audio) ? { audio_url: link(draft.audio)! } : {}),
            ...(link(draft.score) ? { chart_url: link(draft.score)! } : {}),
          },
        });
        const late = !here.current;
        if (res.queued || res.song) {
          kept.done();
          if (late) clearFormDraft(key);
          else clearKept();
        }
        const unchecked = res.unchecked ? t('We couldn’t check whether it’s already in your library.') : '';
        const say = (text: string, tone: 'success' | 'info' | 'error') => showAppToast([text, withoutFiles ? withoutSays(draft, t) : '', unchecked].filter(Boolean).join(' '), tone);
        const added = res.queued ?? res.song;
        // With words and nothing to follow them on: its page says the next step.
        if (added && draft.lyrics.trim() && !(draft.backingTrack && (slotValue(draft.track) || slotValue(draft.audio)) && !(withoutFiles && draft.track.file))) noteNewSong(added.id);
        if (res.queued) {
          say(res.timedOut ? t('No answer from the server. Saved on this device, it will be sent when the signal is back.') : t('Saved on this device, sent when you’re back online.'), 'info');
          onKept(res.queued, { queued: true, ...(late ? { late } : {}) });
          return;
        }
        if (res.song) {
          const rest = withoutFiles ? null : pagesOf(draft);
          const all = !rest || !res.song.chart_url || (await addPages(user?.id, res.song, rest));
          // Once the song is there.
          // The Track page's bars, on the file that just went up.
          if (draft.plan && !withoutFiles) {
            const stored = draftOf(res.song);
            const { plan } = timesWithFiles(draft, { ...draft, audio: stored.audio, track: stored.track });
            if (plan) await saveSongDraft(res.song, { ...stored, plan }, t('Chords')).then((r) => { if (r.saved) res.song = r.saved; }, () => say(t('The song is saved, the tempo of its recording isn’t. Open it and set it again.'), 'error'));
          }
          const scored = !draft.digital || withoutFiles || !(await saveDigital(user?.id, res.song, draft.digital));
          if (!scored) say(t('“{title}” is added, its digital score isn’t: open the song and add it again.', { title: res.song.title }), 'error');
          else if (all) say(t('“{title}” added.', { title: res.song.title }), 'success');
          else say(t('“{title}” is added with its first file. The other pages didn’t go up: open the song and add them again.', { title: res.song.title }), 'error');
          if (late) onKept(res.song, { late });
          else onSaved(res.song);
          return;
        }
        if (res.duplicateOf) {
          if (late) showAppToast(t('“{title}” wasn’t added: it’s already in your library.', { title: res.duplicateOf }), 'error');
          setDuplicateOf(res.duplicateOf);
          throw new UserError(
            mine
              ? t('You already have “{title}”. Save again to add a second copy.', { title: res.duplicateOf })
              : t('The band already has “{title}”. Save again to add a second copy.', { title: res.duplicateOf }),
          );
        }
        throw res.error ?? new Error('not saved');
      } finally {
        if (key) saving.delete(key);
      }
    },
    { fallback: t('Could not add the song.'), saved: false },
  );
  const errorDraft = React.useRef<SongDraft | null>(null);
  React.useEffect(() => {
    errorDraft.current = persist.state.status === 'error' ? (errorDraft.current ?? draft) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the state changes
  }, [persist.state.status]);
  React.useEffect(() => {
    if (persist.state.status === 'error' && errorDraft.current && errorDraft.current !== draft) persist.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on a change of the draft
  }, [draft]);

  /** Starts empty; the song thrown away leaves the device too. */
  const discard = () => {
    clearKept();
    setKeptKey(form && `${form}:${newUuid()}`);
    setDraft(empty);
    setPicked(null);
    setKeptBack(null);
    tools.setMoved(0);
  };
  // Every way out keeps what is typed and says so (A12); it asks only where the device can't keep it.
  const kept = useKeptOnTheWayOut({
    open: useIsPresent(),
    waits: dirty && !persist.saving && !!keptKey && !hasPickedFile(draft),
    value: toKeep,
    store,
    close: onClose,
    message: () => t('Not added yet. What you typed is kept on this device: {button} brings it back.', { button: backBy || t('Add song', { context: 'title' }) }),
  });
  const guard = useLeaveGuard({
    dirty: dirty && !persist.saving && !kept.keeps,
    title: t('Discard this song?'),
    body: t('It isn’t added yet: what you typed and attached here goes away.'),
    onDiscard: () => {
      kept.done();
      clearKept();
    },
  });

  /** Closed before it is added: what is typed waits on the device, and it says so. A picked file can't: that asks. */
  const leave = (close: () => void) => {
    // Being sent: it goes on by itself, and a toast says how it ended.
    if (persist.saving) return close();
    guard.leave(close);
  };
  /** To the song the band has already: a title alone was only a question. */
  const leaveForTwin = (open: () => void) => {
    if (changed.every((k) => k === 'title' || k === 'artist')) {
      kept.done();
      clearKept();
      open();
    } else leave(open);
  };

  const edit = {
    ...tools,
    userId: user?.id,
    loaded: blank,
    storedLyrics: null,
    setLoaded: () => {},
    draft,
    setDraft,
    changed,
    dirty: dirty || !!draft.title.trim(),
    keptBack,
    discard,
    persist,
    guard,
    leave,
    conflictSheet: (
      <OfflineFileSheet
        open={asking}
        draft={draft}
        onWait={() => setAsking(false)}
        onWithout={() => {
          goWithout.current = true;
          setAsking(false);
          void persist.run();
        }}
      />
    ),
    tooLong,
    tooLongText,
    beforeAnalysis,
    setBeforeAnalysis,
    timesFor: { bpm: draft.bpm, lyrics: draft.lyrics, durationSeconds: draft.durationSeconds || null, recording: draft.audio.file, timed: !!draft.lineTimes },
  };
  return { edit, leaveForTwin, duplicateOf, noSignal, setPicked, picked };
}

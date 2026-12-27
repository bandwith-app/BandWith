import React from 'react';
import { LIST_TITLE } from '@/app/components/home/HomeLabel';
import { NoMatch, SkeletonRows } from '@/app/components/ui/EmptyState';
import { SONG_TITLE, SongFactsRow } from '@/app/components/strong/SongRows';
import { AlertCircle, Check, FileMusic, Loader2, RefreshCw, Search, X } from '@/app/components/icons';
import { BwSheet, PillButton, PillField } from '@/app/components/bw';
import { chartSource, chartSummary, WrittenForNote } from '@/app/components/ui/ChordChart';
import { chartBarCount, type SongChart } from '@/lib/ireal';
import { onReceivedChart, peekReceivedChart, receivedFileProblem, setReceivedFileProblem, takeReceivedChart } from '@/lib/chartInbox';
import { getSongs, updateSong, type Song } from '@/lib/services/songs';
import { useBand } from '@/lib/BandContext';
import { suggestSongChange } from '@/lib/services/songSuggestions';
import { openLyrics } from '@/lib/lyrics';
import { useT } from '@/lib/i18n';

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/^the\s+/, '')
    .trim();

const LIST_MAX = 80;

/**
 * A MusicXML file opened with BandWith from another app: attach its chord
 * chart to a song of the current band. For a new song, the chart waits in
 * the song form (Import chords › From file › Received file).
 */
export const ReceivedChartSheet: React.FC = () => {
  const t = useT();
  const { selectedBand, isAdmin } = useBand();
  /** A member's chart goes to the admin as a suggestion (108). */
  const [suggested, setSuggested] = React.useState(false);
  /** No signal: the suggestion waits on this phone (sent when back online). */
  const [queued, setQueued] = React.useState(false);
  const [chart, setChart] = React.useState<SongChart | null>(() => peekReceivedChart());
  const [songs, setSongs] = React.useState<Song[] | null>(null);
  const [search, setSearch] = React.useState('');
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  /** The songs could not be read (case 66): said with Try again, never as an empty repertoire. */
  const [loadFailed, setLoadFailed] = React.useState(false);
  const [loadTry, setLoadTry] = React.useState(0);
  const [done, setDone] = React.useState<{ song: Song; chart: SongChart } | null>(null);

  // A file opened with the app that gave no chart: say why instead of nothing.
  const [problem, setProblem] = React.useState(() => receivedFileProblem());
  React.useEffect(
    () =>
      onReceivedChart(() => {
        setChart(peekReceivedChart());
        setProblem(receivedFileProblem());
      }),
    [],
  );

  const open = !!selectedBand && (!!chart || !!done);


  const bandId = selectedBand?.id;
  React.useEffect(() => {
    if (!open || !bandId || songs) return;
    let alive = true;
    setLoadFailed(false);
    void getSongs(bandId).then(
      ({ data, error: e }) => {
        if (!alive) return;
        if (e || !data) return setLoadFailed(true);
        setSongs(data.filter((s) => s.status !== 'archived'));
      },
      () => alive && setLoadFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [open, bandId, songs, loadTry]);

  React.useEffect(() => {
    if (chart) setSearch(chart.title === 'Untitled' ? '' : chart.title);
  }, [chart]);

  const close = () => {
    // Keep the chart for a song form: "Received file" there.
    setChart(null);
    setDone(null);
    setError(null);
    setLoadFailed(false);
    setSongs(null);
  };

  const discard = () => {
    takeReceivedChart();
    close();
  };

  const attach = async (song: Song) => {
    if (!chart) return;
    setBusy(song.id);
    setError(null);
    if (!isAdmin) {
      const { error: e, queued: kept } = await suggestSongChange({ bandId: song.band_id, songId: song.id, kind: 'chords', chordChart: chart });
      setBusy(null);
      if (e) return setError(t('Could not send the suggestion.'));
      takeReceivedChart();
      setSuggested(true);
      setQueued(!!kept);
      setDone({ song, chart });
      setChart(null);
      return;
    }
    const { data, error: e } = await updateSong(song.id, { chord_chart: chart } as Partial<Song>);
    setBusy(null);
    if (e || !data) return setError(t('Could not save the chord chart. Try again.'));
    takeReceivedChart();
    setSuggested(false);
    setDone({ song: data, chart });
    setChart(null);
  };

  const matches = React.useMemo(() => {
    const q = norm(search);
    const list = songs || [];
    const hits = q ? list.filter((s) => norm(s.title).includes(q) || norm(s.artist || '').includes(q)) : list;
    // Typed title found nothing: show the whole list rather than nothing.
    return hits.length || !q ? hits : list;
  }, [songs, search]);

  if (problem && !chart && !done) {
    const dismiss = () => setReceivedFileProblem(null);
    return (
      <BwSheet open onClose={dismiss} overline={t('Received file')} title={t('No chord chart in this file')} zIndex={130} portal>
        <div className="flex flex-col gap-4 pb-2">
          <p className="bw-body-md text-sheet-foreground/85">
            {problem === 'lyrics-only'
              ? t('This score has lyrics but no chord symbols. To use its lyrics, open a song’s Edit › Paste or import lyrics › From file.')
              : problem === 'no-chords'
                ? t('This file has no chords or lyrics.')
                : t('This file couldn’t be read. Open a MusicXML score (.musicxml, .mxl or .xml).')}
          </p>
          <PillButton variant="dark" size="md" fullWidth={false} onClick={dismiss}>
            {t('Close')}
          </PillButton>
        </div>
      </BwSheet>
    );
  }

  if (!open) return null;

  if (done) {
    return (
      <BwSheet
        open
        onClose={close}
        overline={t('Chord chart')}
        title={suggested ? t('Suggested for {title}', { title: done.song.title }) : t('Attached to {title}', { title: done.song.title })}
        zIndex={130}
        portal
      >
        <div className="flex flex-col gap-4 pb-2">
          <p className="bw-body-md text-sheet-foreground/85 flex items-center gap-2">
            <Check className="w-5 h-5 shrink-0" aria-hidden />
            {suggested
              ? queued
                ? t('Saved on this device. It goes to the admin when you’re back online.')
                : t('Sent to the admin. The band’s song stays the same until they accept it.')
              : chartSource(done.chart, t)}
          </p>
          <div className="flex flex-wrap gap-2">
            {!suggested && (
            <PillButton
              variant="dark"
              size="md"
              fullWidth={false}
              onClick={() => {
                openLyrics({ songId: done.song.id, title: done.song.title, artist: done.song.artist, lyrics: done.song.lyrics || '', chart: done.chart, view: 'structure' });
                close();
              }}
            >
              {t('Open chords')}
            </PillButton>
            )}
            <PillButton variant="ghost" size="md" fullWidth={false} className="text-sheet-foreground" onClick={close}>
              {t('Done')}
            </PillButton>
          </div>
        </div>
      </BwSheet>
    );
  }

  const c = chart!;
  return (
    <BwSheet open onClose={close} overline={t('Received file')} title={isAdmin ? t('Attach the chord chart') : t('Suggest the chord chart')} zIndex={130} portal>
      <div className="flex flex-col gap-4 pb-2">
        <div className="flex items-start gap-3 p-3 rounded-[16px] bg-sheet-foreground/[0.08]">
          <FileMusic className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
          <span className="flex-1 min-w-0 flex flex-col gap-0.5">
            <span className={LIST_TITLE}>{c.title}</span>
            <span className="bw-body-sm text-sheet-foreground/70">
              {[chartSummary(c), t('{count} bars', { count: chartBarCount(c) })].filter(Boolean).join(' · ')}
            </span>
            <span className="bw-body-sm text-sheet-foreground/70 truncate">{chartSource(c, t)}</span>
            <WrittenForNote chart={c} className="text-sheet-foreground/70" />
          </span>
        </div>
        <p className="bw-body-sm text-sheet-foreground/80">
          {t('Choose the song it belongs to. For a new song, add the song first: the file waits in Import chords and lyrics › From file.')}
        </p>
        <PillField
          label={t('Find a song')}
          hideLabel
          icon={<Search className="w-5 h-5" />}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('Find a song')}
          trailing={
            search ? (
              <button type="button" onClick={() => setSearch('')} aria-label={t('Clear search')} className="-m-2 p-2 shrink-0 text-sheet-foreground/70">
                <X className="w-4 h-4" />
              </button>
            ) : undefined
          }
        />
        {error && (
          <p role="alert" className="bw-body-sm text-destructive">
            {error}
          </p>
        )}
        <NoMatch read={!loadFailed && !!songs} when={!!songs?.length && matches.length === 0}>
          <p className="bw-body-sm text-sheet-foreground/75">{t('No songs match.')}</p>
        </NoMatch>
        {loadFailed ? (
          <div role="alert" className="flex flex-col gap-3 p-3 rounded-[16px] border-2 border-destructive">
            <p className="flex gap-3 items-start bw-body-md font-medium">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-destructive" aria-hidden />
              <span className="flex flex-col">
                <span>{t('Couldn’t load your songs')}</span>{' '}
                <span className="bw-body-sm font-normal text-sheet-foreground/80">{t('Check your connection and try again.')}</span>
              </span>
            </p>
            <PillButton variant="dark" size="sm" fullWidth={false} className="self-start" icon={<RefreshCw className="w-4 h-4" />} onClick={() => setLoadTry((n) => n + 1)}>
              {t('Try again')}
            </PillButton>
          </div>
        ) : songs == null ? (
          <SkeletonRows look="plain" label={t('Loading your songs')} />
        ) : matches.length === 0 ? (
          songs.length === 0 && <p className="bw-body-sm text-sheet-foreground/75">{t('No songs in the repertoire yet.')}</p>
        ) : (
          <ul className="@container grid grid-cols-1 @min-[600px]:grid-cols-2 gap-1 -mx-2" aria-label={t('Songs')}>
            {matches.slice(0, LIST_MAX).map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => void attach(s)}
                  className="w-full min-h-12 px-3 py-2 rounded-2xl text-left flex items-center gap-2 hover:bg-sheet-foreground/[0.06] active:bg-sheet-foreground/[0.12] disabled:opacity-60"
                >
                  <span className="flex-1 min-w-0 flex flex-col gap-1.5">
                    <span className={SONG_TITLE}>{s.title}</span>
                    <SongFactsRow on artist={s.artist} songKey={s.key} />
                    {s.chord_chart && <span className="bw-body-sm text-sheet-foreground/70">{t('Has a chord chart: it will be replaced')}</span>}
                  </span>
                  {busy === s.id && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                </button>
              </li>
            ))}
          </ul>
        )}
        <PillButton variant="ghost" size="sm" fullWidth={false} className="self-start text-sheet-foreground/80" onClick={discard}>
          {t('Discard the file')}
        </PillButton>
      </div>
    </BwSheet>
  );
};

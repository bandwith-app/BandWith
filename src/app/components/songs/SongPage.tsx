import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  CheckCircle2,
  Check,
  Edit3,
  FileMusic,
  FileText,
  Guitar,
  Link as LinkIcon,
  Lock,
  MessageSquare,
  Mic,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  Plus,
  StickyNote,
  Trash2,
  Youtube,
} from '@/app/components/icons';
import { IconButton, ScreenHeader } from '@/app/components/bw/Screen';
import { OptionsSheet, type SheetAction } from '@/app/components/bw/Sheets';
import { useCopyToBands } from './CopyToBandsSheet';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { useSystemBack } from '@/lib/backStack';
import { closeLyrics, openLyrics, useLyricsDoc } from '@/lib/lyrics';
import { asSongChart } from '@/lib/ireal';
import { hasInlineChords, normalizeLyrics, availableViews, type SongView } from '@/lib/songFormat';
import { togglePlay, usePlayer } from '@/lib/audioPlayer';
import { practiceSongOf } from '@/lib/practiceFollow';
import { getSongUsage, type Song } from '@/lib/services/songs';
import { useLyricsSize } from '@/app/components/ui/LyricsViewer';
import { SongBody, useSongViewPreference } from '@/app/components/ui/SongViews';
import { TransposeControl, TransposeProvider, useSongTranspose } from '@/app/components/ui/Transpose';
import { keyLabel } from '@/lib/ireal';
import { VoiceAssignmentScope } from '@/app/components/songs/WhoSingsWhat';
import { MyNotesBar, PersonalLayerScope } from '@/app/components/songs/PersonalLayer';
import { FromRehearsalStrip } from '@/app/components/songs/FromRehearsalStrip';
import { SongReadinessRow } from '@/app/components/songs/LiveReadiness';
import { openChordEditor } from '@/app/components/songs/ChordEditor';
import { SectionHead, SongFilesSheet, SongInfoSheet, SongLyricsSheet, SongNotesSheet, type SongSection } from '@/app/components/songs/SongSectionSheets';
import { LIVE_STEP_OF_CHECK, SongLiveSection, type LiveStep } from '@/app/components/songs/SongLiveSection';
import { openSuggestChange } from '@/lib/services/songSuggestions';
import { isStoredSongFile } from '@/lib/services/songFiles';
import { OPEN_SONG_SECTION, splitChordsLink } from '@/lib/songEdit';
import { openExternal } from '@/lib/nativeFiles';
import { SavedAudioRow } from '@/app/components/songs/SavedAudioRow';
import { useKeepAwake } from '@/lib/posture';
import { useLiveV2 } from '@/lib/liveV2';

/** Ask an open song page to show a section (the chord editor's "Add the lyrics"). */
export { OPEN_SONG_SECTION };

/**
 * Song editor redesign (12-15): the song page is the song's home. Adding a
 * song takes ten seconds (AddSongSheet); preparing it happens here, section
 * by section, each with its own pencil and sheet (one save model):
 *   Info (the header) · Lyrics & chords · Audio & files · Get ready for Live
 *   · Band notes · Just for you (only you see it).
 *
 * Part U · U2.4 the song page (designs a/16 phone, a/17 iPad detail, a/18
 * portrait slide-over, a/19 Duo right page). Tapping a song opens it, in
 * place of the row's hidden menu of up to 12 actions:
 *   header  artist · in N setlists, the title, chips key / BPM / meter / length / status
 *   tabs    Lyrics & chords · Chart · Audio · Band notes · My notes
 *   bottom  the lime Practice (the song full screen, its recording playing)
 *           and Options (edit or suggest a change, status, chords, delete).
 * Phones: a full-screen page. Tablets and the open Duo: the hub's detail
 * pane (tablet.css / duo-panes.css place `.bw-pane-detail`).
 */

export type SongPageTab = 'lyrics' | 'audio' | 'live' | 'band' | 'mine';

export interface SongPageProps {
  song: Song | null;
  isAdmin: boolean;
  /** The page sits in a hub's detail pane (tablet, open Duo) rather than over the screen. */
  pane: boolean;
  onClose: () => void;
  onPlay: (song: Song) => void;
  onOpenChart: (song: Song) => void;
  /** @deprecated the sections edit the song now; kept for callers still passing it. */
  onEdit?: (song: Song) => void;
  /** A section saved the song: the list shows the saved values. */
  onSaved?: (song: Song) => void;
  /** Open on a section's sheet or a Get-ready-for-Live step. */
  openAt?: { section?: SongSection | 'live'; step?: LiveStep } | null;
  onSuggestChange: (song: Song) => void;
  /** Ready / Learning / approve; resolves false when the status wasn't written (the song keeps its own). */
  onSetStatus: (song: Song, status: Song['status']) => Promise<boolean | void> | boolean | void;
  onDelete: (song: Song) => void;
  onOpenExternal: (song: Song) => void;
}

const formatLength = (s?: number) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : null);

export const SongPage: React.FC<SongPageProps> = (props) => {
  const { song, pane, onClose } = props;
  useSystemBack(!!song, () => {
    onClose();
    return true;
  });
  // Another song tapped in the list while the reader shows this one (Practice):
  // the reader sat over the new song's page, so the tap seemed to do nothing
  // (owner 12-18, iPad landscape). The tapped song shows at once; the
  // recording keeps playing in the mini player.
  const reader = useLyricsDoc();
  const shownId = React.useRef(song?.id ?? null);
  React.useEffect(() => {
    const was = shownId.current;
    shownId.current = song?.id ?? null;
    if (song && was && was !== song.id && reader?.songId && reader.songId !== song.id) closeLyrics();
  }, [song, reader]);
  return createPortal(
    <AnimatePresence>
      {song && (
        <motion.div
          key={song.id}
          initial={pane ? { x: '100%' } : { opacity: 0, y: 24 }}
          animate={pane ? { x: 0 } : { opacity: 1, y: 0 }}
          exit={pane ? { x: '100%' } : { opacity: 0, y: 24 }}
          transition={pane ? { type: 'tween', duration: 0.3, ease: 'easeOut' } : { type: 'spring', damping: 32, stiffness: 340 }}
          className="bw-pane-detail bw-song-page fixed inset-0 z-[72] bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden"
          style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
          role="dialog"
          aria-label={song.title}
          data-testid="song-page"
        >
          <SongPageBody {...props} song={song} />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};

const SongPageBody: React.FC<SongPageProps & { song: Song }> = ({
  song,
  isAdmin,
  pane,
  onClose,
  onPlay,
  onOpenChart,
  onSuggestChange,
  onSetStatus,
  onDelete,
  onOpenExternal,
  onSaved,
  openAt,
}) => {
  const t = useT();
  const player = usePlayer();
  // Practising the song, hands on the instrument: the screen stays on while
  // its page is open, whatever the tab (owner, 12-11), and may sleep once closed.
  const [tab, setTab] = React.useState<SongPageTab>('lyrics');
  useKeepAwake(true);
  const { size } = useLyricsSize();
  const [optionsOpen, setOptionsOpen] = React.useState(false);
  /** The section sheet open (admins), and the Live step brought into view. */
  const [editing, setEditing] = React.useState<SongSection | null>(null);
  /** A sheet closes only itself: a late save never closes the section opened since (Codex re-audit 12-18, #8). */
  const closeSheet = (section: SongSection) => () => setEditing((open) => (open === section ? null : open));
  const [liveFocus, setLiveFocus] = React.useState<LiveStep | null>(null);
  // The page shows what a section just saved, before the list catches up.
  const [local, setLocal] = React.useState<Song>(song);
  React.useEffect(() => setLocal(song), [song]);
  const current = local.id === song.id ? local : song;
  const saved = (s: Song) => {
    setLocal(s);
    onSaved?.(s);
  };

  // "In 3 setlists": read when the page opens (the list doesn't carry it).
  const [setlists, setSetlists] = React.useState<string[] | null>(null);
  React.useEffect(() => {
    let live = true;
    setSetlists(null);
    void (async () => {
      try {
        const u = await getSongUsage(song.id);
        if (live) setSetlists(u ? u.setlists : null);
      } catch {
        /* the overline just leaves the count out */
      }
    })();
    return () => {
      live = false;
    };
  }, [song.id]);

  const lyrics = normalizeLyrics(current.lyrics);
  const chart = asSongChart(current.chord_chart);
  const content = React.useMemo(() => ({ lyrics, chart }), [lyrics, chart]);
  const views = availableViews(content);
  const hasChords = !!chart || hasInlineChords(current.lyrics);
  const hasStructure = views.includes('structure');
  const isThisTrack = player.track?.id === song.id;
  const playing = isThisTrack && player.status === 'playing';

  // Lyrics & chords: the person's own pick between words, chords and the chart.
  const [preferred, setPreferred] = useSongViewPreference();
  const [chartView, setChartView] = React.useState(false);
  const wordsView: SongView = preferred === 'lyrics' || !hasChords ? 'lyrics' : 'chords';
  const shownView: SongView = chartView && hasStructure ? 'structure' : wordsView;
  const [semitones, setSemitones] = useSongTranspose(song.id);
  const songKey = current.key || keyLabel(chart?.key) || null;
  // Live-ready songs (§4): with the new Live (bar 1, the lit chord and the tempo map are its own).
  const liveV2 = useLiveV2(song.band_id);

  const tabs: { key: SongPageTab; label: string }[] = [
    { key: 'lyrics', label: hasChords ? t('Lyrics & chords') : t('Lyrics') },
    { key: 'audio', label: t('Audio & files') },
    // Every band plays Live (time signature, count-in); the steps on the recording come with the new Live.
    { key: 'live', label: t('Get ready for Live') },
    { key: 'band', label: t('Band notes') },
    { key: 'mine', label: t('Just for you') },
  ];
  React.useEffect(() => {
    setTab('lyrics');
    setEditing(null);
    setLiveFocus(null);
    setChartView(false);
  }, [song.id]);

  /** Opens a section: its sheet for admins, the Live step for everyone. */
  const openSection = React.useCallback(
    (section?: SongSection | 'live', step?: LiveStep) => {
      if (section === 'live' || step) {
        setTab('live');
        setLiveFocus(step ?? null);
        return;
      }
      if (!section) return;
      setTab(section === 'files' ? 'audio' : section === 'notes' ? 'band' : section === 'lyrics' ? 'lyrics' : tab);
      if (isAdmin) setEditing(section);
    },
    [isAdmin, tab],
  );
  React.useEffect(() => {
    if (openAt) openSection(openAt.section, openAt.step);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when asked
  }, [openAt]);
  // The chord editor's "Add the lyrics first" and other deep links.
  React.useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ id?: string; section?: SongSection | 'live'; step?: LiveStep }>).detail;
      if (d?.id !== song.id) return;
      e.preventDefault();
      openSection(d.section, d.step);
    };
    window.addEventListener(OPEN_SONG_SECTION, on);
    return () => window.removeEventListener(OPEN_SONG_SECTION, on);
  }, [song.id, openSection]);

  const mine = React.useMemo(() => ({ id: song.id, band_id: song.band_id, title: current.title, lyrics }), [song.id, song.band_id, current.title, lyrics]);
  const statusLabel = current.status === 'ready' ? t('Ready') : current.status === 'learning' ? t('Learning') : t('Suggested');
  const chips = [
    songKey,
    current.bpm ? `${current.bpm} BPM` : null,
    current.time_signature || chart?.time || null,
    formatLength(current.duration_seconds),
  ].filter(Boolean) as string[];
  const overline = [
    current.artist || t('Unknown artist'),
    setlists && setlists.length > 0
      ? setlists.length === 1
        ? t('In 1 setlist')
        : t('In {count} setlists', { count: setlists.length })
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  /* Practice: the song full screen in the reader, its recording playing when it has one. */
  const practice = () => {
    // Its recording, not another file of it still in the player (replaced since it was loaded).
    if (current.audio_url && !(isThisTrack && (player.ref ?? current.audio_url) === current.audio_url)) onPlay(current);
    openLyrics({
      songId: song.id,
      bandId: song.band_id,
      title: current.title,
      artist: current.artist,
      songKey: current.key,
      lyrics: current.lyrics || '',
      chart,
      view: shownView,
      notes: current.notes,
      // Follow the tempo: the line and the chord follow the recording, or the song's BPM.
      practice: practiceSongOf(current),
    });
  };

  const tellAdmin = (note: string) =>
    openSuggestChange({ id: song.id, band_id: song.band_id, title: current.title, artist: current.artist, lyrics: current.lyrics, notes: current.notes, key: current.key, bpm: current.bpm, duration_seconds: current.duration_seconds, start: 'note', note });

  // Copy to my bands (case 55): an admin of another band too.
  const copyTo = useCopyToBands(current, isAdmin);
  // Options: the status, the outside link and Delete. Editing sits on each section (pencils).
  const actions: SheetAction[] = [
    ...(!isAdmin ? [{ key: 'suggest', label: t('Suggest a change'), icon: <MessageSquare />, onSelect: () => onSuggestChange(current) }] : []),
    ...(isAdmin && current.status !== 'ready'
      ? [{ key: 'ready', label: t('Mark as ready'), icon: <CheckCircle2 />, onSelect: () => onSetStatus(current, 'ready') }]
      : []),
    ...(isAdmin && current.status !== 'learning'
      ? [{ key: 'learning', label: current.status === 'suggested' ? t('Approve · learning') : t('Back to learning'), icon: <Music2 />, onSelect: () => onSetStatus(current, 'learning') }]
      : []),
    { key: 'ug', label: t('Open in Ultimate Guitar'), icon: <Guitar />, onSelect: () => onOpenExternal(current) },
    ...copyTo.actions,
    ...(isAdmin
      ? [{ key: 'delete', label: t('Delete'), hint: t('You can undo for 10 seconds'), icon: <Trash2 />, danger: true, onSelect: () => onDelete(current) }]
      : []),
  ];

  const bandNotes = splitChordsLink(current.notes);
  const firstBandNote = bandNotes.notes.split('\n').find((l) => l.trim());
  const edit = (section: SongSection) => (isAdmin ? () => setEditing(section) : undefined);

  return (
    <PersonalLayerScope song={mine}>
      {/* The head (title, chips, tabs): in the Duo's Laptop pose it holds the
          Display and stays, and the tab's content scrolls on the Deck under
          it, so no line rests across the fold (index.css). */}
      <div className="bw-song-head shrink-0">
      <ScreenHeader pane={pane} onBack={onClose} backLabel={t('Back')} overline={overline} title={current.title} titleSize="h1" />
      <div className="bw-song-head-tabs px-4 flex flex-col gap-4 w-full">
        <div className="flex items-start gap-2">
          <ul className="flex flex-wrap gap-2 flex-1 min-w-0" aria-label={t('Song details')}>
            {chips.map((c) => (
              // The key keeps its case: "Bb" and "F#m" in capitals read as "BB" and a major "F#M".
              <li key={c} className={cn('min-h-9 px-3 rounded-full bg-card text-card-foreground bw-label-sm flex items-center', c === songKey && 'normal-case')}>
                {c}
              </li>
            ))}
            <li className="min-h-9 px-3 rounded-full bg-card text-card-foreground bw-label-sm flex items-center gap-1.5">
              {current.status === 'ready' && <Check className="w-3.5 h-3.5" aria-hidden />}
              {statusLabel}
            </li>
          </ul>
          {isAdmin ? (
            <IconButton label={t('Edit song info')} icon={<Edit3 />} variant="outline" size="sm" onClick={() => setEditing('info')} data-section-edit="info" />
          ) : (
            <PillButton size="sm" variant="outline" fullWidth={false} icon={<MessageSquare className="w-4 h-4" />} onClick={() => onSuggestChange(current)}>
              {t('Suggest a change')}
            </PillButton>
          )}
        </div>
        {/* Live-ready songs (§4): what Live needs to follow it; each warning opens its step. */}
        {liveV2 && (
          <SongReadinessRow
            song={current}
            isAdmin={isAdmin}
            onFix={(key) => {
              const step = LIVE_STEP_OF_CHECK[key];
              if (step === 'lyrics') openSection('lyrics');
              else openSection('live', step);
            }}
            onTellAdmin={tellAdmin}
          />
        )}
        <div role="tablist" aria-label={t('Song')} className="flex gap-1 overflow-x-auto scrollbar-hide -mx-4 px-4 border-b border-border">
          {tabs.map((x) => (
            <button
              key={x.key}
              type="button"
              role="tab"
              aria-selected={tab === x.key}
              onClick={() => setTab(x.key)}
              className={cn(
                'shrink-0 min-h-11 px-3 flex items-center gap-1.5 border-b-2 font-mono uppercase text-[12px] tracking-[0.06em] whitespace-nowrap',
                tab === x.key ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground',
              )}
            >
              {tab === x.key && <Check className="w-3.5 h-3.5" aria-hidden />}
              {x.label}
            </button>
          ))}
        </div>
      </div>
      </div>

      <div className="flex-1 px-4 pt-4 pb-6 w-full" role="tabpanel" aria-label={tabs.find((x) => x.key === tab)?.label}>
        {tab === 'lyrics' && (
          <div className="flex flex-col gap-4">
            {firstBandNote && (
              <button
                type="button"
                onClick={() => setTab('band')}
                className="flex items-start gap-3 rounded-[20px] bg-card text-card-foreground px-4 py-3 text-left"
              >
                <StickyNote className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
                <span className="bw-body-md line-clamp-2 [overflow-wrap:anywhere]">{firstBandNote}</span>
              </button>
            )}
            {(hasChords || hasStructure || isAdmin) && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                {(hasChords || hasStructure) && (lyrics || '').trim() ? (
                  <div role="group" aria-label={t('Song view')} className="flex items-center gap-1">
                    {(['lyrics', 'chords', ...(hasStructure ? (['structure'] as const) : [])] as const)
                      .filter((v) => v !== 'chords' || hasChords)
                      .map((v) => {
                        const on = v === 'structure' ? shownView === 'structure' : !chartView && wordsView === v;
                        return (
                          <button
                            key={v}
                            type="button"
                            aria-pressed={on}
                            onClick={() => {
                              if (v === 'structure') setChartView(true);
                              else {
                                setChartView(false);
                                setPreferred(v);
                              }
                            }}
                            className={cn('min-h-9 px-3 rounded-full bw-label-sm', on ? 'bg-surface-inverse text-surface-inverse-foreground' : 'text-muted-foreground')}
                          >
                            {v === 'lyrics' ? t('Lyrics') : v === 'chords' ? t('Lyrics & chords') : t('Chart')}
                          </button>
                        );
                      })}
                  </div>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  {shownView !== 'lyrics' && hasChords && <TransposeControl semitones={semitones} onChange={setSemitones} songKey={songKey} />}
                  {/* The chord editor: tap a word, pick its chord (it used to sit in Options as Edit chords). */}
                  {isAdmin && (lyrics || '').trim() && (
                    <IconButton label={t('Place chords')} icon={<Music2 />} variant="outline" size="sm" onClick={() => openChordEditor(song.id)} />
                  )}
                  {isAdmin && <IconButton label={t('Edit lyrics & chords')} icon={<Edit3 />} variant="outline" size="sm" onClick={() => setEditing('lyrics')} data-section-edit="lyrics" />}
                </div>
              </div>
            )}
            <TransposeProvider semitones={semitones} songKey={songKey}>
              <VoiceAssignmentScope songId={song.id} songTitle={current.title} lyrics={lyrics}>
                <SongBody song={content} view={shownView} size={size} className="w-full flex flex-col gap-8" />
              </VoiceAssignmentScope>
            </TransposeProvider>
            {/* No words yet: the way to add them (admins) or to send them in (members). */}
            {!(lyrics || '').trim() && !chart && (
              isAdmin ? (
                <PillButton variant="outline" fullWidth={false} icon={<Plus className="w-[18px] h-[18px]" />} onClick={() => setEditing('lyrics')}>
                  {t('Add lyrics & chords')}
                </PillButton>
              ) : (
                <PillButton variant="outline" fullWidth={false} icon={<MessageSquare className="w-[18px] h-[18px]" />} onClick={() => onSuggestChange(current)}>
                  {t('Suggest the lyrics')}
                </PillButton>
              )
            )}
          </div>
        )}

        {tab === 'audio' && (
          <div className="flex flex-col gap-3">
            <SectionHead title={t('Audio & files')} onEdit={edit('files')} editLabel={t('Edit audio & files')} section="files" />
            {/* Recording: play it, or add one (admins). */}
            {current.audio_url || current.spotify_id || current.youtube_url ? (
              <>
                <PillButton
                  variant="outline"
                  icon={playing ? <Pause className="w-[18px] h-[18px]" /> : current.audio_url ? <Play className="w-[18px] h-[18px]" /> : <ArrowUpRight className="w-[18px] h-[18px]" />}
                  onClick={() => (isThisTrack && player.status !== 'error' ? togglePlay() : onPlay(current))}
                >
                  {playing ? t('Pause') : current.audio_url ? t('Play the recording') : current.spotify_id ? t('Open in Spotify') : t('Open in YouTube')}
                </PillButton>
                <p className="bw-body-sm text-muted-foreground">
                  {current.audio_url ? t('It keeps playing in the mini player while you read the lyrics.') : t('It opens outside the app.')}
                </p>
                {current.audio_url && isStoredSongFile(current.audio_url) && <SavedAudioRow key={current.audio_url} audioUrl={current.audio_url} />}
              </>
            ) : null}
            <ul className="flex flex-col gap-2" aria-label={t('Audio & files')}>
              <FileRow icon={<Mic className="w-5 h-5" />} label={t('Recording')} value={current.audio_url ? (isStoredSongFile(current.audio_url) ? t('Uploaded') : t('Link')) : null} onAdd={edit('files')} addLabel={t('Add a recording')} />
              <FileRow
                icon={<FileMusic className="w-5 h-5" />}
                label={t('Chart / sheet music')}
                value={current.chart_url ? (isStoredSongFile(current.chart_url) ? t('Uploaded') : t('Link')) : null}
                onOpen={current.chart_url ? () => onOpenChart(current) : undefined}
                openLabel={t('Open chart')}
                onAdd={edit('files')}
                addLabel={t('Add a chart')}
              />
              <FileRow icon={<Youtube className="w-5 h-5" />} label={t('YouTube video')} value={current.youtube_url ? t('Link') : null} onOpen={current.youtube_url ? () => void openExternal(current.youtube_url!) : undefined} openLabel={t('Open in YouTube')} onAdd={edit('files')} addLabel={t('Add a YouTube link')} />
              <FileRow icon={<Music2 className="w-5 h-5" />} label={t('Spotify')} value={current.spotify_id ? t('Link') : null} onOpen={current.spotify_id ? () => void openExternal(`https://open.spotify.com/track/${encodeURIComponent(current.spotify_id!)}`) : undefined} openLabel={t('Open in Spotify')} onAdd={edit('files')} addLabel={t('Add a Spotify link')} />
              <FileRow icon={<LinkIcon className="w-5 h-5" />} label={t('Chords link')} value={bandNotes.chordsUrl ? t('Link') : null} onOpen={bandNotes.chordsUrl ? () => void openExternal(bandNotes.chordsUrl) : undefined} openLabel={t('Open the chords link')} onAdd={edit('files')} addLabel={t('Add a chords link')} />
            </ul>
          </div>
        )}

        {tab === 'live' && (
          <SongLiveSection song={current} isAdmin={isAdmin} onOpenFiles={() => setEditing('files')} onSaved={saved} focus={liveFocus} onTellAdmin={tellAdmin} v2={liveV2} />
        )}

        {tab === 'band' && (
          <div className="flex flex-col gap-4">
            <SectionHead title={t('Band notes')} onEdit={edit('notes')} editLabel={t('Edit band notes')} section="notes" />
            <FromRehearsalStrip songId={song.id} bandId={song.band_id} title={current.title} lyrics={current.lyrics} onSaved={(patch) => saved({ ...current, ...patch })} />
            {bandNotes.notes ? (
              <p className="rounded-[20px] bg-card text-card-foreground px-4 py-3 bw-body-md whitespace-pre-wrap [overflow-wrap:anywhere]">{bandNotes.notes}</p>
            ) : (
              <p className="bw-body-md text-muted-foreground">{t('No band notes on this song yet.')}</p>
            )}
          </div>
        )}

        {tab === 'mine' && (
          <div className="flex flex-col gap-4" data-testid="just-for-you">
            {/* Never confused with the band's data: its own label and look. */}
            <p className="self-start inline-flex items-center gap-1.5 min-h-8 px-3 rounded-full border border-dashed border-foreground/40 bw-label-sm">
              <Lock className="w-3.5 h-3.5" aria-hidden />
              {t('Only you see this')}
            </p>
            {hasChords && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[20px] border border-dashed border-foreground/25 px-4 py-3">
                <span className="flex flex-col min-w-0">
                  <span className="bw-label-md">{t('My key')}</span>
                  <span className="bw-body-sm text-muted-foreground">{t('Moves the chords on your screen only.')}</span>
                </span>
                <TransposeControl semitones={semitones} onChange={setSemitones} songKey={songKey} />
              </div>
            )}
            <p className="bw-body-md text-muted-foreground">{t('Your notes and files. Add a note to the song, or hold a line of the lyrics to note it there. When the band says who sings what, your part is highlighted.')}</p>
            <MyNotesBar />
          </div>
        )}
      </div>

      <div className="bw-sticky-cta sticky bottom-0 px-4 pt-3 bg-background flex items-center gap-3" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
        <PillButton className="flex-1" icon={<Play className="w-[18px] h-[18px]" />} onClick={practice}>
          <span className="flex flex-col items-start leading-tight">
            <span>{t('Practice')}</span>
            <span className="bw-label-xs opacity-80 font-mono normal-case">
              {current.bpm ? t('Full screen · {bpm} BPM', { bpm: current.bpm }) : t('Full screen')}
            </span>
          </span>
        </PillButton>
        <IconButton label={t('Options')} icon={<MoreHorizontal />} variant="outline" onClick={() => setOptionsOpen(true)} aria-haspopup="dialog" />
      </div>
      <OptionsSheet
        open={optionsOpen}
        onClose={() => setOptionsOpen(false)}
        title={current.title}
        actions={actions}
        zIndex={110}
      />
      {copyTo.sheet}
      {isAdmin && (
        <>
          <SongInfoSheet song={current} open={editing === 'info'} onClose={closeSheet('info')} onSaved={saved} onSetStatus={onSetStatus} />
          <SongLyricsSheet song={current} open={editing === 'lyrics'} onClose={closeSheet('lyrics')} onSaved={saved} />
          <SongFilesSheet song={current} open={editing === 'files'} onClose={closeSheet('files')} onSaved={saved} />
          <SongNotesSheet song={current} open={editing === 'notes'} onClose={closeSheet('notes')} onSaved={saved} />
        </>
      )}
    </PersonalLayerScope>
  );
};

/** One line of Audio & files: what is there (open it), or a tappable empty slot (admins). */
const FileRow: React.FC<{
  icon: React.ReactNode;
  label: string;
  value: string | null;
  onOpen?: () => void;
  openLabel?: string;
  onAdd?: () => void;
  addLabel: string;
}> = ({ icon, label, value, onOpen, openLabel, onAdd, addLabel }) => {
  if (!value && !onAdd) return null;
  return (
    <li>
      {value ? (
        <div className="min-h-14 flex items-center gap-3 px-4 py-2 rounded-[16px] bg-card text-card-foreground">
          <span className="shrink-0 flex">{icon}</span>
          <span className="flex flex-col flex-1 min-w-0">
            <span className="bw-label-md truncate">{label}</span>
            <span className="bw-body-sm text-muted-foreground truncate">{value}</span>
          </span>
          {onOpen && (
            <PillButton size="sm" variant="outline" fullWidth={false} icon={<FileText className="w-4 h-4" />} onClick={onOpen} aria-label={openLabel}>
              {openLabel}
            </PillButton>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={onAdd}
          data-empty-slot
          className="w-full min-h-14 flex items-center gap-3 px-4 py-2 rounded-[16px] border-[1.5px] border-dashed border-foreground/25 text-left active:scale-[0.99] transition-transform"
        >
          <span className="shrink-0 flex text-muted-foreground">{icon}</span>
          <span className="bw-label-md flex items-center gap-1 flex-1 min-w-0">
            <Plus className="w-4 h-4 shrink-0" aria-hidden />
            <span className="truncate">{addLabel}</span>
          </span>
        </button>
      )}
    </li>
  );
};

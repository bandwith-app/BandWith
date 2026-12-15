import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  CheckCircle2,
  Check,
  Edit3,
  FileText,
  Guitar,
  MessageSquare,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  StickyNote,
  Trash2,
} from '@/app/components/icons';
import { IconButton, ScreenHeader } from '@/app/components/bw/Screen';
import { OptionsSheet, type SheetAction } from '@/app/components/bw/Sheets';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { useSystemBack } from '@/lib/backStack';
import { openLyrics } from '@/lib/lyrics';
import { asSongChart } from '@/lib/ireal';
import { hasInlineChords, normalizeLyrics, availableViews, type SongView } from '@/lib/songFormat';
import { togglePlay, usePlayer } from '@/lib/audioPlayer';
import { getSongUsage, type Song } from '@/lib/services/songs';
import { useLyricsSize } from '@/app/components/ui/LyricsViewer';
import { SongBody, useSongViewPreference } from '@/app/components/ui/SongViews';
import { TransposeControl, TransposeProvider, useSongTranspose } from '@/app/components/ui/Transpose';
import { keyLabel } from '@/lib/ireal';
import { VoiceAssignmentScope } from '@/app/components/songs/WhoSingsWhat';
import { MyNotesBar, PersonalLayerScope } from '@/app/components/songs/PersonalLayer';
import { FromRehearsalStrip } from '@/app/components/songs/FromRehearsalStrip';
import { openChordEditor } from '@/app/components/songs/ChordEditor';
import { SongReadinessRow } from '@/app/components/songs/LiveReadiness';
import { SavedAudioRow } from '@/app/components/songs/SavedAudioRow';
import { useKeepAwake } from '@/lib/posture';
import { useLiveV2 } from '@/lib/liveV2';

/**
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

export type SongPageTab = 'lyrics' | 'chart' | 'audio' | 'band' | 'mine';

export interface SongPageProps {
  song: Song | null;
  isAdmin: boolean;
  /** The page sits in a hub's detail pane (tablet, open Duo) rather than over the screen. */
  pane: boolean;
  onClose: () => void;
  onPlay: (song: Song) => void;
  onOpenChart: (song: Song) => void;
  onEdit: (song: Song) => void;
  onSuggestChange: (song: Song) => void;
  onSetStatus: (song: Song, status: Song['status']) => void;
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
  onEdit,
  onSuggestChange,
  onSetStatus,
  onDelete,
  onOpenExternal,
}) => {
  const t = useT();
  const player = usePlayer();
  // Practising the song, hands on the instrument: the screen stays on while
  // its page is open, whatever the tab (owner, 12-11), and may sleep once closed.
  const [tab, setTab] = React.useState<SongPageTab>('lyrics');
  useKeepAwake(true);
  const { size } = useLyricsSize();
  const [optionsOpen, setOptionsOpen] = React.useState(false);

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

  const lyrics = normalizeLyrics(song.lyrics);
  const chart = asSongChart(song.chord_chart);
  const content = React.useMemo(() => ({ lyrics, chart }), [lyrics, chart]);
  const views = availableViews(content);
  const hasChords = !!chart || hasInlineChords(song.lyrics);
  const hasStructure = views.includes('structure');
  const canPlay = !!(song.audio_url || song.spotify_id || song.youtube_url);
  const isThisTrack = player.track?.id === song.id;
  const playing = isThisTrack && player.status === 'playing';

  // Lyrics & chords: the person's own pick between words and chords.
  const [preferred, setPreferred] = useSongViewPreference();
  const wordsView: SongView = preferred === 'lyrics' || !hasChords ? 'lyrics' : 'chords';
  const [semitones, setSemitones] = useSongTranspose(song.id);
  const songKey = song.key || keyLabel(chart?.key) || null;
  // Live-ready songs (§4): with the new Live (bar 1, the lit chord and the tempo map are its own).
  const liveV2 = useLiveV2(song.band_id);

  const tabs: { key: SongPageTab; label: string }[] = [
    { key: 'lyrics', label: hasChords ? t('Lyrics & chords') : t('Lyrics') },
    ...(hasStructure || song.chart_url ? [{ key: 'chart' as const, label: t('Chart') }] : []),
    ...(canPlay ? [{ key: 'audio' as const, label: t('Audio') }] : []),
    { key: 'band', label: t('Band notes') },
    { key: 'mine', label: t('My notes') },
  ];
  React.useEffect(() => setTab('lyrics'), [song.id]);

  const mine = React.useMemo(() => ({ id: song.id, band_id: song.band_id, title: song.title, lyrics }), [song.id, song.band_id, song.title, lyrics]);
  const statusLabel = song.status === 'ready' ? t('Ready') : song.status === 'learning' ? t('Learning') : t('Suggested');
  const chips = [
    songKey,
    song.bpm ? `${song.bpm} BPM` : null,
    song.time_signature || chart?.time || null,
    formatLength(song.duration_seconds),
  ].filter(Boolean) as string[];
  const overline = [
    song.artist || t('Unknown artist'),
    setlists && setlists.length > 0
      ? setlists.length === 1
        ? t('In 1 setlist')
        : t('In {count} setlists', { count: setlists.length })
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  /* Practice: for now the song full screen in the reader (Part P brings the
     click and the loop), with its recording playing when it has one. */
  const practice = () => {
    if (song.audio_url && !isThisTrack) onPlay(song);
    openLyrics({
      songId: song.id,
      bandId: song.band_id,
      title: song.title,
      artist: song.artist,
      songKey: song.key,
      lyrics: song.lyrics || '',
      chart,
      view: tab === 'chart' ? 'structure' : wordsView,
      notes: song.notes,
    });
  };

  const actions: SheetAction[] = [
    isAdmin
      ? { key: 'edit', label: t('Edit'), icon: <Edit3 />, onSelect: () => onEdit(song) }
      : { key: 'suggest', label: t('Suggest a change'), icon: <MessageSquare />, onSelect: () => onSuggestChange(song) },
    ...(isAdmin && song.lyrics?.trim()
      ? [{ key: 'chords', label: t('Edit chords'), icon: <Music2 />, onSelect: () => openChordEditor(song.id) }]
      : []),
    ...(isAdmin && song.status !== 'ready'
      ? [{ key: 'ready', label: t('Mark as ready'), icon: <CheckCircle2 />, onSelect: () => onSetStatus(song, 'ready') }]
      : []),
    ...(isAdmin && song.status !== 'learning'
      ? [{ key: 'learning', label: song.status === 'suggested' ? t('Approve · learning') : t('Back to learning'), icon: <Music2 />, onSelect: () => onSetStatus(song, 'learning') }]
      : []),
    { key: 'ug', label: t('Open in Ultimate Guitar'), icon: <Guitar />, onSelect: () => onOpenExternal(song) },
    ...(isAdmin
      ? [{ key: 'delete', label: t('Delete'), hint: t('You can undo for 10 seconds'), icon: <Trash2 />, danger: true, onSelect: () => onDelete(song) }]
      : []),
  ];

  const firstBandNote = song.notes?.trim().split('\n').find((l) => l.trim());

  return (
    <PersonalLayerScope song={mine}>
      {/* The head (title, chips, tabs): in the Duo's Laptop pose it holds the
          Display and stays, and the tab's content scrolls on the Deck under
          it, so no line rests across the fold (index.css). */}
      <div className="bw-song-head shrink-0">
      <ScreenHeader pane={pane} onBack={onClose} backLabel={t('Back')} overline={overline} title={song.title} titleSize="h1" />
      <div className="bw-song-head-tabs px-4 flex flex-col gap-4 w-full">
        <ul className="flex flex-wrap gap-2" aria-label={t('Song details')}>
          {chips.map((c) => (
            // The key keeps its case: "Bb" and "F#m" in capitals read as "BB" and a major "F#M".
            <li key={c} className={cn('min-h-9 px-3 rounded-full bg-card text-card-foreground bw-label-sm flex items-center', c === songKey && 'normal-case')}>
              {c}
            </li>
          ))}
          <li className="min-h-9 px-3 rounded-full bg-card text-card-foreground bw-label-sm flex items-center gap-1.5">
            {song.status === 'ready' && <Check className="w-3.5 h-3.5" aria-hidden />}
            {statusLabel}
          </li>
        </ul>
        {/* Live-ready songs (§4): what Live needs to follow it; fixes for admins (D5). */}
        {liveV2 && <SongReadinessRow song={song} isAdmin={isAdmin} onEdit={() => onEdit(song)} />}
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
            {hasChords && (lyrics || '').trim() && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div role="group" aria-label={t('Song view')} className="flex items-center gap-1">
                  {(['lyrics', 'chords'] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={wordsView === v}
                      onClick={() => setPreferred(v)}
                      className={cn('min-h-9 px-3 rounded-full bw-label-sm', wordsView === v ? 'bg-surface-inverse text-surface-inverse-foreground' : 'text-muted-foreground')}
                    >
                      {v === 'lyrics' ? t('Lyrics') : t('Lyrics & chords')}
                    </button>
                  ))}
                </div>
                {wordsView === 'chords' && <TransposeControl semitones={semitones} onChange={setSemitones} songKey={songKey} />}
              </div>
            )}
            <TransposeProvider semitones={semitones} songKey={songKey}>
              <VoiceAssignmentScope songId={song.id} songTitle={song.title} lyrics={lyrics}>
                <SongBody song={content} view={wordsView} size={size} className="w-full flex flex-col gap-8" />
              </VoiceAssignmentScope>
            </TransposeProvider>
            {/* No words yet: the way to add them (admins) or to send them in (members). */}
            {!(lyrics || '').trim() && !chart && (
              isAdmin ? (
                <PillButton variant="outline" fullWidth={false} icon={<Edit3 className="w-[18px] h-[18px]" />} onClick={() => onEdit(song)}>
                  {t('Add lyrics & chords')}
                </PillButton>
              ) : (
                <PillButton variant="outline" fullWidth={false} icon={<MessageSquare className="w-[18px] h-[18px]" />} onClick={() => onSuggestChange(song)}>
                  {t('Suggest the lyrics')}
                </PillButton>
              )
            )}
          </div>
        )}

        {tab === 'chart' && (
          <div className="flex flex-col gap-4">
            {song.chart_url && (
              <PillButton variant="outline" icon={<FileText className="w-[18px] h-[18px]" />} onClick={() => onOpenChart(song)}>
                {t('Open chart')}
              </PillButton>
            )}
            {/* The same key as Lyrics & chords (one setting per song), movable here too. */}
            {hasStructure && (
              <div className="flex justify-end">
                <TransposeControl semitones={semitones} onChange={setSemitones} songKey={songKey} />
              </div>
            )}
            {hasStructure && (
              <TransposeProvider semitones={semitones} songKey={songKey}>
                <SongBody song={content} view="structure" size={size} />
              </TransposeProvider>
            )}
          </div>
        )}

        {tab === 'audio' && (
          <div className="flex flex-col gap-3">
            <PillButton
              variant="outline"
              icon={playing ? <Pause className="w-[18px] h-[18px]" /> : song.audio_url ? <Play className="w-[18px] h-[18px]" /> : <ArrowUpRight className="w-[18px] h-[18px]" />}
              onClick={() => (isThisTrack ? togglePlay() : onPlay(song))}
            >
              {playing ? t('Pause') : song.audio_url ? t('Play the recording') : song.spotify_id ? t('Open in Spotify') : t('Open in YouTube')}
            </PillButton>
            <p className="bw-body-sm text-muted-foreground">
              {song.audio_url ? t('It keeps playing in the mini player while you read the lyrics.') : t('It opens outside the app.')}
            </p>
            {song.audio_url && <SavedAudioRow key={song.audio_url} audioUrl={song.audio_url} />}
          </div>
        )}

        {tab === 'band' && (
          <div className="flex flex-col gap-4">
            <FromRehearsalStrip songId={song.id} bandId={song.band_id} title={song.title} lyrics={song.lyrics} />
            {song.notes?.trim() ? (
              <p className="rounded-[20px] bg-card text-card-foreground px-4 py-3 bw-body-md whitespace-pre-wrap [overflow-wrap:anywhere]">{song.notes.trim()}</p>
            ) : (
              <p className="bw-body-md text-muted-foreground">{t('No band notes on this song yet.')}</p>
            )}
          </div>
        )}

        {tab === 'mine' && (
          <div className="flex flex-col gap-3">
            <p className="bw-body-md text-muted-foreground">{t('Only you see your notes and files. Add a note to the song, or hold a line of the lyrics to note it there.')}</p>
            <MyNotesBar />
          </div>
        )}
      </div>

      <div className="bw-sticky-cta sticky bottom-0 px-4 pt-3 bg-background flex items-center gap-3" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
        <PillButton className="flex-1" icon={<Play className="w-[18px] h-[18px]" />} onClick={practice}>
          <span className="flex flex-col items-start leading-tight">
            <span>{t('Practice')}</span>
            <span className="bw-label-xs opacity-80 font-mono normal-case">
              {song.bpm ? t('Full screen · {bpm} BPM', { bpm: song.bpm }) : t('Full screen')}
            </span>
          </span>
        </PillButton>
        <IconButton label={t('Options')} icon={<MoreHorizontal />} variant="outline" onClick={() => setOptionsOpen(true)} aria-haspopup="dialog" />
      </div>
      <OptionsSheet
        open={optionsOpen}
        onClose={() => setOptionsOpen(false)}
        title={song.title}
        actions={actions}
        zIndex={110}
      />
    </PersonalLayerScope>
  );
};

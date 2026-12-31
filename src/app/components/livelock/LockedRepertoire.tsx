/**
 * The band's repertoire while BandWith is locked: to read and to play, nothing else. A screen of its own, so
 * nothing that edits, shares, or is the person's own can turn up in it: no pencil, no personal notes, no files,
 * no "My songs", no suggestions. What is added here is added on purpose.
 */
import React from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ChevronRight, Lock, Minus, Play, Plus, Search, Square } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { songRow, SongFactsRow, SongWords, LearningCard } from '@/app/components/strong/SongRows';
import { EmptyState, NoMatch, SkeletonRows } from '@/app/components/ui/EmptyState';
import { SongBody, SongViewTabs, useSongViewsPreference } from '@/app/components/ui/SongViews';
import { useLyricsSize } from '@/app/components/ui/LyricsViewer';
import { cn } from '@/app/components/ui/utils';
import { OWN_ARROWS, pedalStep } from '@/lib/swipeNav';
import { useMediaQuery } from '@/app/hooks/useMediaQuery';
import { playTrack, stopPlayer, usePlayer } from '@/lib/audioPlayer';
import { useKeepAwake, usePosture } from '@/lib/posture';
import { useSystemBack } from '@/lib/backStack';
import { backToLive, holdRepertoire, useLiveLock, type LivePlace } from '@/lib/liveLock';
import { onQuietChange, soundNow } from '@/lib/liveMode';
import { normalizeLyrics, resolveView } from '@/lib/songFormat';
import { asSongChart, songKeyOf } from '@/lib/ireal';
import { playedKeyOf, setShift } from '@/lib/songPage/setKeys';
import { transposeKey } from '@/lib/transpose';
import { TransposeProvider, useKeyInSet } from '@/app/components/ui/Transpose';
import { songShape } from '@/lib/songShape';
import { readRepertoire } from '@/lib/offline/repertoire';
import { getSetlists, getSongs, type Setlist, type SetlistSong, type Song } from '@/lib/services/songs';
import { useT } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { SETLIST_ORDER_SAVED } from '@/lib/setlistOrderSaved';
import { liveHeads } from '@/lib/setlistAware';
import { groupSets } from '@/lib/setMarks';
import { inSetCount } from '@/lib/stageLive';
import { useLockFocus } from './useLockFocus';

type ListedSetlist = Setlist & { rows?: SetlistSong[] };
interface Shelf {
  songs: Song[];
  setlists: ListedSetlist[];
}

/** How often an open repertoire reads again by itself: every song, so not often. */
export const READ_AGAIN_MS = 60_000;

/** The band's songs and setlists: the copy on this device at once, then what the server says. */
function useShelf(place: LivePlace) {
  const [shelf, setShelf] = React.useState<Shelf | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [asked, setAsked] = React.useState(0);
  const bandId = place.bandId ?? '';
  React.useEffect(() => {
    let alive = true;
    let answered = false;
    let [asks, drawn, reading] = [0, 0, 0];
    setFailed(false);
    void readRepertoire(place.userId, bandId).then((kept) => {
      if (alive && !answered && kept) setShelf({ songs: kept.songs, setlists: kept.setlists });
    });
    const read = () => {
      const mine = ++asks;
      reading += 1;
      void Promise.all([getSongs(bandId), getSetlists(bandId, { withRows: true })]).then(([songs, setlists]) => {
        // A read that began before the one already drawn says nothing.
        if (!alive || mine < drawn) return;
        // A setlist whose songs couldn't be read is no empty setlist: what is shown stays.
        if (songs.data && setlists.data && (setlists.data as ListedSetlist[]).every((s) => s.rows)) {
          answered = true;
          drawn = mine;
          const next: Shelf = { songs: songs.data, setlists: setlists.data as ListedSetlist[] };
          // The same as before: nothing is drawn again.
          setShelf((was) => (was && JSON.stringify(was) === JSON.stringify(next) ? was : next));
          setFailed(false);
        } else setFailed(true);
      }).finally(() => {
        reading -= 1;
      });
    };
    read();
    // Somebody changes a key, the order or a name while this is open: the setlists say so at once; the songs have
    // no channel, so it also reads again by itself.
    let soon = 0;
    const later = () => {
      window.clearTimeout(soon);
      soon = window.setTimeout(read, 300);
    };
    const channel = supabase.channel?.(`locked-repertoire-${bandId}-${Math.random().toString(36).slice(2, 8)}`);
    if (channel) {
      for (const table of ['setlist_songs', 'setlists']) channel.on('postgres_changes', { event: '*', schema: 'public', table }, later);
      channel.subscribe();
    }
    const every = window.setInterval(() => {
      if (!reading && document.visibilityState !== 'hidden') read();
    }, READ_AGAIN_MS);
    const back = () => document.visibilityState === 'visible' && later();
    window.addEventListener('online', later);
    window.addEventListener(SETLIST_ORDER_SAVED, later);
    document.addEventListener('visibilitychange', back);
    return () => {
      alive = false;
      window.clearTimeout(soon);
      window.clearInterval(every);
      window.removeEventListener('online', later);
      window.removeEventListener(SETLIST_ORDER_SAVED, later);
      document.removeEventListener('visibilitychange', back);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [bandId, place.userId, asked]);
  return { shelf, failed: failed && !shelf, again: () => setAsked((n) => n + 1) };
}

/** A song as a list shows it: in a setlist's key when it is moved there, with the song's own beside it. */
interface Listed {
  /** Its row in the setlist, or the song itself. */
  at: string;
  /** As kept: `key` is what is shown. */
  song: Song;
  ownKey?: string;
  setKey: string | null;
}
function inItsKey(song: Song, at: string, setKey: string | null): Listed {
  const own = songKeyOf(song.key, asSongChart(song.chord_chart));
  return own && setKey && setShift(setKey, own) ? { at, song: { ...song, key: playedKeyOf(setKey, own) }, ownKey: own, setKey } : { at, song, setKey };
}

/** Touched this recently, the repertoire is in somebody's hands. */
const HANDS_ON_MS = 5_000;

const length = (seconds?: number | null) => (seconds ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` : '');

export const LockedRepertoire: React.FC<{ place: LivePlace }> = ({ place }) => {
  const t = useT();
  // A pedal pressed while the page is here: the player wants the song. Back to Live, with nothing moved.
  React.useEffect(() => {
    const pedal = (e: KeyboardEvent) => {
      if (!pedalStep(e) || (e.target instanceof Element && e.target.matches(`input, textarea, ${OWN_ARROWS}, ${OWN_ARROWS.split(',').join(' *, ')} *`))) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      backToLive();
    };
    window.addEventListener('keydown', pedal, true);
    return () => window.removeEventListener('keydown', pedal, true);
  }, []);
  // Somebody typing in the search, or who scrolled or touched just now, is not taken away when the band starts.
  const { playing: bandPlays, songNow } = useLiveLock();
  const touched = React.useRef(Date.now());
  React.useEffect(() => {
    // A person's, and here: not Live scrolling under the wall, nor the page scrolling itself.
    const at = (e: Event) => {
      if (e.target instanceof Element && e.target.closest('[data-bw-lock-rep]')) touched.current = Date.now();
    };
    const kinds = ['pointerdown', 'pointermove', 'touchmove', 'wheel', 'keydown'];
    kinds.forEach((k) => document.addEventListener(k, at, { capture: true, passive: true }));
    const off = holdRepertoire(() => Date.now() - touched.current < HANDS_ON_MS || !!document.activeElement?.matches('[data-bw-lock-rep] input'));
    return () => {
      kinds.forEach((k) => document.removeEventListener(k, at, { capture: true }));
      off();
    };
  }, []);
  // The band's own sound (the stage manager's track, a click) is never talked over: no Play to press then.
  const sounding = React.useSyncExternalStore(onQuietChange, soundNow, soundNow);
  useKeepAwake(true);
  const focus = useLockFocus();
  const roomy = useMediaQuery('(min-width: 700px)');
  // Laptop pose: the song on the upright half, the list on the flat one, nothing across the fold.
  const { posture, fold } = usePosture();
  const laptop = posture === 'tabletop' && fold?.orientation === 'horizontal' ? fold : null;
  // Open as a book: a column on each page.
  const book = posture === 'book' && fold?.orientation === 'vertical' ? fold : null;
  const wide = roomy || !!laptop;
  const { shelf, failed, again } = useShelf(place);
  const [tab, setTab] = React.useState<'songs' | 'setlists'>('songs');
  const [filter, setFilter] = React.useState<'all' | 'ready' | 'learning'>('all');
  const [query, setQuery] = React.useState('');
  const [picked, setPicked] = React.useState<string | null>(null);
  const [setlist, setSetlist] = React.useState<string | null>(null);

  // Suggestions are a conversation, not the repertoire.
  const songs = React.useMemo(() => (shelf?.songs ?? []).filter((s) => s.status === 'ready' || s.status === 'learning' || !s.status), [shelf]);
  const byId = React.useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);
  const setlists = shelf?.setlists ?? [];
  const openSetlist = setlists.find((s) => s.id === setlist);
  const count = { ready: songs.filter((s) => s.status === 'ready').length, learning: songs.filter((s) => s.status === 'learning').length };
  const words = query.trim().toLowerCase();
  // A setlist as Live has it: its sets in order, the Spares last, their heads.
  const night = tab === 'setlists' && openSetlist
    ? groupSets((openSetlist.rows ?? []).slice().sort((a, b) => a.position - b.position), (r) => ({ n: r.set_number, name: r.set_name, spare: r.spare }))
        .flatMap((set) => set.items.map((r) => ({ song: byId.get(r.song_id), rowId: r.id, setKey: r.key ?? null, setNumber: set.n, setName: set.name, spare: set.spare })))
        .filter((r): r is typeof r & { song: Song } => !!r.song)
    : null;
  const matches = (s: Song) => !words || `${s.title} ${s.artist ?? ''}`.toLowerCase().includes(words);
  // In a setlist, each row as it is played that night (its key, as Live reads it); on its own, a song as it is.
  const listed: Listed[] = night
    ? night.map((r) => inItsKey(r.song, r.rowId ?? r.song.id, r.setKey))
    : songs.filter((s) => filter === 'all' || s.status === filter).map((s) => inItsKey(s, s.id, null));
  const found = listed.filter((x) => matches(x.song));
  // A search shows what it finds, with no heads.
  const heads = night && !words ? liveHeads(night, t) : [];
  // The right page is never empty.
  // The open song stays open when the lists are read again, wherever it moved to (a saved setlist may renew its rows).
  const shown = React.useRef<{ at: string; id: string }>(undefined);
  const stays = () => listed.find((x) => x.at === shown.current?.at) ?? listed.find((x) => x.song.id === shown.current?.id);
  const open = picked
    ? listed.find((x) => x.at === picked) ?? listed.find((x) => x.song.id === (shown.current?.at === picked ? shown.current.id : picked))
    : wide ? stays() ?? found[0] : undefined;
  shown.current = open ? { at: picked ?? open.at, id: open.song.id } : undefined;
  // A column for Play only where some song has one: the titles start at the page's edge.
  const anyAudio = found.some((x) => !!x.song.audio_url);
  const learning = songs.find((s) => s.status === 'learning');

  // What was started here stops with the page; what Live plays is Live's.
  const player = usePlayer();
  const started = React.useRef<string | null>(null);
  React.useEffect(
    () => () => {
      if (started.current) stopPlayer();
    },
    [],
  );

  useSystemBack(true, () => {
    if (!wide && picked) setPicked(null);
    else if (openSetlist) setSetlist(null);
    else backToLive();
    return true;
  });

  const songCount = (n: number) => (n === 1 ? t('{count} song', { count: 1 }) : t('{count} songs', { count: n }));

  const playing = (s: Song) => player.track?.id === s.id && (player.status === 'playing' || player.status === 'loading');
  const silenced = () => sounding && !started.current;
  const play = ({ song: s, ownKey, setKey }: Listed) => {
    if (playing(s)) {
      started.current = null;
      return stopPlayer();
    }
    if (!s.audio_url || (soundNow() && !started.current)) return;
    started.current = s.id;
    // In the key the band plays it: the player moves the file, from the song's own.
    void playTrack({ id: s.id, title: s.title, artist: s.artist, bandId: s.band_id, song: ownKey ? { ...s, key: ownKey } : s, setKey }, s.audio_url);
  };

  const playButton = (x: Listed, className?: string) => {
    const s = x.song;
    return s.audio_url && !silenced() ? (
      <button
        type="button"
        onClick={() => play(x)}
        aria-label={playing(s) ? t('Stop {title}', { title: s.title }) : t('Play {title}', { title: s.title })}
        className={cn('size-11 shrink-0 rounded-full border border-foreground/40 flex items-center justify-center', playing(s) && 'bg-accent text-accent-foreground border-transparent', className)}
      >
        {playing(s) ? <Square aria-hidden className="w-4 h-4" /> : <Play aria-hidden className="w-4 h-4" />}
      </button>
    ) : wide || !anyAudio ? null : (
      <span aria-hidden className="size-11 shrink-0" />
    );
  };

  const back = (label: string, onClick: () => void) => (
    <button type="button" onClick={onClick} aria-label={label} className="size-11 shrink-0 rounded-full border border-foreground/40 flex items-center justify-center">
      <ArrowLeft aria-hidden className="w-5 h-5" />
    </button>
  );

  const list = (
    <div className={cn('flex flex-col min-h-0 h-full overflow-hidden', wide && !laptop && 'border-r border-border')}>
      <div className="flex-1 min-h-0 overflow-y-auto px-5 pb-4 flex flex-col gap-3" style={{ paddingTop: laptop ? 8 : 'calc(var(--safe-top, 0px) + 12px)' }}>
        <div className="flex items-center gap-3">
          {back(openSetlist ? t('Back') : t('Back to Live'), () => (openSetlist ? setSetlist(null) : backToLive()))}
          <span className="min-w-0 inline-flex items-center gap-1.5 bw-label-sm text-muted-foreground">
            <Lock aria-hidden className="w-4 h-4 shrink-0" />
            <span className="min-w-0 truncate">{[t('Locked', { context: 'live' }), place.bandName].filter(Boolean).join(' · ')}</span>
          </span>
        </div>
        {bandPlays && <BandPlays />}
        <h1 className="bw-display-lg">{openSetlist ? openSetlist.name : t('Repertoire')}</h1>
        {night && <p className="bw-label-sm text-muted-foreground">{songCount(inSetCount(night))}</p>}
        {shelf && !openSetlist && (
          <p className="bw-label-sm text-muted-foreground">
            {[songs.length === 1 ? t('{count} song', { count: 1 }) : t('{count} songs', { count: songs.length }), setlists.length === 1 ? t('1 setlist') : t('{count} setlists', { count: setlists.length })].join(' · ')}
          </p>
        )}
        {!openSetlist && (
          <SegmentedTabs
            label={t('Repertoire views')}
            value={tab}
            onChange={setTab}
            className="shrink-0"
            tabs={[
              { value: 'songs', label: t('Songs'), count: songs.length },
              { value: 'setlists', label: t('Setlists'), count: setlists.length },
            ]}
          />
        )}
        {(tab === 'songs' || openSetlist) && (
          <label className="flex items-center gap-2 min-h-12 px-4 rounded-full bg-muted shrink-0">
            <Search aria-hidden className="w-4 h-4 shrink-0" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={t('Search songs, artists…')}
              placeholder={t('Search songs, artists…')}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className="flex-1 min-w-0 bg-transparent outline-none bw-body-md select-text"
            />
          </label>
        )}
        {tab === 'songs' && (
          <SegmentedTabs
            variant="chips"
            label={t('Filter by status')}
            value={filter}
            onChange={setFilter}
            className="shrink-0"
            tabs={[
              { value: 'all', label: t('All') },
              { value: 'ready', label: t('Ready'), count: count.ready },
              { value: 'learning', label: t('Learning'), count: count.learning },
            ]}
          />
        )}
        {failed ? (
          <EmptyState title={t('Couldn’t load the repertoire')} actions={[{ label: t('Try again'), onClick: again }]}>
            {t('Check your connection and try again.')}
          </EmptyState>
        ) : !shelf ? (
          <SkeletonRows />
        ) : tab === 'setlists' && !openSetlist ? (
          <ul className="flex flex-col">
            {setlists.map((s) => (
              <li key={s.id} className="border-b border-border last:border-b-0">
                <button type="button" onClick={() => setSetlist(s.id)} className={songRow(false)}>
                  <span className="flex-1 min-w-0 flex flex-col gap-1.5">
                    <span className="bw-h2 normal-case [overflow-wrap:anywhere]">{s.name}</span>
                    <span className="bw-label-xs text-muted-foreground">{songCount(s.rows ? inSetCount(s.rows.map((r) => ({ spare: !!r.spare }))) : (s.song_count ?? 0))}</span>
                  </span>
                  <ChevronRight aria-hidden className="w-5 h-5 shrink-0" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <>
            {!wide && !openSetlist && !words && filter === 'all' && learning && (
              <LearningCard
                title={learning.title}
                artist={learning.artist}
                songKey={learning.key}
                bpm={learning.bpm}
                seconds={learning.duration_seconds}
                shape={songShape(learning)}
                count={count.learning}
                onOpen={() => setPicked(learning.id)}
              />
            )}
            <NoMatch
              read
              when={found.length === 0 && (!!words || filter !== 'all')}
              query={query}
              onClear={() => setQuery('')}
              filter={filter === 'all' ? null : { name: filter === 'ready' ? t('Ready') : t('Learning'), onClear: () => setFilter('all') }}
              sheet
            />
            <ul className="flex flex-col">
              {found.map((x, i) => {
                const s = x.song;
                return (
                <React.Fragment key={x.at}>
                {heads[i] && (
                  <li data-set-head="" className="pt-4 first:pt-0 pb-1 bw-label-sm text-muted-foreground line-clamp-2 [overflow-wrap:anywhere]">{heads[i]}</li>
                )}
                <li className="flex items-center gap-3 border-b border-border last:border-b-0">
                  <button type="button" data-locked-song={s.id} data-on-now={s.id === songNow ? '' : undefined} aria-current={open?.at === x.at && wide ? true : undefined} onClick={() => setPicked(x.at)} className={cn(songRow(wide && open?.at === x.at), 'flex-1 min-w-0')}>
                    <SongWords title={s.title} artist={s.artist} songKey={s.key} own={x.ownKey} bpm={s.bpm} state={s.id === songNow ? t('Now') : s.status === 'learning' ? t('Learning') : null} on={wide && open?.at === x.at} />
                    <span className="bw-num !text-[14px] shrink-0">{length(s.duration_seconds)}</span>
                    <ChevronRight aria-hidden className="w-5 h-5 shrink-0" />
                  </button>
                  {(!wide || laptop) && playButton(x)}
                </li>
                </React.Fragment>
                );
              })}
            </ul>
          </>
        )}
      </div>
      <div className="shrink-0 px-5 pt-2" style={{ paddingBottom: 'calc(var(--safe-bottom, 0px) + 16px)' }}>
        <PillButton size="main" variant={wide && !bandPlays ? 'outline' : 'primary'} icon={<Play className="w-[18px] h-[18px] shrink-0" />} className="w-full" onClick={backToLive}>
          {t('Back to Live')}
        </PillButton>
      </div>
    </div>
  );

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('Repertoire')}
      data-bw-lock-rep=""
      ref={focus}
      tabIndex={-1}
      className="dark fixed inset-0 z-[390] bg-background text-foreground select-none"
    >
      {laptop ? (
        <div className="h-full grid" style={{ gridTemplateRows: `${laptop.y}px ${laptop.h}px minmax(0,1fr)` }}>
          <div className="min-h-0 overflow-hidden">{open && <LockedSong key={open.song.id} listed={open} play={playButton} />}</div>
          <div aria-hidden />
          {list}
        </div>
      ) : wide ? (
        <div className="h-full grid grid-cols-[minmax(300px,2fr)_minmax(0,3fr)]" style={book ? { gridTemplateColumns: `${book.x}px ${book.w}px minmax(0,1fr)` } : undefined}>
          {list}
          {book && <div aria-hidden />}
          {open ? <LockedSong key={open.song.id} listed={open} play={playButton} /> : <div />}
        </div>
      ) : (
        // One page at a time: the list stays under the song, so Back finds the same row in the same place.
        <div className="relative h-full">
          <div className={cn('h-full', open && 'invisible')}>{list}</div>
          {open && (
            <div className="absolute inset-0 bg-background">
              <LockedSong key={open.song.id} listed={open} play={playButton} onBack={() => setPicked(null)} toLive={bandPlays ? backToLive : undefined} />
            </div>
          )}
        </div>
      )}
    </div>,
    document.body,
  );
};

/** Said wherever the person is in here: on the list, and on a song alone on its page. */
const BandPlays: React.FC = () => {
  const t = useT();
  return (
    <div role="status" data-band-plays="" className="flex items-center rounded-2xl border border-accent px-4 py-3">
      <p className="flex-1 min-w-0 bw-body-md">{t('The band is playing')}</p>
    </div>
  );
};

/** One song to read: its words, chords or chart, as the band has them. No file, no note of anybody's own. */
const LockedSong: React.FC<{ listed: Listed; onBack?: () => void; /** The band is playing, and the list that says it is under this page. */ toLive?: () => void; play: (x: Listed, className?: string) => React.ReactNode }> = ({ listed, onBack, toLive, play }) => {
  const t = useT();
  const { song, ownKey } = listed;
  // As Live: the setlist's key, then mine on top; the words move from the song's own.
  const { semitones, mine, key, songKey: written } = useKeyInSet(song.id, songKeyOf(song.key, asSongChart(song.chord_chart)), ownKey);
  const shownKey = key && mine ? transposeKey(key, mine) : key;
  const size = useLyricsSize();
  const { viewFor, pick } = useSongViewsPreference();
  // The score is a file: not here.
  const content = React.useMemo(
    () => ({ lyrics: normalizeLyrics(song.lyrics), chart: song.chord_chart ?? undefined, score: null, marks: song.band_marks as never }),
    [song],
  );
  const view = viewFor(undefined, null);
  return (
    <article className="flex flex-col min-h-0 h-full" data-locked-song-page="">
      <header className="shrink-0 px-5 pb-3 flex items-start gap-3" style={{ paddingTop: 'calc(var(--safe-top, 0px) + 12px)' }}>
        {onBack && (
          <button type="button" onClick={onBack} aria-label={t('Back')} className="size-11 shrink-0 rounded-full border border-foreground/40 flex items-center justify-center">
            <ArrowLeft aria-hidden className="w-5 h-5" />
          </button>
        )}
        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          <h2 className="bw-display text-[28px] [overflow-wrap:anywhere]">{song.title}</h2>
          <SongFactsRow artist={song.artist} songKey={shownKey} own={ownKey ?? (mine ? key : undefined)} bpm={song.bpm} state={song.status === 'learning' ? t('Learning') : null} />
        </div>
      </header>
      {toLive && <div className="shrink-0 px-5 pb-3"><BandPlays /></div>}
      <div className="flex-1 min-h-0 overflow-y-auto px-5 pb-6">
        <TransposeProvider semitones={semitones} songKey={written}>
          <SongBody song={content} view={view} size={size.size} songId={song.id} title={song.title} />
        </TransposeProvider>
      </div>
      <footer className="shrink-0 px-5 pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-border" style={{ paddingBottom: 'calc(var(--safe-bottom, 0px) + 12px)' }}>
        <SongViewTabs oneRow song={content} view={resolveView(view, content) ?? view} onChange={(v) => pick(v, undefined, null)} className="max-w-full" />
        <span className="ml-auto flex items-center gap-2">
          <button type="button" onClick={() => size.step(-1)} disabled={size.min} aria-label={t('Smaller text')} className="size-11 rounded-full border border-foreground/40 flex items-center justify-center disabled:opacity-40">
            <Minus aria-hidden className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => size.step(1)} disabled={size.max} aria-label={t('Bigger text')} className="size-11 rounded-full border border-foreground/40 flex items-center justify-center disabled:opacity-40">
            <Plus aria-hidden className="w-4 h-4" />
          </button>
          {song.audio_url && play(listed)}
        </span>
        {toLive && (
          <PillButton size="main" variant="primary" icon={<Play className="w-[18px] h-[18px] shrink-0" />} className="w-full" onClick={toLive}>
            {t('Back to Live')}
          </PillButton>
        )}
      </footer>
    </article>
  );
};

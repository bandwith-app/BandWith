import React from 'react';
import { ArrowLeft, ArrowRight, Play, SkipBack, SkipForward, Square, User } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { SONG_TITLE } from '@/app/components/strong/SongRows';
import { KeyTag } from './SetKey';
import { useT } from '@/lib/i18n';
import type { SongInSetlist, SongName } from '@/lib/songPage/inSetlist';
import type { SetlistStart } from './useSetlistStart';


/** "3 of 11": the song's place in its setlist. */
export const usePlaceInSet = () => {
  const t = useT();
  return (n: number, total: number) => t('{n} of {total}', { n, total });
};

/** The key and the tempo of the song before or after. */
const Facts: React.FC<{ song: SongName; className?: string }> = ({ song, className }) => {
  const t = useT();
  if (!song.key && !song.bpm) return null;
  return (
    <span className={cn('bw-label-sm normal-case whitespace-nowrap', className)}>
      {song.key && <KeyTag own={song.key} inSet={song.inSet} />}
      {song.key && song.bpm ? ' · ' : null}
      {song.bpm ? t('{bpm} BPM', { bpm: song.bpm }) : null}
    </span>
  );
};

/** In the menu at the bottom: the song before, the one after by name, always in the same place. */
export const SetRow: React.FC<{ set: SongInSetlist; onTurn: (dir: 1 | -1) => void; className?: string }> = ({ set, onTurn, className }) => {
  const t = useT();
  const { next } = set;
  return (
    <div data-set-row role="group" aria-label={set.name} className={cn('flex items-center gap-2 min-h-11', className)}>
      <TurnButton set={set} dir={-1} onTurn={onTurn} />
      <button type="button" tabIndex={-1} aria-hidden disabled={!next} onClick={() => onTurn(1)} className="flex-1 min-w-0 min-h-11 flex items-center justify-center gap-2">
        <span className="bw-label-xs normal-case text-muted-foreground shrink-0">{next ? t('Next', { context: 'song' }) : t('Last song')}</span>
        {next && <span className={cn(SONG_TITLE, 'line-clamp-2 text-left')}>{next.title}</span>}
        {next?.key && next.inSet && <KeyTag own={next.key} inSet={next.inSet} className="bw-label-sm" />}
      </button>
      <TurnButton set={set} dir={1} onTurn={onTurn} />
    </div>
  );
};

/** The song before (-1) or after (1). */
const TurnButton: React.FC<{ set: SongInSetlist; dir: 1 | -1; onTurn: (dir: 1 | -1) => void }> = ({ set, dir, onTurn }) => {
  const t = useT();
  const to = dir < 0 ? set.prev : set.next;
  const label = dir < 0 ? (to ? t('Go back to {title}', { title: to.title }) : t('First song')) : to ? t('Go on to {title}', { title: to.title }) : t('Last song');
  return <IconButton data-turn={dir} label={label} size="sm" variant="ghost" disabled={!to} icon={dir < 0 ? <SkipBack /> : <SkipForward />} onClick={() => onTurn(dir)} />;
};

/**
 * The Duo half folded: what comes next and the one button, at the bottom of the lower half, under the
 * thumbs, as in Live. Nothing that comes with Play is under them or pushes them.
 */
export const DeckFoot: React.FC<{ set?: SongInSetlist | null; onTurn: (dir: 1 | -1) => void; play?: { is: string; label: string; short: string; icon: React.ReactNode; onPress: () => void }; /** The next song starts by itself: its card has the button. */ waiting?: boolean }> = ({ set, onTurn, play, waiting }) => {
  const t = useT();
  const side = (dir: 1 | -1) => {
    const to = dir < 0 ? set?.prev : set?.next;
    const label = dir < 0 ? (to ? t('Go back to {title}', { title: to.title }) : t('First song')) : to ? t('Go on to {title}', { title: to.title }) : t('Last song');
    return (
      <PillButton data-turn={dir} variant="outline" fullWidth={false} disabled={!to} aria-label={label} title={label} className="h-16 min-w-16 px-3 shrink-0" icon={dir < 0 ? <SkipBack className="w-5 h-5" /> : <SkipForward className="w-5 h-5" />} onClick={() => onTurn(dir)} />
    );
  };
  return (
    <div data-deck className="mt-auto pt-3 flex flex-col gap-3">
      {set && (
        <p className="flex flex-col gap-1">
          <span className="bw-label-xs text-muted-foreground">{set.next ? t('Next song') : t('Last song of the setlist')}</span>
          {set.next && (
            <span className="bw-h2 break-words">
              {set.next.title}
              {set.next.key && set.next.inSet && <KeyTag own={set.next.key} inSet={set.next.inSet} className="bw-label-md ml-2" />}
            </span>
          )}
        </p>
      )}
      <div role={set ? 'group' : undefined} aria-label={set?.name} className="flex items-stretch gap-2">
        {set && side(-1)}
        {play ? (
          <PillButton data-play={play.is} aria-label={play.label} title={play.label} className={cn('h-16 flex-1 min-w-0', waiting && 'invisible')} icon={play.icon} onClick={play.onPress}>
            {play.short}
          </PillButton>
        ) : (
          <span className="flex-1" />
        )}
        {set && side(1)}
      </div>
    </div>
  );
};

/** The same two on their own, where the name doesn't fit beside the views (a phone on its side). */
export const TurnButtons: React.FC<{ set: SongInSetlist; onTurn: (dir: 1 | -1) => void }> = ({ set, onTurn }) => (
  <div data-set-row role="group" aria-label={set.name} className="shrink-0 ml-auto flex items-center">
    <TurnButton set={set} dir={-1} onTurn={onTurn} />
    <TurnButton set={set} dir={1} onTurn={onTurn} />
  </div>
);

/**
 * At the end of the page: who has read to the bottom goes on from there. With the menu open the same
 * songs are in its row (SetRow): the card keeps its room, so nothing moves, and leaves them to it.
 */
export const NextCard: React.FC<{ set: SongInSetlist; onTurn: (dir: 1 | -1) => void; inMenu?: boolean }> = ({ set, onTurn, inMenu }) => {
  const t = useT();
  const { prev, next } = set;
  return (
    <div data-next-card className={cn('mt-8 flex items-center gap-2 transition-[opacity,visibility] duration-200 motion-reduce:transition-none', inMenu && 'invisible opacity-0')}>
      {prev && <IconButton label={t('Previous song: {title}', { title: prev.title })} className="border-border" icon={<SkipBack />} onClick={() => onTurn(-1)} />}
      {next ? (
        <button type="button" onClick={() => onTurn(1)} className="flex-1 min-w-0 min-h-14 flex items-center gap-3 px-4 py-3 rounded-[16px] bg-card text-card-foreground text-left active:scale-[var(--press-scale,0.97)] transition-transform">
          {/* Heard as Next, the name, its key; the key is drawn over the name, which has the whole width and is never cut. */}
          <span className="flex-1 min-w-0 grid grid-cols-[1fr_auto] items-baseline gap-x-3 gap-y-1">
            <span className="bw-label-xs text-muted-foreground">{t('Next', { context: 'song' })}</span>
            <span className={cn(SONG_TITLE, 'line-clamp-2 row-start-2 col-span-2')}>{next.title}</span>
            <Facts song={next} className="row-start-1 col-start-2" />
          </span>
          <SkipForward className="w-5 h-5 shrink-0" aria-hidden />
        </button>
      ) : (
        <span className="flex-1 min-w-0 min-h-14 flex items-center px-4 bw-body-md text-muted-foreground">{t('Last song of the setlist')}</span>
      )}
    </div>
  );
};

/** The seconds left until `until`, for a wait that is read from a music stand. */
const useSecondsLeft = (until: number, on: boolean) => {
  const [, again] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    if (!on) return;
    const id = window.setInterval(again, 250);
    return () => window.clearInterval(id);
  }, [on]);
  return Math.max(1, Math.ceil((until - Date.now()) / 1000));
};

/**
 * Between two songs: the one that is about to start, and the way to stop it, where the count's own Stop comes next.
 * Opened from an event (E5): whose player this is, and its Play.
 */
export const SoonCard: React.FC<{ set: SongInSetlist; start: SetlistStart; className?: string }> = ({ set, start, className }) => {
  const t = useT();
  const place = usePlaceInSet();
  const nothing = start.state === 'nothing';
  const left = useSecondsLeft(start.until, nothing);
  const tap = start.state === 'tap';
  const title = tap ? t('Only for you') : nothing ? t('No lyrics or chart yet') : t('Starts by itself');
  return (
    <div data-song-soon={start.state} role="group" aria-label={title} className={cn('rounded-[20px] border border-border bg-card text-card-foreground pl-3 pr-2 h-16 flex items-center gap-3', className)}>
      <span className="w-[41px] shrink-0 flex justify-center" aria-hidden>
        {tap ? <User className="w-6 h-6" /> : nothing ? <SkipForward className="w-6 h-6" /> : <Play className="w-6 h-6" />}
      </span>
      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className="bw-label-md normal-case truncate">{nothing ? t('Goes on in {n} s', { n: left }) : title}</span>
        <span className="bw-body-sm text-muted-foreground truncate">{nothing && set.next ? t('Next: {title}', { title: set.next.title }) : `${set.spare ? t('Spares') : place(set.index + 1, set.total)} · ${set.name}`}</span>
      </span>
      {tap ? <IconButton label={t('Play', { context: 'song' })} variant="accent" icon={<Play />} onClick={start.go} /> : <IconButton label={t('Stop')} icon={<Square />} className="border-border" onClick={start.stop} />}
    </div>
  );
};

/** The other song's name, coming in with the finger. */
export const SwipeName: React.FC<{ side: 'prev' | 'next'; set: SongInSetlist }> = ({ side, set }) => {
  const t = useT();
  const place = usePlaceInSet();
  const song = set[side];
  const next = side === 'next';
  return (
    <div data-swipe={side} aria-hidden className={cn('absolute inset-x-0 top-1/2 z-10 px-6 flex items-center gap-4 pointer-events-none', next && 'flex-row-reverse text-right')}>
      {song ? (
        <>
          <span data-arrow className="w-11 h-11 shrink-0 rounded-full border-[1.5px] border-foreground flex items-center justify-center">{next ? <ArrowRight className="w-5 h-5" /> : <ArrowLeft className="w-5 h-5" />}</span>
          <span data-name className="min-w-0 flex flex-col gap-1.5">
            <span className="bw-label-sm normal-case text-muted-foreground">
              {next ? t('Next', { context: 'song' }) : t('Previous', { context: 'song' })} · {place(set.spare ? (set.backAt ?? 0) + 1 : set.index + (next ? 2 : 0), set.total)}
            </span>
            <span className="bw-h1 line-clamp-3 [overflow-wrap:anywhere]">{song.title}</span>
            <Facts song={song} className="text-muted-foreground" />
          </span>
        </>
      ) : (
        <span className="bw-label-sm normal-case text-muted-foreground w-full">{next ? t('Last song of the setlist') : t('First song of the setlist')}</span>
      )}
    </div>
  );
};

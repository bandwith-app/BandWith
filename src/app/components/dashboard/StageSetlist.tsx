/**
 * Setlist awareness on the live screen (live v2, plan L5): the Up next
 * card in the last section (or the last 8 bars) with the next song's key, BPM and start
 * cue. Minimal chrome: the live redesign (plan part D) restyles them.
 */
import React, { useEffect, useRef } from 'react';
import { KeyTag } from '@/app/components/songs/reading/SetKey';
import { SongPlace } from '@/app/components/strong/SongRows';
import { AccText } from '@/app/components/ui/Accidentals';
import { useSongTranspose } from '@/app/components/ui/Transpose';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { instrumentText } from '@/lib/instruments';
import { cueLength, isMyCue, playedCue, setlistLine, type CueHow, type StartCue } from '@/lib/setlistAware';
import { accidentals, keyText } from '@/lib/ireal';
import { useFollowFrame, type FollowTempo } from './StageFollow';
import { useAtRehearsal } from '@/lib/atRehearsal';

type T = ReturnType<typeof useT>;

export interface CrewMember {
  userId?: string;
  name: string;
  /** band_members.role: their instrument(s), free text. */
  instrument?: string | null;
}

interface LineSong {
  id?: string;
  /** songs.id: this reader's own key (My key) is kept by it. */
  songId?: string;
  title: string;
  key?: string;
  /** The song's own key, when this setlist plays it in another. */
  ownKey?: string;
  bpm?: number;
  startCue?: Record<string, unknown>;
  setlistStartCue?: Record<string, unknown>;
  setNumber?: number;
  setName?: string;
  spare?: boolean;
}

const howText = (how: CueHow, t: T): string =>
  ({
    count_in: t('count-in'),
    drum_fill: t('drum fill'),
    chord: t('a chord'),
    note: t('single note'),
    pad: t('pad'),
    track: t('the track'),
    free: t('free start'),
  })[how];

function lengthText(cue: StartCue, t: T): string | null {
  const len = cueLength(cue);
  if (!len) return null;
  const bars = len.bars === 1 ? t('1 bar') : len.bars > 1 ? t('{n} bars', { n: len.bars }) : '';
  const beats = len.beats === 1 ? t('1 beat') : len.beats > 1 ? t('{n} beats', { n: len.beats }) : '';
  return [bars, beats].filter(Boolean).join(' ');
}

/**
 * The cue in plain words: "Drums start: drum fill · on Em7 · 1 bar", or
 * "You start: …" when it names this phone's person. Null with no cue.
 * `inMyKey`: its chord was moved for this reader alone, and says so (the key beside it is the band's).
 */
function cueWords(cue: StartCue | null, me: CrewMember | undefined, crew: CrewMember[], t: T, inMyKey: boolean): { text: string; mine: boolean } | null {
  if (!cue) return null;
  const mine = isMyCue(cue, { userId: me?.userId, instrument: me?.instrument });
  const named = cue.who?.userId ? crew.find((m) => m.userId === cue.who!.userId)?.name : undefined;
  const who = mine ? null : named ?? (instrumentText(cue.who?.instrument) || null);
  const parts = [cue.how ? howText(cue.how, t) : null, cue.first ? `${t('on {chord}', { chord: accidentals(cue.first) })}${inMyKey ? ` (${t('My key')})` : ''}` : null, lengthText(cue, t), cue.note ?? null].filter(
    (x): x is string => !!x,
  );
  const body = parts.join(' · ');
  const head = mine ? t('You start') : who ? t('{who} starts', { who }) : null;
  if (!head && !body) return null;
  return { text: head ? (body ? `${head}: ${body}` : head) : body, mine };
}

/** How a song of the setlist starts, in words, its chord in the key it is played in here (playedCue). */
export function useStartCue(song: LineSong | null | undefined, me: CrewMember | undefined, crew: CrewMember[]) {
  const t = useT();
  const [myKey] = useSongTranspose(song?.songId);
  return cueWords(song ? playedCue(song, myKey) : null, me, crew, t, myKey !== 0);
}

/** "Last of set 2", or by the set's own name. */
export const lastOf = (t: ReturnType<typeof useT>, n: number, song: unknown): string => {
  const name = (song as { setName?: string } | undefined)?.setName;
  return name ? t('Last of {name}', { name }) : t('Last of set {n}', { n });
};

/**
 * In the last section (or 8 bars): the next song, its key, BPM and how it starts. Its room is there from the song's
 * start (empty until then), so the words never move when it comes.
 */
export const StageUpNext: React.FC<{
  follow: FollowTempo;
  songs: LineSong[];
  index: number;
  skipped?: ReadonlySet<string>;
  me?: CrewMember;
  crew?: CrewMember[];
  accent: string;
  className?: string;
}> = ({ follow, songs, index, skipped, me, crew = [], accent, className }) => {
  const t = useT();
  const frame = useFollowFrame(follow);
  const line = setlistLine(songs, index, skipped);
  const next = line?.next ? songs[line.next.index] : null;
  const cue = useStartCue(next, me, crew);
  if (!follow.v2 || !follow.available || !follow.on || !follow.ctx || !next) return null;
  const inKey = keyText(next.key) && t('Key {key}', { key: '|' }).split('|');
  const bpm = next.bpm ? t('{bpm} BPM', { bpm: next.bpm }) : null;
  // One compact row (the strip already names the next song): its key, BPM and how it starts.
  // When the cue is mine it is the lime card, hard to miss on a dark stage.
  if (!inKey && !bpm && !cue?.text) return null;
  const now = !!frame?.upNext;
  return (
    <div
      {...(now ? { 'data-up-next': '', role: 'status', 'aria-label': t('Up next: {title}', { title: next.title }) } : { 'data-up-next-room': '', 'aria-hidden': true })}
      className={cn('rounded-[16px] px-4 py-2', cue?.mine ? 'text-black' : 'border border-white/15', !now && 'invisible', className)}
      style={cue?.mine ? { backgroundColor: accent } : undefined}
    >
      <p className={cn('bw-label-xs', cue?.mine ? 'text-black/70' : 'text-white/60')}>
        {line?.ends ? `${lastOf(t, line.ends, songs[index])} · ` : ''}
        {t('Up next')}
        {/* Keys keep their case: "Key E♭m", not "KEY EBM". */}
        {inKey && <span className="normal-case"> · {inKey[0]}<KeyTag own={next.ownKey ?? next.key!} inSet={next.key} />{inKey[1]}</span>}
        {bpm && <span className="normal-case"> · {bpm}</span>}
      </p>
      {cue && (
        <p data-cue-mine={cue.mine || undefined} className={cn('text-base', cue.mine ? 'font-semibold' : 'text-white/85')}>
          <AccText text={cue.text} />
        </p>
      )}
    </div>
  );
};

/** Under a song's title in Live's lists: the artist, and the key with the artist's last word, so it is never alone on a line. All of one size, read from a stand: another key than the song's is bold, never larger than the artist. */
export const ArtistKey: React.FC<{ song: { artist?: string | null; key?: string | null; ownKey?: string | null }; className?: string; style?: React.CSSProperties }> = ({ song: { artist, key, ownKey }, className, style }) =>
  artist || key ? (
    <span data-artist-key className={cn('min-w-0 [&_[data-moved]]:text-[1em] [&_[data-moved]]:items-baseline [&_[data-moved]]:leading-[inherit] [&_[data-by]]:text-[1em]', className)} style={style}>
      {artist ? <SongPlace name={artist} songKey={key} own={ownKey ?? key} /> : <KeyTag own={ownKey ?? key!} inSet={key} />}
    </span>
  ) : null;

/**
 * The last song played out (live v2): "End of the setlist", how many songs were
 * played when this phone saw each to its end (else no number), and Exit Live, the one thing left to do. While its track still sounds Stop
 * comes first, so here Exit Live is plain (`sounding`). Nothing while it plays, nor when another song comes next.
 */
export const StageSetEnd: React.FC<{
  follow: FollowTempo;
  songs: LineSong[];
  index: number;
  skipped?: ReadonlySet<string>;
  /** The songs this phone followed to their end. */
  playedOut?: ReadonlySet<string>;
  onExit: () => void;
  accent: string;
  sounding?: boolean;
  /** Over the song, in no room of its own: no word moves for it, and it lies clear of the lit line. */
  over?: boolean;
  className?: string;
}> = ({ follow, songs, index, skipped, playedOut, onExit, accent, sounding, over, className }) => {
  const t = useT();
  const atRehearsal = useAtRehearsal();
  const frame = useFollowFrame(follow);
  const line = follow.v2 && frame?.status.kind === 'end' ? setlistLine(songs, index, skipped) : null;
  const shown = !!line && !line.next;
  const card = useClearOfLit(!!over && shown);
  if (!shown) return null;
  const seen = (s: LineSong) => !!s.id && !!playedOut?.has(s.id);
  const set = songs.filter((s) => !s.spare);
  const played = set.every((s) => seen(s) || (!!s.id && !!skipped?.has(s.id))) ? set.filter(seen).length : 0;
  const body = (
    <div ref={card} data-v2-set-end role="status" className={cn('rounded-[24px] bg-[#0E0E0E] border border-white/15 px-5 py-4 flex flex-wrap items-center gap-4', over ? 'absolute inset-x-0 top-0' : className)}>
      <div className="flex-1 min-w-[180px]">
        <p className="text-2xl font-semibold text-white">{t('End of the setlist')}</p>
        {played > 0 && <p className="bw-body-sm text-white/70">{played === 1 ? t('1 song played') : t('{n} songs played', { n: played })}</p>}
      </div>
      <button type="button" onClick={onExit} className={cn('min-h-14 px-6 rounded-full text-base font-semibold', sounding ? 'border border-white/40 text-white' : 'text-black')} style={sounding ? undefined : { backgroundColor: accent }}>
        {atRehearsal ? t('Exit rehearsal') : t('Exit Live')}
      </button>
    </div>
  );
  return over ? <div className={cn('relative h-0 shrink-0', className)}>{body}</div> : body;
};

/** The air between the card and what is beside it. */
const CARD_AIR = 8;

/** Where the card lies, from the top of its room: at the foot, or at the top when the lit line is at the foot; whole in both. */
export function cardTop(room: number, card: number, lit?: { top: number; bottom: number }): number {
  const foot = Math.max(0, room - card - CARD_AIR);
  if (!lit) return foot;
  const over = (top: number) => Math.max(0, Math.min(top + card + CARD_AIR, lit.bottom) - Math.max(top - CARD_AIR, lit.top));
  // The song is over: where both cover some of the line (the largest text), the one that covers less.
  return over(foot) <= over(0) ? foot : 0;
}

/**
 * A card laid over the song: at the foot of its room, over the buttons, and the song can be scrolled that much
 * further, so every word can be read. At the top while the lit line stands at the foot, until the song is scrolled by hand.
 */
function useClearOfLit(on: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const card = ref.current;
    const room = card?.parentElement;
    const column = room?.parentElement;
    if (!on || !card || !room || !column) return;
    const song = column.querySelector<HTMLElement>('[data-stage-song-body]');
    let byHand = false;
    const place = () => {
      const at = room.getBoundingClientRect().top;
      // At the largest text the page around it scrolls too: the foot is what is seen of it, over the buttons.
      let end = window.innerHeight;
      for (let box: HTMLElement | null = column; box; box = box.parentElement) {
        if (box === column || getComputedStyle(box).overflowY !== 'visible') end = Math.min(end, box.getBoundingClientRect().bottom);
      }
      const lit = byHand
        ? undefined
        : Array.from(column.querySelectorAll('[data-follow-now][data-line], [data-follow-now][data-cell], [data-follow-now][data-structure-section]'))
            .map((e) => e.getBoundingClientRect())
            .find((r) => r.height > 0);
      // The largest text on a narrow page: the card would take most of the song's room, so its words are held smaller.
      if (card.offsetHeight > (end - at) / 2) card.setAttribute('data-tight', '');
      card.style.top = `${Math.round(cardTop(end - at, card.offsetHeight, lit && { top: lit.top - at, bottom: lit.bottom - at }))}px`;
      // Only then: with more room under it the song would move by itself.
      if (song && byHand) song.style.paddingBottom = `${card.offsetHeight + 3 * CARD_AIR}px`;
    };
    place();
    // The line settles a moment after the last bar; from then on the card stays where it is.
    const settling = window.setInterval(place, 300);
    const settled = window.setTimeout(() => window.clearInterval(settling), 2000);
    const scrolled = () => {
      byHand = true;
      place();
    };
    column.addEventListener('wheel', scrolled, { passive: true });
    column.addEventListener('touchmove', scrolled, { passive: true });
    window.addEventListener('resize', place);
    return () => {
      window.clearInterval(settling);
      window.clearTimeout(settled);
      column.removeEventListener('wheel', scrolled);
      column.removeEventListener('touchmove', scrolled);
      window.removeEventListener('resize', place);
      if (song) song.style.paddingBottom = '';
    };
  }, [on]);
  return ref;
}

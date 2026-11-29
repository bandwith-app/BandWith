/**
 * Setlist awareness on the live screen (live v2, plan L5): the thin
 * "4/12 Harbor Lights · Next: Valerie" line, and the Up next card in the
 * last section (or the last 8 bars) with the next song's key, BPM and start
 * cue. Minimal chrome: the live redesign (plan part D) restyles them.
 */
import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { cueLength, isMyCue, resolveStartCue, setlistLine, type CueHow, type StartCue } from '@/lib/setlistAware';
import { keyLabel } from '@/lib/ireal';
import { useFollowFrame, type FollowTempo } from './StageFollow';

type T = ReturnType<typeof useT>;

export interface CrewMember {
  userId?: string;
  name: string;
  /** band_members.role: their instrument(s), free text. */
  instrument?: string | null;
}

interface LineSong {
  id?: string;
  title: string;
  key?: string;
  bpm?: number;
  startCue?: Record<string, unknown>;
  setlistStartCue?: Record<string, unknown>;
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
 */
export function cueWords(cue: StartCue | null, me: CrewMember | undefined, crew: CrewMember[], t: T): { text: string; mine: boolean } | null {
  if (!cue) return null;
  const mine = isMyCue(cue, { userId: me?.userId, instrument: me?.instrument });
  const named = cue.who?.userId ? crew.find((m) => m.userId === cue.who!.userId)?.name : undefined;
  const who = mine ? null : named ?? cue.who?.instrument ?? null;
  const parts = [cue.how ? howText(cue.how, t) : null, cue.first ? t('on {chord}', { chord: cue.first }) : null, lengthText(cue, t), cue.note ?? null].filter(
    (x): x is string => !!x,
  );
  const body = parts.join(' · ');
  const head = mine ? t('You start') : who ? t('{who} starts', { who }) : null;
  if (!head && !body) return null;
  return { text: head ? (body ? `${head}: ${body}` : head) : body, mine };
}

/** "4/12 Harbor Lights · Next: Valerie"; a tap opens the setlist (following goes on). */
export const StageNowNext: React.FC<{
  songs: LineSong[];
  index: number;
  skipped?: ReadonlySet<string>;
  onOpen?: () => void;
  className?: string;
}> = ({ songs, index, skipped, onOpen, className }) => {
  const t = useT();
  const line = setlistLine(songs, index, skipped);
  if (!line) return null;
  const text = line.struck ? `${t('Struck')} · ${line.title}` : `${line.position}/${line.total} ${line.title}`;
  const next = line.next ? t('Next: {title}', { title: line.next.title }) : t('Last song');
  return (
    <button
      type="button"
      data-now-next
      onClick={onOpen}
      aria-label={`${text} · ${next}. ${t('Open the setlist')}`}
      className={cn('w-full min-h-11 flex items-center gap-2 text-left bw-label-xs text-white/70 truncate', className)}
    >
      <span className="text-white truncate">{text}</span>
      <span aria-hidden>·</span>
      <span className="truncate">{next}</span>
    </button>
  );
};

/** In the last section (or 8 bars): the next song, its key, BPM and how it starts. */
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
  if (!follow.v2 || !frame?.upNext) return null;
  const line = setlistLine(songs, index, skipped);
  const next = line?.next ? songs[line.next.index] : null;
  if (!next) return null;
  const cue = cueWords(resolveStartCue(next.startCue, next.setlistStartCue), me, crew, t);
  const facts = [keyLabel(next.key) ? t('Key {key}', { key: keyLabel(next.key)! }) : null, next.bpm ? t('{bpm} BPM', { bpm: next.bpm }) : null].filter(Boolean);
  return (
    <div data-up-next role="status" className={cn('rounded-2xl border border-white/20 bg-black px-4 py-3', className)}>
      <p className="bw-label-xs text-white/60">{t('Up next')}</p>
      <p className="text-xl font-semibold text-white truncate">{next.title}</p>
      {facts.length > 0 && <p className="bw-label-xs text-white/70">{facts.join(' · ')}</p>}
      {cue && (
        <p data-cue-mine={cue.mine || undefined} className={cn('mt-1 text-base', cue.mine ? 'font-semibold' : 'text-white/80')} style={cue.mine ? { color: accent } : undefined}>
          {cue.text}
        </p>
      )}
    </div>
  );
};

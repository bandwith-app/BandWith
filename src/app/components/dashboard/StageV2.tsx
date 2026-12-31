/**
 * Live v2 chrome (plan part D, owner's choice 28 Nov: "A con la colonna di B
 * sugli schermi grandi"). Phones and the closed Duo: one line on top (song ·
 * next · section bar · Options), a labelled transport at the bottom
 * (Prev · state · Next), everything else in one Options sheet.
 *
 * Every control is at least 56 px. Words on every button.
 */
import { lastOf } from './StageSetlist';
import { FIT, FitText } from '@/app/components/bw/FitText';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { semitoneLabel, transposeKey } from '@/lib/transpose';
import { setShift } from '@/lib/songPage/setKeys';
import { accidentals } from '@/lib/ireal';
import { DotLine, KeyTag, drawnKey, useSetKeySpoken } from '@/app/components/songs/reading/SetKey';
import { usePagesShown } from '@/lib/songPage/pagesShown';
import { AccText, NoteText } from '@/app/components/ui/Accidentals';
import { ArrowLeft, Check, ArrowRight, ChevronDown, ChevronLeft, ChevronRight, Loader2, Minus, Pause, Play, Plus, Square, X } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { BwSheet } from '@/app/components/bw/Screen';
import { setlistLine } from '@/lib/setlistAware';
import { availableViews, type SongContent, type SongView } from '@/lib/songFormat';
import type { TransportState } from '@/lib/liveTransport';
import { songViewLabel } from '@/app/components/ui/SongViews';
import { keepDarkPages, useDarkPages, usePageSize, useReadSize } from '@/lib/songPage/pageLook';
import { peekSecondsLeft } from '@/lib/followPeek';
import { useCountBeat } from './countBeat';
import { FollowLeaderButtons, useChordAnticipation, useFollowFrame, useSimplifiedChords, type FollowTempo } from './StageFollow';
import { usePersonalScope } from '@/app/components/songs/PersonalLayer';
import { watchSize } from '@/lib/watchSize';
import { useMediaQuery } from '@/app/hooks/useMediaQuery';
import { useNoStrayTaps } from './useNoStrayTaps';
import { StepButton, StepHint, useStepHint } from './StageStep';
import { useAtRehearsal } from '@/lib/atRehearsal';
import { LockSign } from '@/app/components/livelock/LiveLockBits';

const MONO: React.CSSProperties = { fontFamily: 'var(--font-mono)' };
const pad2 = (n: number) => String(n).padStart(2, '0');

// ── the strip ─────────────────────────────────────────────────────────────

interface StripSong {
  id?: string;
  title: string;
  setNumber?: number;
  setName?: string;
  spare?: boolean;
}

/** The words of LiveStatus when it isn't who leads. `elsewhere`: the song shown isn't the one played, so where the band is in it isn't drawn. */
export interface StripStatus {
  text: string;
  lit: boolean;
  elsewhere?: boolean;
}

/**
 * Lines the strip's title may take for the strip's content width: three under
 * 320 px, where the strip stacks (the closed Duo on its side has room below),
 * two elsewhere (phones: the lyrics need the height).
 */
export const stripTitleLines = (width: number): 2 | 3 => (width > 0 && width < 320 ? 3 : 2);

/** The strip's content width, as its @container queries see it. */
function useContentWidth(ref: React.RefObject<HTMLElement | null>, mounted: boolean): number {
  const [width, setWidth] = useState(0);
  // `mounted`: the element may come later (no song yet, then one): measure it then (review on #585).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    return watchSize(el, () => {
      const cs = getComputedStyle(el);
      const now = el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
      // Out of sight it has none: as it was.
      setWidth((was) => now || was);
    });
  }, [ref, mounted]);
  return width;
}

/** The section bar: one segment per section, the one playing lit. */
export const StageV2SectionBar: React.FC<{ follow: FollowTempo; accent: string; className?: string }> = ({ follow, accent, className }) => {
  const t = useT();
  const frame = useFollowFrame(follow);
  const sections = follow.ctx?.timeline.sections ?? [];
  if (sections.length < 2) return <div aria-hidden className={cn('h-1', className)} />;
  const at = frame?.section ?? -1;
  const label = at >= 0 && at < sections.length ? sections[at].label : null;
  return (
    <div
      data-section-bar
      role="img"
      aria-label={label ? t('Section {n} of {total}: {name}', { n: at + 1, total: sections.length, name: label }) : sections.length === 1 ? t('{n} section', { n: 1 }) : t('{n} sections', { n: sections.length })}
      className={cn('flex gap-1 h-1', className)}
    >
      {sections.map((s, i) => (
        <span
          key={i}
          data-now={i === at || undefined}
          className="h-full rounded-full"
          style={{
            flexGrow: Math.max(1, s.length),
            flexBasis: 0,
            backgroundColor: i === at ? accent : i < at ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.15)',
          }}
        />
      ))}
    </div>
  );
};

/**
 * "04/12 SUPERSTITION  NEXT VALERIE ⌄  [Options]". While peeking: "Looking
 * 06/12 …" with Stay here; on your own: the "On your own" chip.
 */
/**
 * Who leads, or "Offline" ("Offline · Bluetooth", "Offline · 21:40"), in the one place
 * that is always there: when the signal drops only the words change, and the song under them stays where it is.
 */
/** A phone, or the closed Duo, on its side: the song's name and the transport stand beside the music (StageMode's own grid). */
export const useSideways = () => useMediaQuery('(max-height: 520px) and (min-width: 600px)');

export const LiveStatus: React.FC<{ text: string; offline: boolean; lit: boolean; accent: string; className?: string; room?: string; /** With `room`: its words at the left of it, right after what comes before (else at the right edge). */ start?: boolean; /** Never cut: it wraps. */ whole?: boolean; /** The song's place, before the words: always whole, they show only where they fit whole too. */ where?: string }> = ({ text, offline, lit, accent, className, room, start, whole, where }) => {
  // `start`: its words wrap in the room kept for them, so the row they are in never needs another line (iPad, 12-27: "Offline · 1:10 AM" moved the song 42 px).
  const wraps = whole || (!!room && start);
  const words = where ? (
    <>
      <span data-v2-where className="bw-num text-[15px] shrink-0">{where}</span>
      {/* One line high: words with no room beside the number go to the line under, unseen (R6: "VORSCHAU · 02/…"). In large text on a phone they never have it. */}
      <span className={cn('min-w-0 flex-1 flex flex-wrap items-center leading-[1.5]', !wraps && 'h-[calc(1.5em*var(--bw-text-scale,1))] overflow-hidden')}>
        <span aria-hidden className="w-0 h-[calc(1.5em*var(--bw-text-scale,1))]" />
        <span className={cn('inline-flex items-center gap-1.5', wraps ? 'text-balance' : 'whitespace-nowrap [@media(max-width:599px)]:[.bw-large-text_&]:sr-only')}>
          <span aria-hidden className={wraps ? undefined : '[@media(max-width:599px)]:[.bw-large-text_&]:hidden'}>·</span>
          {text}
        </span>
      </span>
    </>
  ) : (
    <>
      <span aria-hidden className="w-2 h-2 rounded-full shrink-0" style={lit && !offline ? { backgroundColor: accent } : { boxShadow: 'inset 0 0 0 1.5px rgba(255,255,255,0.7)' }} />
      {/* (In a room of their own the row may wrap, for the lock's sign: the words take what is beside the dot, else a long line went under it and the song moved down.) */}
      <span className={cn('min-w-0', wraps ? 'text-balance' : 'truncate', !!room && start && 'grow basis-[7em]')}>{text}</span>
    </>
  );
  return (
    <span data-v2-status {...(offline ? { 'data-v2-offline': '' } : {})} className={cn('min-w-0 max-w-full bw-label-xs text-white/80', !wraps && 'whitespace-nowrap', room ? 'inline-grid items-center' : 'inline-flex items-center gap-1.5', className)} style={MONO}>
      {room ? (
        <>
          {/* As wide as the longest of its words, so nothing wraps when they change; what is said stands at the right edge (`start`: at the left). */}
          <span className={cn('items-center gap-1.5 [grid-area:1/1]', start ? 'flex flex-wrap w-0 min-w-full' : 'inline-flex min-w-0 max-w-full justify-self-end')}>
            {words}
            {/* Inside the words' own room: a column of its own would narrow it and push the words of the song down. */}
            {start && <LockSign />}
          </span>
          {/* `start`: as tall too, where even that wraps (200% text), so Play adds no line. */}
          <span aria-hidden data-room={room} className={cn('invisible pl-3.5 [grid-area:1/1] after:content-[attr(data-room)]', start ? 'text-balance' : 'h-0 overflow-hidden whitespace-nowrap')} />
        </>
      ) : (
        words
      )}
      {/* Beside the words, not on a line of its own, where they stand in a room of their own. */}
      {!(room && start) && <LockSign className={room ? '[grid-area:1/2]' : undefined} />}
    </span>
  );
};

/** What is said beside the song's name: "E♭m · 120 BPM", "D (+2) · 120 BPM" in another key for this setlist, "My key D · …" when I moved it. */
export interface V2Facts {
  shown: React.ReactNode;
  said: string;
  /** "D, 2 semitones up from C": only when the setlist plays it in another key. */
  setKey?: string | null;
}

/** What Live says of a song beside its name, on every screen of the stage. `mine`: how far I moved it. */
/** `count`: "Count-in · 100 BPM", in the tempo's place, for who has a Play (it has one line). */
export function useSongFacts(song: { ownKey?: string; key?: string; bpm?: number; score?: Parameters<typeof usePagesShown>[0] } | undefined, keyHere: string | null, mine: number, count?: string, /** A set-up track playing: the part and what comes, after the key, in place of the tempo. */ part?: string[] | null, /** All it can say while the song plays (useTrackPartRoom). */ room?: string[][] | null) {
  const t = useT();
  const spoken = useSetKeySpoken();
  const pagesShown = usePagesShown(song?.score);
  const shownKey = keyHere ? transposeKey(keyHere, mine) : null;
  const setKey = song?.ownKey && song.key ? spoken(song.ownKey, song.key) : null;
  const bpm = count ?? (song?.bpm ? t('{bpm} BPM', { bpm: song.bpm }) : null);
  // An uploaded page can't follow another key: which one it is printed in, right after the one being played.
  const printedKey = song?.ownKey ?? keyHere;
  const pages = pagesShown && printedKey && shownKey && setShift(shownKey, printedKey) ? t('Pages in {key}', { key: drawnKey(printedKey) }) : null;
  const keySaid = !shownKey ? null : mine ? `${t('My key')} ${spoken(printedKey!, shownKey)}` : (setKey ?? accidentals(shownKey));
  const tail = part ?? [bpm];
  const line = (says: (string | null | undefined)[]) => (
    <DotLine
      facts={[
        shownKey && <React.Fragment key="key">{mine ? `${t('My key')} ` : ''}<KeyTag own={printedKey!} inSet={shownKey} /></React.Fragment>,
        pages && <AccText key="pages" text={pages} />,
        ...says,
      ]}
    />
  );
  const facts: V2Facts | null = keySaid || tail[0] ? {
    said: [keySaid, pages, ...tail].filter(Boolean).join(' · '),
    setKey,
    // Each whole, on a second line when one isn't enough (German on a small phone).
    shown: room ? (
      // All in one place: as tall as the longest, whichever is said.
      <span className="grid">
        <span className="[grid-area:1/1]">{line(tail)}</span>
        {room.map((r, i) => <span key={i} data-part-room aria-hidden className="invisible [grid-area:1/1]">{line(r)}</span>)}
      </span>
    ) : line(tail),
  } : null;
  return { facts, shownKey, printedKey };
}

export const StageV2Strip: React.FC<{
  songs: StripSong[];
  index: number;
  skipped?: ReadonlySet<string>;
  mode?: 'following' | 'peeking' | 'own';
  peekUntil?: number | null;
  onStay?: () => void;
  onSetlist: () => void;
  onOptions?: () => void;
  /** Leave Live: a small X beside Options (audit 12-15 C-11, Exit was only inside the Options sheet). */
  onExit?: () => void;
  /** The stage manager's own screen goes back to Live, it doesn't leave it: an arrow, in the same place. */
  exitBack?: string;
  /** What this screen is or does, in place of who leads (the stage manager: "Cued · not sent"). */
  status?: StripStatus;
  follow: FollowTempo;
  accent: string;
  /** Not connected: its words, in place of who leads (null online). */
  offline?: string | null;
  /** The song on screen was removed from the setlist: said in place of who leads, so nothing under it moves. */
  removed?: boolean;
  /** This phone leads the band. */
  leader?: boolean;
  /** Who leads, when known. */
  leaderName?: string | null;
  facts?: V2Facts | null;
  className?: string;
}> = ({ songs, index, skipped, mode, peekUntil, onStay, onSetlist, onOptions, onExit, follow, accent, offline, removed, leader = false, leaderName, facts, exitBack, status, className }) => {
  const t = useT();
  const atRehearsal = useAtRehearsal();
  const root = useRef<HTMLDivElement>(null);
  const sideways = useSideways();
  const line = setlistLine(songs, index, skipped);
  const titleLines = stripTitleLines(useContentWidth(root, !!line));
  if (!line) return null;
  const peeking = mode === 'peeking' && !!peekUntil;
  const where = line.spare ? t('Spares') : `${pad2(line.position)}/${pad2(line.total)}`;
  return (
    <div ref={root} data-v2-strip className={cn('@container flex flex-col gap-2 shrink-0', className)}>
      <div data-v2-strip-row className={cn('flex gap-2 min-h-14', sideways ? 'items-start' : 'items-center')}>
        {peeking && <PeekRing until={peekUntil!} accent={accent} size={36} />}
        <button
          type="button"
          onClick={() => {
            haptic.tap();
            onSetlist();
          }}
          aria-label={t('{where} {title}. {next}. Open the setlist', {
            where,
            title: facts?.setKey ? `${line.title}, ${facts.setKey}` : line.title,
            next: [line.ends && lastOf(t, line.ends, songs[index]), line.next ? t('Next: {title}', { title: line.next.title }) : t('Last song')].filter(Boolean).join('. '),
          })}
          aria-description={facts?.said}
          className="flex-1 min-w-0 min-h-14 flex items-center gap-3 text-left"
        >
          <span className="flex flex-col min-w-0 flex-1">
            {/* Always here, above the title: a change of leader or of signal never moves the song. */}
            <LiveStatus
              where={peeking ? where : undefined}
              text={offline ?? status?.text ?? (peeking ? t('Looking') : removed ? t('Removed from the setlist') : leader ? t('Leading') : mode === 'own' ? t('On your own') : leaderName ? t('Following {name}', { name: leaderName }) : t('Following'))}
              offline={!!offline}
              lit={status ? status.lit : leader || mode === 'following' || !mode}
              accent={accent}
              whole={sideways || !!status?.elsewhere}
            />
            {/* The title has priority: up to two lines; in a narrow strip (under 320 px, the
                closed Duo on its side) the number goes above it so the title gets the width,
                and a third line (stripTitleLines).
                Whole words only: a long one makes the type smaller (12-14: "SEPTEMBE / R"). */}
            <span data-v2-number-title className="flex items-baseline gap-2 min-w-0 @max-[320px]:flex-col @max-[320px]:items-stretch @max-[320px]:gap-0">
              {!peeking && (
                <span className="bw-num text-[15px] text-white/60 shrink-0" style={MONO}>
                  {where}
                </span>
              )}
              <FitText
                data-v2-strip-title
                text={line.title}
                sizes={FIT.strip}
                maxLines={titleLines}
                wholeWords
                className={cn('font-semibold uppercase text-white leading-tight', line.struck && 'line-through text-white/50')}
              />
            </span>
            {/* Under the title, so the title keeps the whole width. */}
            {!peeking && (
              <span className="flex flex-wrap items-center gap-x-3 min-w-0 bw-label-xs text-white/60" style={MONO}>
                {facts && (
                  <span data-v2-strip-facts data-v2-facts className="normal-case text-white min-w-0 max-w-full">
                    {facts.shown}
                  </span>
                )}
                {/* One line, the same height for every song: the next title may be cut, the words before it never. */}
                <span data-v2-strip-next data-one-row className="flex [container-type:inline-size] items-center gap-1 min-w-0 max-w-full basis-full @min-[700px]:basis-0 @min-[700px]:grow">
                  {line.ends ? (
                    <>
                      {/* The next song's name matters more than the set's. Where the line is short of letters the
                          set's end is said in two words and "Next" is its arrow; a long set name is cut first. */}
                      <span className={cn('@max-[26em]:hidden', songs[index]?.setName ? 'min-w-[7em] truncate [flex-shrink:999]' : 'shrink-0 whitespace-pre')}>{lastOf(t, line.ends, songs[index])}</span>
                      <span aria-hidden data-short={t('Set end')} className="hidden @max-[26em]:block shrink-0 whitespace-pre before:content-[attr(data-short)]" />
                      {line.next && (
                        <>
                          <span className="shrink-0 whitespace-pre @max-[32em]:hidden">{` · ${t('Next', { context: 'song' })} · `}</span>
                          <ArrowRight className="w-3.5 h-3.5 shrink-0 hidden @max-[32em]:block" aria-hidden />
                        </>
                      )}
                    </>
                  ) : line.next ? (
                    // At the largest text its arrow is enough: "SIGUIENTE · H…" didn't say which song.
                    <>
                      <span className="shrink-0 whitespace-pre @max-[14em]:sr-only">{`${t('Next', { context: 'song' })} · `}</span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0 hidden @max-[14em]:block" aria-hidden />
                    </>
                  ) : (
                    <span className="shrink-0">{t('Last song')}</span>
                  )}
                  {line.next && <span data-v2-next-title data-preview className="min-w-0 truncate">{line.next.title}</span>}
                  <ChevronDown className="w-4 h-4 shrink-0" aria-hidden />
                </span>
              </span>
            )}
          </span>
        </button>
        {/* On its side there is no room beside the title, but plenty under Options. */}
        <div data-v2-strip-buttons className={cn('flex items-center gap-2', sideways && 'flex-col')}>
        {peeking && onStay ? (
          <button
            type="button"
            onClick={() => {
              haptic.tap();
              onStay();
            }}
            className="shrink-0 min-h-14 px-4 rounded-full border border-white/40 text-white bw-label-xs"
            style={MONO}
          >
            {t('Stay here')}
          </button>
        ) : (
          onOptions && <OptionsButton onPress={onOptions} />
        )}
        {onExit && (
          <button
            type="button"
            onClick={() => {
              haptic.tap();
              onExit();
            }}
            aria-label={exitBack ?? (atRehearsal ? t('Exit rehearsal') : t('Exit Live'))}
            // Not in a narrow strip (under 320 px, the closed Duo on its side): there the title needs the
            // width (CI 12-16: "SUPERSTITIO / N"), and Exit Live stays in Options.
            data-v2-strip-exit
            className={cn('shrink-0 w-11 h-11 flex items-center justify-center rounded-full border border-white/40 text-white', !sideways && '@max-[320px]:hidden')}
          >
            {exitBack ? <ArrowLeft className="w-5 h-5" aria-hidden /> : <X className="w-5 h-5" aria-hidden />}
          </button>
        )}
        </div>
      </div>
      <span role="status" className="sr-only">{offline ?? ''}</span>
      {status?.elsewhere ? <div aria-hidden className="h-1" /> : <StageV2SectionBar follow={follow} accent={accent} />}
    </div>
  );
};

export const OptionsButton: React.FC<{ onPress: () => void; className?: string }> = ({ onPress, className }) => {
  const t = useT();
  return (
    <button
      type="button"
      data-v2-options
      onClick={() => {
        haptic.tap();
        onPress();
      }}
      aria-label={t('Options')}
      className={cn('shrink-0 w-14 h-14 flex items-center justify-center rounded-full bg-white/10 text-white', className)}
    >
      <OptionsGlyph />
    </button>
  );
};

/** Three sliders (the Options glyph), drawn: no icon of the set fits. */
export const OptionsGlyph = () => (
  <svg aria-hidden width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
    <circle cx="16" cy="6" r="2" />
    <circle cx="10" cy="12" r="2" />
    <circle cx="18" cy="18" r="2" />
  </svg>
);

/** The ring that counts back to live. */
export const PeekRing: React.FC<{ until: number; accent: string; size?: number; total?: number }> = ({ until, accent, size = 40, total = 8_000 }) => {
  const now = useNow(250);
  const left = Math.max(0, until - now);
  const seconds = peekSecondsLeft({ mode: 'peeking', until }, now);
  const r = size / 2 - 3;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative shrink-0 inline-flex items-center justify-center" style={{ width: size, height: size }} aria-hidden>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="3" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={accent} strokeWidth="3" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, left / total))} strokeLinecap="round" />
      </svg>
      <span className="absolute bw-num text-[13px] text-white" style={MONO}>
        {seconds}
      </span>
    </span>
  );
};

function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

// ── the transport ─────────────────────────────────────────────────────────

/**
 * "Play in sync" beside Stop and Options, where the bar is not wide (a tablet's column, the Duo like a laptop): all the line it
 * needs while there is room, else its two lines, and Previous is its arrow where even they don't fit. On one line always, Options went
 * off the screen (in Spanish, Dec 28).
 */
const PLAY_WRAPS = {
  bar: '@min-[440px]:@max-[800px]:grid-cols-[minmax(min-content,1fr)_minmax(min-content,max-content)_minmax(min-content,1fr)_minmax(min-content,1fr)_auto]',
  words: '@min-[800px]:whitespace-nowrap',
  /** Only the unseen words make the room: what the button says now (Pause and the bar it is at, Resume) never moves Stop. */
  main: '@min-[440px]:[&>:first-child]:[contain:inline-size]',
  prev: '@max-[640px]:hidden @max-[800px]:[.bw-large-text_&]:hidden',
};
/** "From the top" with Options in a narrow bar (the Duo as a book): its words have all the room ("DALL’INIZ…", Dec 31). */
const AGAIN_TIGHT = { sign: '@min-[300px]:@max-[560px]:hidden', words: '@min-[300px]:@max-[560px]:text-[13px] @min-[300px]:@max-[560px]:leading-tight' };
/** The bar's calm buttons (Prev, Next, the stage manager's Stop). */
/** The corners of every button of the bar. */
export const BAR_SHAPE = 'rounded-[28px]';
export const BAR_SIDE = 'min-h-16 min-w-0 px-3 rounded-[28px] bg-white/10 text-white flex items-center justify-center gap-2 bw-button-sm @min-[440px]:text-[16px] disabled:opacity-40';

/** Prev · state · Next (· Options on wide screens). */
export const StageV2Transport: React.FC<{
  state: TransportState;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  /** A song plays: Prev and Next are held. `at`: the song looked at. */
  held?: boolean;
  at?: number;
  /** A pedal pressed short meanwhile: the same words as a short press on Next. */
  told?: boolean;
  onPlay: () => void;
  /** Rehearsals: Pause; paused, Resume (from `place`) and From the top. */
  onPause?: () => void;
  onResume?: () => void;
  place?: string;
  onFollow: () => void;
  onStayOwn: () => void;
  /** Nobody leads and this phone may. */
  onTake?: () => void;
  /** Under Play, when it starts another song than the one on screen: which. */
  playHint?: string;
  /** Somebody in the band counts: said on a line of its own over the bar, whole at every width (walk 8, C3). */
  onTheOne?: string;
  /** Play in one line: "Play", the stage manager's "Play in sync", and all it says out loud. */
  play?: { label: string; spoken: string; again?: boolean };
  /** The longest thing Play says in this bar ("Play in sync"): its room whatever it says now, on two lines where the bar is not wide (PLAY_WRAPS). */
  playRoom?: string;
  /** Beside the main button: Stop, to hold, for who leads and the stage manager. On a wide bar the four fill it, as wide as each other (the main one never less than its words); whatever it says, what is around it stays where it is. */
  beside?: React.ReactNode;
  /** In the place of the song before (the stage manager without sound: Pause stays in reach). */
  prevAs?: React.ReactNode;
  /** Under Stop / Following: "Band follows", "Track + band". */
  hint?: React.ReactNode;
  /** The leader's first name, as in the strip: "Leo leads" under Following. */
  leaderName?: string | null;
  /** Somebody in the band counts in (bands.count_in_by). */
  byBand?: boolean;
  onOptions?: () => void;
  accent: string;
  className?: string;
  style?: React.CSSProperties;
}> = ({ byBand, onTheOne, state, canPrev, canNext, onPrev, onNext, held = false, at, told = false, onPlay, onPause, onResume, place, onFollow, onStayOwn, onTake, playHint, play, playRoom, beside, prevAs, hint, leaderName, onOptions, accent, className, style }) => {
  const t = useT();
  const step = useStepHint(held);
  const playWraps = !!(beside && onOptions && playRoom);
  // Sized by its own width (a pane, a page of the Duo, the Deck), not the window's: under
  // 560 px Prev / Next are icons only (their names stay in aria-label) and the main button
  // gets the room; its hint wraps instead of being cut.
  // The main button had the keyboard, and now says only what is true (Count-in, Playing): the keyboard goes on to Stop.
  // (Not after a finger or a mouse: a pedal's key would then stop the song.)
  const bar = useRef<HTMLDivElement>(null);
  const keyed = useRef<Element | null>(null);
  const pointed = useRef(false);
  useLayoutEffect(() => {
    if (state.kind !== 'going' || !keyed.current || keyed.current.isConnected) return;
    if (document.activeElement && document.activeElement !== document.body) keyed.current = null;
    const stop = bar.current?.querySelector<HTMLButtonElement>('[data-main-room] ~ button:not(:disabled)');
    if (!keyed.current || !stop) return;
    keyed.current = null;
    stop.focus({ preventScroll: true });
  });
  return (
    <div
      ref={bar}
      data-v2-transport
      // It says the count (CountCell): no strip over the song then.
      data-count-bar={(state.kind === 'going' && state.counting) || ['following', 'follow', 'back', 'alone'].includes(state.kind) ? '' : undefined}
      data-with-stop={beside ? '' : undefined}
      data-paused={state.kind === 'paused' || undefined}
      data-with-options={onOptions ? '' : undefined}
      style={style}
      // Over the song: a lit line that reaches under the bar never takes its taps.
      className={cn('@container relative z-10 shrink-0', className)}
      onPointerDownCapture={() => {
        pointed.current = true;
        keyed.current = null;
      }}
      onPointerUpCapture={() => (pointed.current = false)}
      onFocusCapture={(e) => (keyed.current = !pointed.current && e.target.hasAttribute('data-state') ? e.target : null)}
      onBlurCapture={() => {
        keyed.current = null;
        pointed.current = false;
      }}
    >
      <StepHint show={step.told || told} />
      {/* Its room stays while the song goes: nothing above the bar moves. */}
      {onTheOne && (
        <p data-on-the-one className={cn('bw-button-sm text-[14px] @min-[440px]:text-[16px] text-center text-balance text-white/80 px-2 pb-2', state.kind !== 'play' && 'invisible')} style={MONO}>
          {onTheOne}
        </p>
      )}
      <div
        className={cn(
          'grid gap-2 items-stretch',
          // Under 300 px (the closed Duo on its side) Prev / Next are 48 px (still over the 44 px
          // touch target) so the state's words fit: "AGUARDANDO" needed 74 px of 59 (Codex on #585).
          // With Options in the bar, from 380 px (the book pose: "FORTSETZEN" at 200% text).
          beside
            ? cn('grid-cols-[repeat(4,minmax(min-content,1fr))] @min-[440px]:gap-1.5 @max-[440px]:grid-cols-[3.5rem_minmax(0,1fr)_3.5rem] @max-[380px]:grid-cols-[3rem_minmax(0,1fr)_3rem]', onOptions && 'grid-cols-[repeat(4,minmax(min-content,1fr))_auto] @max-[440px]:grid-cols-[3.5rem_minmax(0,1fr)_3.5rem_auto] @max-[380px]:grid-cols-[3rem_minmax(0,1fr)_3rem_auto]', playWraps && PLAY_WRAPS.bar, state.kind === 'paused' && '@min-[440px]:items-end')
            : onOptions
            ? 'grid-cols-[1fr_minmax(0,2fr)_1fr_auto] @max-[560px]:grid-cols-[3.5rem_minmax(0,1fr)_3.5rem_auto] @max-[380px]:grid-cols-[3rem_minmax(0,1fr)_3rem_auto]'
            : 'grid-cols-[1fr_minmax(0,2fr)_1fr] @max-[560px]:grid-cols-[3.5rem_minmax(0,1fr)_3.5rem] @max-[300px]:grid-cols-[3rem_minmax(0,1fr)_3rem]',
        )}
      >
      {prevAs ?? <StepButton
        held={held}
        at={at}
        disabled={!canPrev}
        onStep={onPrev}
        onShortPress={step.tell}
        label={t('Previous song')}
        className={BAR_SIDE}
      >
        <ChevronLeft className="w-6 h-6 shrink-0" />
        <span className={cn('@max-[560px]:hidden', playWraps && PLAY_WRAPS.prev)} style={MONO}>
          {t('Prev')}
        </span>
      </StepButton>}
      <MainCell tight={!!onOptions} beside={beside} play={playWraps ? playRoom : play?.label} again={!playWraps && play?.again && !playHint} pause={!!onPause} paused={state.kind === 'paused'} wraps={playWraps}>
      <StateButton tight={!!onOptions} byBand={byBand} state={state} onPlay={onPlay} onPause={onPause} onResume={onResume} place={place} onFollow={onFollow} onStayOwn={onStayOwn} onTake={onTake} playHint={playHint} play={play} hint={hint} leaderName={leaderName} accent={accent} wrapSub={!!beside} wrapPlay={playWraps} />
      </MainCell>
      <StepButton
        held={held}
        at={at}
        disabled={!canNext}
        onStep={onNext}
        onShortPress={step.tell}
        label={t('Next song')}
        className={BAR_SIDE}
      >
        <span className="@max-[560px]:hidden" style={MONO}>
          {t('Next')}
        </span>
        <ChevronRight className="w-6 h-6 shrink-0" />
      </StepButton>
      {onOptions && <OptionsButton onPress={onOptions} className="self-end w-16 h-16 @max-[560px]:w-14" />}
      </div>
    </div>
  );
};

/**
 * Paused there is one more button, and nothing to stop: From the top has Stop's place, so Resume stands where Pause was and the
 * bar is as tall as while the song played (walk 13: it was twice as tall, and the words moved). The stage manager's file can still
 * be ended: from Options, or, on a phone (its bar has none), with Stop's sign.
 */
const PAUSED_ROW = '[&>button:disabled]:hidden @min-[440px]:gap-1.5 @min-[440px]:[&>button]:grow-0 [&_[data-stop-word]]:hidden';
/** On the stage manager's wide bar the two columns are as wide as their words: they are measured as while the song plays (PausedRoom). */
const PAUSED_OVER = '@min-[440px]:row-start-1 @min-[440px]:col-start-2 @min-[440px]:col-span-2 @min-[440px]:[contain:inline-size]';
/**
 * `data-one-row`: large text finds room for "Pause" elsewhere (wholeWords.ts), or Stop went under it as the song started (the Duo as a book).
 * The main button, and what stands beside it in the same place. `play`: Play's words; they, "Count-in", "Playing" and (in the narrowest) "Pause" are
 * all there, unseen, under what it says now: it is as wide and as tall for each, so Stop never moves. In the narrowest bars
 * (the closed Duo on its side) Play's longest word may not fit beside Stop ("SYNCHRON"): Stop is then over it, in each state.
 */
const MainCell: React.FC<{ beside?: React.ReactNode; play?: string; again?: boolean; tight?: boolean; pause?: boolean; paused?: boolean; wraps?: boolean; children: React.ReactNode }> = ({ beside, play, again, tight, pause, paused, wraps, children }) => {
  const t = useT();
  if (!beside) return <>{children}</>;
  const words = 'bw-button-sm @min-[440px]:text-[16px]';
  const rooms = (
    <>
      {play && (
        <span aria-hidden data-play-room data-again={again || undefined} className="invisible min-w-0 flex items-center gap-2 px-3 @max-[300px]:px-2">
          <Play className={cn('w-6 h-6 shrink-0 @max-[300px]:hidden', again && tight && AGAIN_TIGHT.sign)} />
          <span data-play-words className={cn(words, again ? cn('whitespace-normal', tight && AGAIN_TIGHT.words) : wraps ? PLAY_WRAPS.words : '@min-[440px]:whitespace-nowrap')} style={MONO}>{play}</span>
        </span>
      )}
      {pause && (
        <span aria-hidden data-play-room className="invisible min-w-0 @min-[300px]:hidden flex items-center px-2">
          <span className={words} style={MONO}>{t('Pause')}</span>
        </span>
      )}
      {[t('Count-in'), t('Playing')].map((x) => (
        <span key={x} aria-hidden data-play-room className={cn('invisible min-w-0 flex items-center justify-center', SAYS_ONLY)}>
          <span className={words} style={MONO}>{x}</span>
        </span>
      ))}
    </>
  );
  return (
    <>
    {paused && wraps && (
      <>
        <span aria-hidden className="invisible h-0 overflow-hidden hidden @min-[440px]:grid row-start-1 col-start-2 grid-cols-[minmax(min-content,1fr)] [&>*]:[grid-area:1/1]">{rooms}</span>
        <span aria-hidden className="invisible h-0 overflow-hidden hidden @min-[440px]:flex row-start-1 col-start-3 gap-2 px-3">
          <Square className="w-5 h-5 shrink-0" />
          <span className="bw-button-sm text-[16px] @max-[640px]:[.bw-large-text_&]:hidden" style={MONO}>{t('Stop')}</span>
        </span>
      </>
    )}
    <div data-one-row className={cn('min-w-0 flex @max-[300px]:flex-wrap-reverse items-stretch gap-2', paused ? cn(PAUSED_ROW, tight && '[&>button]:hidden', wraps ? PAUSED_OVER : '@min-[440px]:col-span-2') : '@min-[440px]:contents')}>
      <div data-main-room className={cn('flex-[999_1_0%] min-w-0 @max-[300px]:min-w-min max-w-full grid items-stretch grid-cols-[minmax(min-content,1fr)] @max-[440px]:grid-cols-[minmax(0,1fr)] @max-[300px]:grid-cols-[minmax(min-content,1fr)] [&>*]:[grid-area:1/1]', wraps && PLAY_WRAPS.main)}>
        {children}
        {rooms}
      </div>
      {beside}
    </div>
    </>
  );
};

/**
 * The count, in the main button's place, as tall as the bar: 1, 2, 3, 4, read from a stand a step or two away. Beside it,
 * what comes first (in a wider bar the first chord is large next to the song already). Nothing moves for it, and on the
 * one it is gone. Whoever follows has it in their button, `over` its words, which come back on the one. `edge`: a button
 * that says how to come back to the band keeps its words, the number at its edge.
 */
const CountCell: React.FC<{ over?: boolean; edge?: boolean }> = ({ over, edge }) => {
  const t = useT();
  const beat = useCountBeat();
  if (edge)
    return beat?.label ? (
      <span aria-hidden data-testid="countin-number" data-at={beat.at} className="bw-num absolute left-4 @max-[380px]:left-3 top-1/2 -translate-y-1/2 text-[28px] font-semibold leading-none tabular-nums">
        {beat.label}
      </span>
    ) : null;
  if (!beat?.label) return over ? null : <span className="bw-button-sm @min-[440px]:text-[16px] whitespace-normal" style={MONO}>{t('Count-in')}</span>;
  return (
    <>
      {!over && <span className="sr-only">{t('Count-in')}</span>}
      {/* The number in the middle whatever is beside it: it never moves sideways. */}
      <span aria-hidden className={cn('grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2', over ? 'absolute inset-0 px-3 text-white' : 'w-full')}>
        <span data-testid="countin-number" data-at={beat.at} className="bw-count-number bw-num col-start-2 font-semibold leading-none tabular-nums">
          {beat.label}
        </span>
        {(beat.first || beat.note) && (
          <span data-countin-first={beat.first ? '' : undefined} data-count-aside className={cn('bw-label-xs min-w-0 text-left whitespace-normal text-balance @max-[300px]:hidden', beat.first && '@min-[440px]:hidden')} style={MONO}>
            <span className="opacity-70">{beat.first ? t('First chord') : beat.note}</span>
            {beat.first && (
              <span className="block truncate normal-case text-[16px] leading-tight">
                <AccText text={beat.first} />
              </span>
            )}
          </span>
        )}
      </span>
    </>
  );
};

/** The count where the song is read and the bar isn't (the Duo folded like a laptop: the bar lies flat). */
export const CountOnTitle: React.FC = () => {
  const beat = useCountBeat();
  return beat?.label ? (
    <span aria-hidden data-count-title className="bw-count-title bw-num absolute top-1/2 -translate-y-1/2 w-20 text-center font-semibold leading-none tabular-nums text-white">
      {beat.label}
    </span>
  ) : null;
};

/** What the bar only says has no edge: in a narrow one its words have all the room. */
const SAYS_ONLY = 'px-3 @max-[440px]:px-0 @max-[300px]:px-0 @max-[440px]:text-center @max-[300px]:hyphens-auto';

/** The switch look on Following / Follow (a picture: the button itself is the switch). */
export const Toggle: React.FC<{ on: boolean; accent: string; className?: string }> = ({ on, accent, className }) => (
  <span
    aria-hidden
    className={cn('relative shrink-0 w-11 h-7 rounded-full border-2', className)}
    style={on ? { backgroundColor: accent, borderColor: accent } : { borderColor: 'currentColor' }}
  >
    <span className={cn('absolute top-0.5 w-5 h-5 rounded-full', on ? 'right-0.5 bg-black' : 'left-0.5 bg-current')} />
  </span>
);

/** Too long to share its line with the bar. */
const longPlace = (text = '') => text.lastIndexOf(' · ') > 18;
/** Where Resume goes on from. A long section's name ("Instrumental interlude with guitar solo") keeps to one line, and its bar stays in sight. */
const Place: React.FC<{ text: string }> = ({ text }) => {
  const at = text.lastIndexOf(' · ');
  // A number stays with its word: "Bar 2" was on two lines.
  const together = (x: string) => x.replace(/ (?=\d+$)/, '\u00a0');
  if (at < 0) return <NoteText text={together(text)} />;
  // Where the room is short each has its own line, and no dot between them.
  const own = '@max-[440px]:block @max-[800px]:[.bw-large-text_&]:block';
  const [name, bar] = [text.slice(0, at), <span className={own}>{together(text.slice(at + 3))}</span>];
  if (longPlace(text))
    return (
      <>
        {/* Never asks for room of its own: it pushed Next off the screen. */}
        <span data-preview="true" className="block w-0 min-w-full"><span className="block truncate" title={name}><NoteText text={name} /></span></span>
        <span className="block">{bar}</span>
      </>
    );
  return (
    <>
      <span className={own}><NoteText text={together(name)} /></span>
      <span className="@max-[440px]:hidden @max-[800px]:[.bw-large-text_&]:hidden"> · </span>
      {bar}
    </>
  );
};

const StateButton: React.FC<{
  state: TransportState;
  onPlay: () => void;
  onPause?: () => void;
  onResume?: () => void;
  place?: string;
  onFollow: () => void;
  onStayOwn: () => void;
  onTake?: () => void;
  playHint?: string;
  play?: { label: string; spoken: string; again?: boolean };
  hint?: React.ReactNode;
  leaderName?: string | null;
  accent: string;
  /** The second line wraps: its place is only as wide as its neighbours. */
  wrapSub?: boolean;
  /** Play may take two lines (PLAY_WRAPS). */
  wrapPlay?: boolean;
  /** Options is in the bar too (AGAIN_TIGHT). */
  tight?: boolean;
  /** Somebody in the band counts: Play and Resume start at once. */
  byBand?: boolean;
}> = ({ byBand, tight = false, state, onPlay, onPause, onResume, place, onFollow, onStayOwn, onTake, playHint, play, hint, leaderName, accent, wrapSub = false, wrapPlay = false }) => {
  const t = useT();
  const base = 'relative min-h-16 min-w-0 rounded-[28px] flex items-center justify-center gap-2 px-3 @max-[300px]:px-2 text-left';
  // `wrap`: the main words wrap between words instead of being cut ("WAITIN…" on the closed Duo on
  // its side, "Waiting for lead…" in the book pose); under 300 px the second line goes (the strip
  // above says it already). `subWhole`: Resume, and where it goes on from, never cut.
  const words = (main: string, sub?: React.ReactNode, color?: string, wrap = false, subWhole = false) => (
    <span data-bar-words className="flex flex-col min-w-0">
      {/* `data-play-words`: "Play in sync", whole at the largest text (large-text.css). */}
      <span data-play-words={wrap && state.kind === 'play' ? '' : undefined} className={cn('bw-button-sm @min-[440px]:text-[16px]', wrap || subWhole ? 'whitespace-normal' : 'truncate', wrap && state.kind === 'play' && !play?.again && (wrapPlay ? PLAY_WRAPS.words : '@min-[440px]:whitespace-nowrap'), tight && state.kind === 'play' && play?.again && AGAIN_TIGHT.words)} style={{ ...MONO, color }}>
        {main}
      </span>
      {sub && (
        <span className={cn('bw-label-xs @min-[440px]:text-[14px] opacity-70', subWhole || wrapSub ? 'whitespace-normal' : 'truncate @max-[560px]:whitespace-normal', wrap && '@max-[300px]:hidden')} style={MONO}>
          {sub}
        </span>
      )}
    </span>
  );
  // Following, Follow and Back share one place, and Back turns into Following by itself: the second tap of a double one, or
  // one a moment late, never puts anyone on their own. (Play and Stop have their own rule, StageMode: at a gig Stop always answers.)
  const noStray = useNoStrayTaps(['following', 'follow', 'back', 'alone', 'cut', 'take'].includes(state.kind) ? state.kind : 'leads');
  const press = (fn: () => void) => (e: React.MouseEvent) => {
    noStray(e);
    if (e.defaultPrevented) return;
    haptic.tap();
    fn();
  };
  const counts = !!useCountBeat()?.label;
  const start = { className: 'text-black', style: { backgroundColor: accent } };
  switch (state.kind) {
    case 'loading':
      return (
        <button type="button" data-state="loading" aria-busy onClick={() => {}} className={cn(base, start.className)} style={start.style}>
          <Loader2 className="w-6 h-6 shrink-0 animate-spin" aria-hidden />
          {words(t('Loading…'))}
        </button>
      );
    case 'silent':
      return (
        <button type="button" data-state="silent" onClick={press(onPlay)} disabled={state.weak} aria-busy={state.going || undefined} className={cn(base, 'disabled:opacity-40', start.className)} style={start.style}>
          {state.going ? <Loader2 className="w-6 h-6 shrink-0 animate-spin @max-[560px]:hidden" aria-hidden /> : <Play className="w-6 h-6 shrink-0 @max-[560px]:hidden" aria-hidden />}
          {words(t('Back in sync'), undefined, undefined, true)}
        </button>
      );
    case 'inSync':
      return (
        <span role="status" data-state="inSync" className={cn(base, 'text-white', SAYS_ONLY)}>
          <Check className="w-6 h-6 shrink-0" aria-hidden />
          {words(t('In sync'), undefined, undefined, true)}
        </span>
      );
    case 'going':
      // Stop is the button, in its own place; here only what is true.
      return (
        <span role="status" data-state="going" className={cn(base, 'text-white', SAYS_ONLY)}>
          {state.counting ? <CountCell /> : words(t('Playing'), hint, undefined, true)}
        </span>
      );
    case 'play':
      return (
        <button type="button" data-state="play" data-again={(play?.again && !playHint) || undefined} onClick={press(onPlay)} aria-label={play?.spoken ?? t('Play: count in the band, then the song starts')} className={cn(base, start.className)} style={start.style}>
          {/* Under 300 px (the closed Duo on its side) the words get the room; the name stays in aria-label. */}
          <Play className={cn('w-6 h-6 shrink-0 @max-[300px]:hidden', tight && play?.again && !playHint && AGAIN_TIGHT.sign)} />
          {/* In a narrow bar it wraps at the dot: never "120" on one line and "BPM" on the next. */}
          {words(play?.label ?? t('Play', { context: 'live' }), playHint?.replace(' BPM', '\u00a0BPM'), undefined, !!play)}
        </button>
      );
    case 'pause':
      return (
        <button type="button" data-state="pause" onClick={press(() => onPause?.())} aria-label={t('Pause the song for everyone')} className={cn(base, 'bg-white text-black')}>
          <Pause data-pause-sign className="w-6 h-6 shrink-0 @max-[300px]:hidden" />
          {words(t('Pause'), hint)}
        </button>
      );
    case 'paused':
      return (
        // Side by side where Resume's longest word fits whole (its min-content width, also at 200%
        // text); else From the top goes over it (the book pose, where Options takes room too:
        // "RES…"): Resume stays where Pause was, so a second tap never starts the song again.
        // Under 300 px (the closed Duo on its side) a word too long for the room (200% text) breaks
        // with a hyphen. (`data-one-row`: wholeWords.ts turned the two rows over, and From the top was where Pause had been.)
        <div data-one-row className="flex flex-wrap-reverse items-stretch gap-2 @max-[300px]:gap-y-0 min-w-0">
          <button
            type="button"
            data-state="paused"
            onClick={press(() => onResume?.())}
            aria-label={place ? (byBand ? t('Resume from {place}', { place }) : t('Resume from {place}, counted in', { place })) : t('Resume')}
            className={cn(base, 'flex-[999_1_0%] min-w-auto max-w-full py-2 @min-[440px]:py-0 @max-[800px]:px-2 break-words', longPlace(place) && '[&>[data-bar-words]]:grow', start.className)}
            style={start.style}
          >
            <Play className="w-6 h-6 shrink-0 @max-[560px]:hidden" />
            {words(t('Resume'), place && <Place text={place} />, undefined, false, true)}
          </button>
          <button type="button" data-from-top onClick={press(onPlay)} className="flex-[1_1_7rem] @max-[800px]:flex-[1_1_5.5rem] @max-[560px]:flex-[1_1_5rem] @max-[440px]:flex-[1_1_4rem] max-w-full min-h-12 px-3 @max-[800px]:px-2 @max-[440px]:px-1 rounded-[28px] border border-white/40 text-white bw-label-xs @min-[440px]:text-[14px] text-center" style={MONO}>
            {t('From the top')}
          </button>
        </div>
      );
    case 'leading':
      return (
        <div data-state="leading" role="status" className={cn(base, 'text-white')}>
          {words(t('Leading'), hint ?? <span data-band-follows>{t('The band follows you')}</span>, accent)}
        </div>
      );
    case 'following':
      return (
        <button
          type="button"
          role="switch"
          aria-checked="true"
          data-state="following"
          onClick={press(onStayOwn)}
          aria-label={t('Following the leader. Tap to stay on your own')}
          className={cn(base, 'border-2 text-white')}
          style={{ borderColor: `${accent}99` }}
        >
          <CountCell over />
          <span className={cn('contents', counts && 'invisible')}>
            <Toggle on accent={accent} className="@max-[720px]:hidden" />
            {words(t('Following'), hint ?? (leaderName ? t('{name} leads', { name: leaderName }) : t('The leader leads')), accent)}
          </span>
        </button>
      );
    case 'take':
      return (
        <button type="button" data-state="take" onClick={press(() => onTake?.())} className={cn(base, start.className)} style={start.style}>
          {words(t('Take the lead'), t('Nobody is leading'), undefined, true)}
        </button>
      );
    case 'alone':
      // No leader on the channel or linked: nothing is followed, Prev / Next move this phone. A fact: no outline, it isn't a button.
      return (
        <div data-state="alone" role="status" className={cn(base, 'text-white')}>
          <CountCell over />
          <span className={cn('contents', counts && 'invisible')}>{words(t('Waiting for the leader'), t('On your own'), undefined, true)}</span>
        </div>
      );
    case 'cut':
      return (
        <div data-state="cut" role="status" className={cn(base, 'text-white')}>
          {words(t('No signal'), t('Follows again when it’s back'), undefined, true, true)}
        </div>
      );
    case 'back':
      return <BackNow until={state.until} onFollow={press(onFollow)} accent={accent} />;
    case 'follow':
      return (
        <button
          type="button"
          role="switch"
          aria-checked="false"
          data-state="follow"
          onClick={press(onFollow)}
          aria-label={t('Follow the leader again')}
          className={cn(base, 'text-black')}
          style={{ backgroundColor: accent }}
        >
          <Toggle on={false} accent={accent} className="@max-[720px]:hidden" />
          <CountCell edge />
          {words(t('Follow'), t('Back to the band'))}
        </button>
      );
    default:
      return <span />;
  }
};

const BackNow: React.FC<{ until: number; onFollow: (e: React.MouseEvent) => void; accent: string }> = ({ until, onFollow, accent }) => {
  const t = useT();
  const now = useNow(250);
  const seconds = peekSecondsLeft({ mode: 'peeking', until }, now);
  return (
    <button
      type="button"
      data-state="back"
      onClick={onFollow}
      aria-label={t('Back to the band now. It goes back by itself in {n} s', { n: seconds })}
      className="relative min-h-16 min-w-0 rounded-[28px] flex items-center justify-center gap-3 px-3 border-2 text-white"
      style={{ borderColor: `${accent}99` }}
    >
      <CountCell edge />
      <span className="shrink-0 flex @max-[300px]:hidden">
        <PeekRing until={until} accent={accent} size={36} />
      </span>
      <span className="flex flex-col min-w-0 text-left">
        <span className="bw-button-sm truncate" style={{ ...MONO, color: accent }}>
          {t('Back now')}
        </span>
        <span className="bw-label-xs truncate opacity-70" style={MONO}>
          {t('Auto in {n} s', { n: seconds })}
        </span>
      </span>
    </button>
  );
};

// ── the Options sheet ─────────────────────────────────────────────────────

export type V2View = SongView | 'big';

export interface OptionsSheetProps {
  open: boolean;
  onClose: () => void;
  /** My notes' switch and buttons (inside the song's PersonalLayerScope). */
  notes?: React.ReactNode;
  /** The stage manager's row, off or on: always the first thing, for the one who needs it (Dec 27; it was the last of a long list). */
  regia?: React.ReactNode;
  /** The views are in sight on the screen itself (the stage manager's, on a tablet and a computer). */
  viewsOut?: boolean;
  /** The leader's Hold / Tap tempo while the song runs. */
  leaderTools?: React.ReactNode;
  song: SongContent;
  view: V2View;
  onView: (v: V2View) => void;
  /** Big chords is offered when the song has chords to follow. */
  bigChords: boolean;
  size: { value: number; min: boolean; max: boolean; step: (d: 1 | -1) => void };
  transpose?: { semitones: number; set: (n: number) => void; label: string | null; /** How far that key is from the song's own. */ by: number } | null;
  follow: FollowTempo;
  /** "Internet", "Bluetooth": what links this phone to the band now. */
  connection: { internet: boolean; bluetooth: boolean };
  /** What is wrong with the link to the band, whole, with its button. */
  connectionSays?: React.ReactNode;
  /** Rehearsal tools: the click and the count-in options. */
  onClick?: (() => void) | null;
  onCountIn?: (() => void) | null;
  /** Full screen (browser) on / off. */
  full?: { on: boolean; toggle: () => void } | null;
  /** Live v2 (S3), admins: the order played ("Chorus · Verse · Chorus"), and the sheet that changes it. */
  arrangement?: { words: string; open: () => void } | null;
  onExit: () => void;
  /** "Back to Live", from the stage manager's own screen. */
  exitLabel?: string;
  accent: string;
}

/** A row of Options. */
export const OPTIONS_ROW = 'w-full flex items-center justify-between gap-3 min-h-14 border-b border-white/10 text-left';
/** …its name, and the line under it. */
export const OptionsWords: React.FC<{ name: string; says?: React.ReactNode }> = ({ name, says }) => (
  <span className="flex flex-col min-w-0">
    <span className="bw-body">{name}</span>
    {says && (
      <span className="bw-label-xs text-white/60" style={MONO}>
        {says}
      </span>
    )}
  </span>
);

/** A row of Options that is all switch, for a tap in the dark. */
export const OptionsSwitch: React.FC<{ on: boolean; onChange: () => void; name: string; says?: React.ReactNode; label?: string; accent: string }> = ({ on, onChange, name, says, label, accent }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onChange} className={OPTIONS_ROW}>
    <OptionsWords name={name} says={says} />
    <Toggle on={on} accent={accent} />
  </button>
);

export const StageV2Options: React.FC<OptionsSheetProps> = (p) => {
  const t = useT();
  const atRehearsal = useAtRehearsal();
  const [anticipation, setAnticipation] = useChordAnticipation();
  const [simple, setSimple] = useSimplifiedChords();
  // A PDF or photos: the letters are the paper's, so what changes is the page.
  const { paper, ...page } = useReadSize(p.song, p.view, p.size);
  const pageSize = usePageSize(paper);
  const darkPages = useDarkPages();
  const views: V2View[] = [...availableViews(p.song), ...(p.bigChords ? (['big'] as const) : [])];
  const viewLabel = (v: V2View) => (v === 'big' ? t('Big chords') : songViewLabel(v, t));
  const row = OPTIONS_ROW;
  const round = 'w-14 h-14 flex items-center justify-center rounded-full bg-white/10 text-white disabled:opacity-30';
  const regiaBlock = p.regia ? (
    <div data-v2-options-regia className="flex flex-col">
      {p.regia}
    </div>
  ) : null;
  // On its side the sheet is some 150 px of settings: pinned, Exit Live would take half of them. It is the last one there.
  const sideways = useSideways();
  const exit = (
    <button type="button" onClick={p.onExit} className="w-full min-h-14 rounded-[20px] border border-white/40 text-white bw-button-sm" style={MONO}>
      {p.exitLabel ?? (atRehearsal ? t('Exit rehearsal') : t('Exit Live'))}
    </button>
  );
  // Built on BwSheet (Part U's shared sheet family can restyle it later).
  return (
    <BwSheet
      open={p.open}
      onClose={p.onClose}
      title={t('Options')}
      tone="dark"
      zIndex={140}
      footer={sideways ? undefined : exit}
    >
      <div data-v2-options-sheet className="flex flex-col gap-1 text-white">
        {regiaBlock}
        {views.length > 1 && !p.viewsOut && (
          <div role="radiogroup" aria-label={t('Song view')} data-v2-views className="flex flex-wrap gap-1 p-1 rounded-[20px] bg-white/5">
            {views.map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={p.view === v}
                onClick={() => {
                  haptic.tap();
                  p.onView(v);
                }}
                // The same width each, never narrower than its longest word ("AKKORDCHART" on a 320 px phone): then the last ones go on a second row.
                className={cn('flex-1 basis-0 min-w-min min-h-14 rounded-[16px] bw-label-xs px-1', p.view === v ? 'bg-white text-black' : 'text-white/70')}
                style={MONO}
              >
                {viewLabel(v)}
              </button>
            ))}
          </div>
        )}
        {paper ? (
          <>
            <div data-step-row className={row}>
              <span className="flex flex-col min-w-0">
                <span className="bw-body">{t('Page size')}</span>
                <span className="bw-label-xs text-white/60" style={MONO}>
                  {t('Or two fingers on the page')}
                </span>
              </span>
              <span className="flex items-center gap-3">
                <button type="button" disabled={page.min} onClick={() => page.step(-1)} aria-label={t('Smaller page')} className={round}>
                  <Minus className="w-5 h-5" />
                </button>
                <span className="bw-num min-w-12 text-center" aria-live="polite" style={MONO}>
                  {Math.round(pageSize * 100)}%
                </span>
                <button type="button" disabled={page.max} onClick={() => page.step(1)} aria-label={t('Bigger page')} className={round}>
                  <Plus className="w-5 h-5" />
                </button>
              </span>
            </div>
            <OptionsSwitch on={darkPages} onChange={() => keepDarkPages(!darkPages)} name={t('Dark pages')} says={t('White on black, for the stage')} accent={p.accent} />
          </>
        ) : (
        <div data-step-row className={row}>
          <span className="bw-body">{t('Text size')}</span>
          <span className="flex items-center gap-3">
            <button type="button" disabled={p.size.min} onClick={() => p.size.step(-1)} aria-label={t('Smaller text')} className={round}>
              <Minus className="w-5 h-5" />
            </button>
            <span className="bw-num w-8 text-center" style={MONO}>
              {p.size.value}
            </span>
            <button type="button" disabled={p.size.max} onClick={() => p.size.step(1)} aria-label={t('Bigger text')} className={round}>
              <Plus className="w-5 h-5" />
            </button>
          </span>
        </div>
        )}
        {p.transpose && (
          <div data-step-row className={row}>
            <span className="flex flex-col min-w-0">
              <span className="bw-body">{t('My key')}</span>
              <span className="bw-label-xs text-white/60" style={MONO}>
                {t('Only for you')}
              </span>
            </span>
            <span className="flex items-center gap-3">
              <button type="button" onClick={() => p.transpose!.set(p.transpose!.semitones - 1)} aria-label={t('Down a semitone')} className={round}>
                <Minus className="w-5 h-5" />
              </button>
              <span className="bw-num min-w-12 text-center" style={MONO}>
                <AccText text={[p.transpose.label, semitoneLabel(p.transpose.by)].filter(Boolean).join(' ')} />
              </span>
              <button type="button" onClick={() => p.transpose!.set(p.transpose!.semitones + 1)} aria-label={t('Up a semitone')} className={round}>
                <Plus className="w-5 h-5" />
              </button>
            </span>
          </div>
        )}
        {p.arrangement && (
          <button type="button" onClick={p.arrangement.open} className={row}>
            <span className="flex flex-col min-w-0">
              <span className="bw-body">{t('Arrangement')}</span>
              <span className="bw-label-xs text-white/60 truncate" style={MONO}>
                <NoteText text={p.arrangement.words} />
              </span>
            </span>
            <ChevronRight className="w-5 h-5 shrink-0 text-white/60" />
          </button>
        )}
        {p.follow.v2 && p.follow.canFollow && (
          <>
            <OptionsSwitch on={p.follow.on} onChange={() => p.follow.setOn(!p.follow.on)} name={t('Moving highlight')} says={t('Lights up the chord to play now')} accent={p.accent} />
            <div data-step-row className={row}>
              <span className="bw-body">{t('Show the next chord')}</span>
              <span role="radiogroup" aria-label={t('Show the next chord')} className="flex gap-1 p-1 rounded-full bg-white/5">
                {(
                  [
                    ['off', t('Off', { context: 'choice' })],
                    ['half', t('½ beat')],
                    ['one', t('1 beat')],
                  ] as const
                ).map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={anticipation === v}
                    onClick={() => setAnticipation(v)}
                    className={cn('min-h-12 px-3 rounded-full bw-label-xs', anticipation === v ? 'bg-white text-black' : 'text-white/70')}
                    style={MONO}
                  >
                    {label}
                  </button>
                ))}
              </span>
            </div>
            <OptionsSwitch on={simple} onChange={() => setSimple(!simple)} name={t('Simplified chords')} says={t('Hides passing chords, a beat or shorter')} accent={p.accent} />
          </>
        )}
        <div data-step-row className={row}>
          <span className="bw-body">{t('Connection')}</span>
          <span className="flex flex-wrap justify-end gap-2 bw-label-xs" style={MONO}>
            <Dot on={p.connection.internet} accent={p.accent} label={t('Internet')} />
            <Dot on={p.connection.bluetooth} accent={p.accent} label={t('Bluetooth')} />
          </span>
        </div>
        {p.connectionSays}
        {(p.onClick || p.onCountIn) && (
          <div data-step-row className={row}>
            <span className="bw-label-xs text-white/60" style={MONO}>
              {t('For rehearsals')}
            </span>
            <span className="flex gap-2">
              {p.onClick && (
                <button type="button" onClick={p.onClick} className="min-h-14 px-4 rounded-full bg-white/10 bw-label-xs" style={MONO}>
                  {t('Beat light')}
                </button>
              )}
              {p.onCountIn && (
                <button type="button" onClick={p.onCountIn} className="min-h-14 px-4 rounded-full bg-white/10 bw-label-xs" style={MONO}>
                  {t('Count-in')}
                </button>
              )}
            </span>
          </div>
        )}
        {p.leaderTools}
        {p.notes && (
          <div data-v2-options-notes className="py-2 border-b border-white/10">
            {p.notes}
          </div>
        )}
        {p.full && (
          <OptionsSwitch on={p.full.on} onChange={p.full.toggle} name={t('Full screen')} accent={p.accent} />
        )}
        {sideways && <div className="pt-3">{exit}</div>}
      </div>
    </BwSheet>
  );
};

const Dot: React.FC<{ on: boolean; accent: string; label: string }> = ({ on, accent, label }) => {
  const t = useT();
  return (
  <span className={cn('inline-flex items-center gap-1.5 min-h-9 px-3 rounded-full border', on ? 'text-white' : 'text-white/40 border-white/20')} style={on ? { borderColor: `${accent}80` } : undefined}>
    <span aria-hidden className="w-2 h-2 rounded-full" style={{ backgroundColor: on ? accent : 'rgba(255,255,255,0.3)' }} />
    {label}
    <span className="sr-only">{on ? ` · ${t('On', { context: 'connection' })}` : ` · ${t('Off', { context: 'connection' })}`}</span>
  </span>
  );
};

/** In Options: "Note" starts picking a line, so the sheet gets out of the way (only on the change, not when reopened mid-pick). */
export const CloseWhenPicking: React.FC<{ onPick: () => void }> = ({ onPick }) => {
  const picking = !!usePersonalScope()?.picking;
  const was = useRef(picking);
  useEffect(() => {
    if (picking && !was.current) onPick();
    was.current = picking;
  }, [picking, onPick]);
  return null;
};

/** Options, leader, while the song runs: Hold this section and Tap tempo (off the song itself). */
export const V2LeaderTools: React.FC<{ follow: FollowTempo; accent: string }> = ({ follow, accent }) => {
  const t = useT();
  const frame = useFollowFrame(follow);
  if (!follow.leader || !follow.active || !frame || frame.status.kind === 'end' || (frame.status.kind === 'paused' && !frame.status.held)) return null;
  return (
    <div data-v2-leader-tools className="flex flex-wrap items-center justify-between gap-3 py-2 border-b border-white/10">
      <span className="bw-body">{t('While the song plays')}</span>
      <FollowLeaderButtons follow={follow} accent={accent} noStart noStop big />
    </div>
  );
};

// ── Big chords (a view of its own, per device) ──────────────────────────────

export const BIG_CHORDS_KEY = 'bw-big-chords';
const bigListeners = new Set<() => void>();
const readBig = () => {
  try {
    return localStorage.getItem(BIG_CHORDS_KEY) === '1';
  } catch {
    return false;
  }
};

/** "Big chords": the chord now and the next one, huge, instead of the song (this device). */
export function useBigChords(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(
    (cb) => {
      bigListeners.add(cb);
      return () => bigListeners.delete(cb);
    },
    readBig,
    () => false,
  );
  const set = useCallback((next: boolean) => {
    try {
      if (next) localStorage.setItem(BIG_CHORDS_KEY, '1');
      else localStorage.removeItem(BIG_CHORDS_KEY);
    } catch {
      /* private mode: this session only */
    }
    bigListeners.forEach((l) => l());
  }, []);
  return [on, set];
}

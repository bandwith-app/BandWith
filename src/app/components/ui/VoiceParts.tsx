import React from 'react';
import { Check } from '@/app/components/icons';
import { useSongBand } from '@/lib/songBand';
import { useOptionalAuth } from '@/lib/AuthContext';
import { isHiddenAppleEmail } from '@/lib/appleAccount';
import { t, useT } from '@/lib/i18n';
import { assignedParts, instrumentVoicePart, isMyPart, singersOf, whoSingsLine, type VocalParts, type VoicePart } from '@/lib/voiceParts';
import type { StyleNames } from '@/lib/songPage/bandMarks';
import { cn } from './utils';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import '@/styles/singers.css';
import '@/styles/band-styles.css';

/**
 * Voice parts on screen (plan §5.1). Each part is a shape plus a colour
 * (src/styles/index.css `.bw-voice-*`), never colour alone: second voice
 * underlined, backing italic with a bar on the left and softer, all bold,
 * spoken in small caps and grey. With the new song page, the band's four
 * styles: one line under the words, solid, dashed, heavy or dotted
 * (src/styles/band-styles.css).
 */
type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** What the band calls its four styles on this song ("Theo", "whispered"); without one, the name it starts with. */
const StyleNamesContext = React.createContext<StyleNames | null>(null);
export const StyleNamesProvider: React.FC<{ value: StyleNames | null | undefined; children: React.ReactNode }> = ({ value, children }) => (
  <StyleNamesContext.Provider value={value ?? null}>{children}</StyleNamesContext.Provider>
);
export const useStyleNames = () => React.useContext(StyleNamesContext);

/** A part's name on screen (legend, Voice picker, note labels). */
export const voicePartLabel = (p: VoicePart, t: Translate, names?: StyleNames | null): string =>
  p !== 'lead' && names?.[p] ? names[p]! : p === 'lead'
    ? t('Lead', { context: 'voice' })
    : p === 'v2'
      ? t('2nd voice')
      : p === 'bv'
        ? t('Backing', { context: 'voice' })
        : p === 'all'
          ? t('All', { context: 'voice' })
          : t('Spoken');

export const voiceClass = (v: VoicePart | 'mixed'): string | undefined =>
  v === 'lead' || v === 'mixed' ? undefined : `bw-voice-${v}`;

/**
 * A part's name drawn the way its lines look (legend, Voice picker, "who
 * sings what"): in the lyrics' font, so italic, bold and small caps read as
 * they do on the lines, not lost in an all-caps label.
 */
export const voiceLabelClass = (v: VoicePart) => cn('font-sans normal-case tracking-normal text-[15px]', voiceClass(v));

/**
 * "My part" when the page says it outright (tests, previews); `null` = I
 * sing no part. Without it: the song's or the setlist's "who sings what"
 * (VoiceAssignmentProvider), else the member's instrument.
 */
const MyPartContext = React.createContext<VoicePart | VoicePart[] | null | undefined>(undefined);
export const MyVoicePartProvider: React.FC<{ value: VoicePart | VoicePart[] | null | undefined; children: React.ReactNode }> = ({ value, children }) => (
  <MyPartContext.Provider value={value}>{children}</MyPartContext.Provider>
);

export interface VoiceAssignment {
  /** Who sings what for this song (the setlist's override when it has one). */
  parts: VocalParts | null;
  /** Admins: open "Who sings what". */
  onAssign?: () => void;
  /** Live mode: nothing about voices is added to a song with no marks and no singers. */
  live?: boolean;
  /** They sing it at this gig, not as usual: said over the words. */
  forGig?: boolean;
}
const AssignmentContext = React.createContext<VoiceAssignment | null>(null);
export const VoiceAssignmentProvider: React.FC<{ value: VoiceAssignment | null; children: React.ReactNode }> = ({ value, children }) => (
  <AssignmentContext.Provider value={value}>{children}</AssignmentContext.Provider>
);
export const useVoiceAssignment = () => React.useContext(AssignmentContext);

const asList = (v: VoicePart | VoicePart[] | null | undefined): VoicePart[] | null => (v == null ? null : Array.isArray(v) ? (v.length ? v : null) : [v]);

/** The parts I sing: given, else assigned to me, else from my instrument ("Backing vocals" → Backing). */
export function useMyVoicePart(): VoicePart[] | null {
  const given = React.useContext(MyPartContext);
  const assignment = React.useContext(AssignmentContext);
  const band = useSongBand();
  const auth = useOptionalAuth();
  const uid = auth?.user?.id;
  const instrument = band?.selectedBand?.members?.find((m) => m.user_id === uid)?.instrument ?? null;
  if (given !== undefined) return asList(given);
  return assignedParts(assignment?.parts, uid) ?? asList(instrumentVoicePart(instrument));
}

/** Band members' names by user id (stage name first), for "who sings what". */
export function useMemberNames(): Map<string, string> {
  const band = useSongBand();
  const members = band?.selectedBand?.members;
  return React.useMemo(() => {
    const m = new Map<string, string>();
    for (const x of members ?? []) {
      if (x.is_active === false) continue;
      const name = x.stage_name?.trim() || x.profile?.full_name?.trim() || (isHiddenAppleEmail(x.profile?.email) ? t('Member') : x.profile?.email?.split('@')[0]) || '';
      if (x.user_id && name) m.set(x.user_id, name);
    }
    return m;
  }, [members]);
}

/** Singers' colors (src/styles/singers.css): the n-th singer of the song, eight then round again. */
export const SINGER_COLORS = 8;
export const singerColor = (index: number): number => (index % SINGER_COLORS) + 1;

/** Who sings a line, as the reader names it (case 54): their color and their names, or Everyone. */
export interface LineSinger {
  label: string;
  /** The first singer's color (1…8); null for Everyone. */
  color: number | null;
  ids: string[];
  everyone: boolean;
}

/**
 * The singer of each line, once the song says who sings what (null before:
 * the parts' own styles and the legend say it then).
 */
export function useLineSingers(): ((line: string) => LineSinger | null) | null {
  const t = useT();
  const assignment = useVoiceAssignment();
  const names = useMemberNames();
  const parts = assignment?.parts ?? null;
  return React.useMemo(() => {
    const singers = singersOf(parts);
    if (!singers.length) return null;
    const order = new Map(singers.map((s, i) => [s.id, i]));
    return (line: string) => {
      const who = whoSingsLine(parts, line);
      if (who.everyone) return { label: t('Everyone'), color: null, ids: [], everyone: true };
      const known = who.ids.filter((id) => names.has(id));
      if (!known.length) return null;
      const first = order.get(known[0]);
      return { label: known.map((id) => names.get(id)!).join(', '), color: first === undefined ? null : singerColor(first), ids: known, everyone: false };
    };
  }, [parts, names, t]);
}

/** A singer's color and name before their line (case 54); the color never alone. */
export const SingerTag: React.FC<{ who: LineSinger }> = ({ who }) => (
  <span data-singer="" data-singer-color={who.color ?? undefined} className="bw-singer-tag">
    {who.label}
  </span>
);

export const VOICE_HIGHLIGHT_KEY = 'bw-voice-highlight';
const highlightListeners = new Set<() => void>();
const readHighlight = () => {
  try {
    return localStorage.getItem(VOICE_HIGHLIGHT_KEY) !== 'off';
  } catch {
    return true;
  }
};

/** My part (Everyone / My part chips): per device, on by default; every reader on screen follows one switch. */
export function useVoiceHighlight(): [boolean, (on: boolean) => void] {
  const [on, setOn] = React.useState(readHighlight);
  React.useEffect(() => {
    const l = () => setOn(readHighlight());
    highlightListeners.add(l);
    return () => {
      highlightListeners.delete(l);
    };
  }, []);
  const set = React.useCallback((v: boolean) => {
    try {
      localStorage.setItem(VOICE_HIGHLIGHT_KEY, v ? 'on' : 'off');
    } catch {
      /* per-device preference */
    }
    setOn(v);
    highlightListeners.forEach((l) => l());
  }, []);
  return [on, set];
}

/** The first time lines are dimmed, one line says why (per device). */
export const VOICE_DIM_HINT_KEY = 'bw-voice-dim-hint';
const hintSeen = () => {
  try {
    return localStorage.getItem(VOICE_DIM_HINT_KEY) === 'seen';
  } catch {
    return false;
  }
};

/**
 * The legend at the top of a song that uses parts ("Lead · 2nd voice ·
 * Backing"), each name drawn in its own style, with the Everyone / My part
 * switch when I sing one of them. On the song page in two: over the words
 * what changes them (`only="switch"`: the switch, why lines are dimmed, and
 * that these are this gig's singers), after them who sings what (`"names"`).
 */
export const VoiceLegend: React.FC<{
  parts: VoicePart[];
  mine: VoicePart[] | null;
  highlight: boolean;
  onHighlight: (on: boolean) => void;
  muted?: string;
  only?: 'switch' | 'names';
}> = ({ parts, mine, highlight, onHighlight, muted = 'text-muted-foreground', only }) => {
  const t = useT();
  const assignment = useVoiceAssignment();
  const names = useMemberNames();
  const styles = useStyleNames();
  const auth = useOptionalAuth();
  const uid = auth?.user?.id;
  const [seen, setSeen] = React.useState(hintSeen);
  const markSeen = () => {
    try {
      localStorage.setItem(VOICE_DIM_HINT_KEY, 'seen');
    } catch {
      /* per device */
    }
    setSeen(true);
  };
  // Who sings each part; "you" for me (assigned, or from my instrument). "All" is everyone's.
  const who = (p: VoicePart) => {
    if (p === 'all') return [];
    const list = (assignment?.parts?.[p] ?? []).map((id) => (id === uid ? t('you') : names.get(id))).filter((n): n is string => !!n);
    if (mine?.includes(p) && !list.includes(t('you'))) list.push(t('you'));
    return list;
  };
  const assign = assignment?.onAssign && (
    <button
      type="button"
      onClick={assignment.onAssign}
      className={cn("relative min-h-9 px-3 rounded-full border border-current/30 inline-flex items-center whitespace-nowrap after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-['']", muted)}
    >
      {t('Who sings what')}
    </button>
  );
  // (No part marked: the lines given to somebody else by name.)
  const dims = !!mine && highlight && (parts.length ? parts.some((p) => !isMyPart(p, mine)) : singersOf(assignment?.parts).length > 1);
  /** Everyone / My part (case 54): every line alike, or mine bright and the others dimmed. */
  const toggle = mine && (
    <span className={cn('inline-flex items-center gap-1.5', !only && 'ml-auto')}>
      {([false, true] as const).map((on) => (
        <button
          key={String(on)}
          type="button"
          aria-pressed={highlight === on}
          onClick={() => {
            markSeen();
            onHighlight(on);
          }}
          className={cn(
            "relative min-h-9 px-3 rounded-full border inline-flex items-center gap-1.5 whitespace-nowrap transition-colors after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-['']",
            highlight === on ? 'border-current' : cn('border-current/30', muted),
          )}
        >
          {highlight === on && <Check className="w-4 h-4" aria-hidden />}
          {on ? t('My part') : t('Everyone')}
        </button>
      ))}
      {/* What My part does; in with the chips, so it never wraps to a line of its own. */}
      <AcademyHelpButton article="highlight-my-part" size="sm" variant="event" className={muted} />
    </span>
  );
  const why = dims && !seen && (
    <p role="note" className="basis-full flex flex-wrap items-center gap-x-3 gap-y-1 font-sans bw-body-sm normal-case tracking-normal">
      <span className={cn('flex-1 basis-[13em] min-w-0', muted)}>{t('Lines you don’t sing are dimmed. Tap Everyone to see them all.')}</span>
      <button type="button" onClick={markSeen} className="shrink-0 min-h-9 px-3 rounded-full border border-current/30 bw-label-sm">
        {t('Got it')}
      </button>
    </p>
  );
  if (only === 'switch')
    return (
      <div role="group" aria-label={t('My part')} data-voice-switch className="flex flex-wrap items-center gap-x-3 gap-y-2 bw-label-sm" style={{ lineHeight: 1.3 }}>
        {assignment?.forGig && <span className="py-2">{t('Singers for this gig')}</span>}
        {toggle}
        {why}
      </div>
    );
  return (
    <div
      role="group"
      aria-label={t('Voice parts')}
      data-voice-legend
      className="flex flex-wrap items-center gap-x-3 gap-y-2 bw-label-sm"
      style={{ lineHeight: 1.3 }}
    >
      {parts.map((p) => (
        <span key={p} className="inline-flex items-baseline gap-1">
          <span data-voice={p} className={voiceLabelClass(p)}>
            {voicePartLabel(p, t, styles)}
          </span>
          {who(p).length > 0 && <span className={muted}>· {who(p).join(', ')}</span>}
        </span>
      ))}
      {mine && assign}
      {!only && toggle}
      {/* Nobody to highlight: the marks themselves. */}
      {!mine && (
        // Together: the ? never stands on a line of its own.
        <span className={cn('inline-flex items-center gap-1.5', !assign && 'ml-auto')}>
          {assign}
          <AcademyHelpButton article="voice-parts" size="sm" variant="event" className={muted} />
        </span>
      )}
      {!only && why}
    </div>
  );
};

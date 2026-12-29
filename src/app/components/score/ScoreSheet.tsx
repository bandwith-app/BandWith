import React from 'react';
import { useT } from '@/lib/i18n';
import type { ScoreForm } from '@/lib/score/parts';
import { namedChords, teachChords } from '@/lib/score/labels';
import { placeTab, tabAsNotes, type TabGaps } from '@/lib/score/frets';
import { renderWithRests } from '@/lib/score/rests';
import { BarsDrawnContext } from '@/lib/songPage/drawnCell';
import { cn } from '@/app/components/ui/utils';

/**
 * One part of a digital score, drawn note by note for the width it has: the
 * bars reflow on a closed Duo, a phone, a tablet on a stand.
 *
 * - The engraver (OpenSheetMusicDisplay, its own chunk) loads the first time a
 *   score is shown, never for songs without one.
 * - The ink is the text colour around it, so dark mode and Stage's black need
 *   nothing else.
 * - Over each bar lies a clear box named like the chart's cell ("section:bar"),
 *   so following the tempo lights it, and a long press on it moves the band
 *   there, exactly as on a chord chart (StageFollow looks for data-cell).
 *   Without `form` nothing is named, and the score stays still.
 * - For screen readers the drawing is one picture, described in words.
 */

export type Osmd = import('opensheetmusicdisplay').OpenSheetMusicDisplay;
/** The engraver, loaded only once a score is shown. */
export const loadEngraver = () => import('opensheetmusicdisplay');

/** The reader's text size (24 px by default) → the drawing's scale. Notes are read from further away than words. */
export const scoreZoom = (size: number) => Math.max(0.5, Math.min(2, size / 26));

/** One engraver unit (a tenth of a staff line gap) in px, at scale 1. */
const UNIT = 10;

export interface Box {
  measure: number;
  left: number;
  top: number;
  width: number;
  height: number;
  /** A bar inside a rest of several: which one, and of how many. */
  rest?: [number, number];
}

export const inkOptions = (ink: string) => ({
  defaultColorMusic: ink,
  defaultColorNotehead: ink,
  defaultColorStem: ink,
  defaultColorRest: ink,
  defaultColorLabel: ink,
  defaultColorTitle: ink,
  defaultColorChordSymbol: ink,
});

/** Where each measure was drawn. In a rest of several bars, each bar is the whole rest. */
export function measureBoxes(osmd: Osmd): Box[] {
  const out: Box[] = [];
  const list = osmd.GraphicSheet?.MeasureList ?? [];
  const k = UNIT * osmd.Zoom;
  let rest: Box | null = null;
  let left = 0;
  let bars = 0;
  list.forEach((staves, measure) => {
    const drawn = staves.filter((s) => s?.PositionAndShape && s.isVisible?.() !== false);
    const first = drawn[0];
    const last = drawn[drawn.length - 1];
    if (left > 0 && rest) {
      left--;
      out.push({ ...rest, measure, rest: [bars - left, bars] });
      return;
    }
    if (!first || !last) return;
    const a = first.PositionAndShape;
    const y = a.AbsolutePosition.y;
    const box = {
      measure,
      left: a.AbsolutePosition.x * k,
      width: a.Size.width * k,
      // Room for the notes above and below the five lines.
      top: (y - 2) * k,
      height: (last.PositionAndShape.AbsolutePosition.y - y + 4 + 4) * k,
    };
    bars = first.parentSourceMeasure?.multipleRestMeasures ?? 0;
    rest = bars > 1 ? box : null;
    left = bars > 1 ? bars - 1 : 0;
    out.push(bars > 1 ? { ...box, rest: [1, bars] } : box);
  });
  return out;
}

interface Drawn { left: number; top: number; right: number; bottom: number }
/**
 * The bars with the chord names above them and the notes far below the lines inside, and a little air before the
 * bar's number: lit, the frame goes around all of it, never through a name or a note. One height for every bar of a line.
 */
export function roomyBoxes(boxes: Box[], drawn: { names: Drawn[]; notes: Drawn[] }): Box[] {
  const lines: Box[][] = [];
  for (const b of boxes) {
    const line = lines[lines.length - 1];
    if (line && Math.abs(line[0].top - b.top) < 1) line.push(b);
    else lines.push([b]);
  }
  let above = 0;
  return lines.flatMap((line, i) => {
    const { top, height, left } = line[0];
    const right = Math.max(...line.map((b) => b.left + b.width));
    const beside = (d: Drawn) => d.right > left && d.left < right;
    // Down to the name's own capitals: what stands over it (a part's name) stays out.
    const up = Math.min(top, ...drawn.names.filter((n) => beside(n) && n.bottom > top - 12 && n.top < top && n.top > above - 2).map((n) => n.top + 1));
    const next = lines[i + 1]?.[0].top ?? Infinity;
    const down = Math.min(next, Math.max(top + height, ...drawn.notes.filter((n) => beside(n) && n.top > top && n.top < top + height + 12).map((n) => n.bottom + 3)));
    above = top + height;
    return line.map((b) => {
      const by = b.left === left ? Math.min(5, left) : 0;
      return { ...b, left: b.left - by, width: b.width + by, top: up, height: down - up };
    });
  });
}
/** The chord names (not the words under the lines, nor a bar's number) and the heads of the notes, as they were drawn. */
function drawnIn(host: HTMLElement): { names: Drawn[]; notes: Drawn[] } {
  const o = host.getBoundingClientRect();
  const at = (e: Element) => {
    const r = e.getBoundingClientRect();
    return { left: r.left - o.left, top: r.top - o.top, right: r.right - o.left, bottom: r.bottom - o.top };
  };
  return {
    names: [...host.querySelectorAll('svg text')].filter((e) => /^(?:[A-G]|N\.C)/.test(e.textContent?.trim() ?? '')).map(at),
    notes: [...host.querySelectorAll('.vf-notehead')].map(at),
  };
}

/** One moment of a bar on one staff, a note, a chord or a rest: `t` from the start of its bar, in whole notes. */
export interface NoteBox {
  measure: number;
  staff: number;
  t: number;
  /** The heads. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** The five lines, and the whole note with its stem. */
  lines: [number, number];
  ink: [number, number];
}
/** Where each note was drawn, in playing order. */
export function measureNotes(osmd: Osmd, host: HTMLElement): NoteBox[] {
  const out: NoteBox[] = [];
  const o = host.getBoundingClientRect();
  const k = UNIT * osmd.Zoom;
  // Under a beam, stems are drawn apart from their notes.
  const stems = [...host.querySelectorAll('.vf-stem')].map((e) => e.getBoundingClientRect()).map((r) => ({ x: (r.left + r.right) / 2 - o.left, top: r.top - o.top, bottom: r.bottom - o.top }));
  (osmd.GraphicSheet?.MeasureList ?? []).forEach((staves, measure) =>
    staves.forEach((m, staff) => {
      if (!m?.PositionAndShape || m.isVisible?.() === false || (m.parentSourceMeasure?.multipleRestMeasures ?? 0) > 1) return;
      const y = m.PositionAndShape.AbsolutePosition.y * k;
      const seen = new Map<number, NoteBox>();
      for (const entry of m.staffEntries) {
        const t = Number(entry.relInMeasureTimestamp.RealValue.toFixed(4));
        const groups = new Set(entry.graphicalVoiceEntries.flatMap((v) => v.notes.map((n) => (n as unknown as { getSVGGElement?: () => SVGGElement | null }).getSVGGElement?.() ?? null)));
        for (const g of groups) {
          if (!g?.isConnected) continue;
          const all = g.getBoundingClientRect();
          const heads = [...g.querySelectorAll('.vf-notehead')].map((e) => e.getBoundingClientRect());
          for (const r of heads.length ? heads : [all]) {
            if (!r.width) continue;
            const was = seen.get(t);
            const x = Math.min(was?.x ?? Infinity, r.left - o.left);
            const top = Math.min(was?.y ?? Infinity, r.top - o.top);
            seen.set(t, {
              measure, staff, t, x, y: top,
              w: Math.max(was ? was.x + was.w : 0, r.right - o.left) - x,
              h: Math.max(was ? was.y + was.h : 0, r.bottom - o.top) - top,
              lines: [y, y + 4 * k],
              ink: [Math.min(was?.ink[0] ?? Infinity, all.top - o.top), Math.max(was?.ink[1] ?? 0, all.bottom - o.top)],
            });
          }
        }
      }
      for (const n of seen.values()) for (const s of stems) if (s.x > n.x - 1 && s.x < n.x + n.w + 1 && s.top < n.ink[1] + 3 && s.bottom > n.ink[0] - 3) n.ink = [Math.min(n.ink[0], s.top - 1), Math.max(n.ink[1], s.bottom + 1)];
      out.push(...[...seen.values()].sort((a, b) => a.t - b.t));
    }),
  );
  return out;
}

export const ScoreSheet: React.FC<{
  /** One part's MusicXML (partXml). */
  xml: string;
  /** "Harbor Lights, Trumpet 1". */
  label: string;
  /** The reader's text size. */
  size: number;
  semitones?: number;
  /** The full score: each staff with its part's name. */
  names?: boolean;
  /** The score's form, when the song follows it. */
  form?: ScoreForm | null;
  /** The chart cell each measure is, when `form` can't say it (a score written out in playing order); several with a space between. */
  cells?: string[];
  /** The new song page's engraving: closer lines, ink that follows the text colour. */
  page?: boolean;
  /** Drawn: where each bar is. What it returns lies over the notes. */
  over?: (boxes: Box[], host: HTMLElement, notes: NoteBox[]) => React.ReactNode;
  className?: string;
  muted?: string;
}> = ({ xml, label, size, semitones = 0, names = false, form, cells: named, page, over, className, muted = 'text-muted-foreground' }) => {
  const t = useT();
  const root = React.useRef<HTMLDivElement | null>(null);
  const host = React.useRef<HTMLDivElement | null>(null);
  const osmd = React.useRef<Osmd | null>(null);
  const engraver = React.useRef<Awaited<ReturnType<typeof loadEngraver>> | null>(null);
  /** The tab in this key: what it leaves out, or the key in which its notes stand in its place. */
  const [gaps, setGaps] = React.useState<TabGaps | null>(null);
  const [noTab, setNoTab] = React.useState<{ xml: string; by: number; parts: string[] } | null>(null);
  const asNotes = noTab?.xml === xml && noTab.by === semitones ? noTab.parts : null;
  // The engraver itself, not the file's text: the same file read again is a new one to draw.
  const [loaded, setLoaded] = React.useState<Osmd | null>(null);
  const [failed, setFailed] = React.useState<'file' | 'engraver' | null>(null);
  const [boxes, setBoxes] = React.useState<Box[]>([]);
  const [notes, setNotes] = React.useState<NoteBox[]>([]);
  const [look, setLook] = React.useState({ ink: '', width: 0 });
  const zoom = scoreZoom(size);
  const wantsNotes = !!over;

  // The colour and width to draw for: theme, Stage's black, the hinge, rotation.
  React.useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    let frame = 0;
    const read = () => {
      const next = { ink: getComputedStyle(el).color, width: Math.round(el.clientWidth) };
      setLook((was) => (was.ink === next.ink && was.width === next.width ? was : next));
    };
    const soon = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(read);
    };
    read();
    const theme = new MutationObserver(soon);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
    const width = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(soon);
    width?.observe(el);
    return () => {
      theme.disconnect();
      width?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  // The engraver, once per part.
  React.useEffect(() => {
    const el = host.current;
    if (!el) return;
    let live = true;
    setLoaded(null);
    setFailed(null);
    setBoxes([]);
    void (async () => {
      try {
        // Not on this device yet, and no signal: the file is fine.
        const lib = await loadEngraver().catch(() => null);
        if (!live) return;
        if (!lib) {
          setFailed('engraver');
          return;
        }
        const o = new lib.OpenSheetMusicDisplay(el, {
          backend: 'svg',
          autoResize: false,
          drawTitle: false,
          drawSubtitle: false,
          drawComposer: false,
          drawLyricist: false,
          drawCredits: false,
          drawPartNames: names,
          drawPartAbbreviations: names,
          drawMeasureNumbersOnlyAtSystemStart: true,
          autoGenerateMultipleRestMeasuresFromRestMeasures: true,
          drawingParameters: 'compact',
          defaultFontFamily: 'Geist, system-ui, sans-serif',
          disableCursor: true,
          pageBackgroundColor: 'transparent',
        });
        o.TransposeCalculator = new lib.TransposeCalculator();
        const rules = o.EngravingRules;
        // Every bit of a phone's width is for the notes; a piano's brace needs a little.
        rules.PageLeftMargin = 1.5;
        rules.PageRightMargin = 0.5;
        // The whole score: the first part's name stands over the first staff, whole.
        if (page && names) rules.PageTopMargin = 4;
        if (page) {
          // Two bars and more on a phone's line: less air between notes and between lines.
          rules.VoiceSpacingMultiplierVexflow = 0.65;
          rules.VoiceSpacingAddendVexflow = 2;
          rules.MinSkyBottomDistBetweenSystems = 2;
          rules.MinimumDistanceBetweenSystems = 3;
          rules.LyricsHeight = 1.95;
          rules.BetweenSyllableMinimumDistance = 1.2;
          rules.HorizontalBetweenLyricsDistance = 1.25;
          rules.MaximumLyricsElongationFactor = 5;
          rules.ChordSymbolTextHeight = 2.4;
        }
        const text = namedChords(asNotes ? tabAsNotes(xml, asNotes) : xml);
        teachChords(lib, rules);
        await o.load(text);
        if (!live) return;
        osmd.current = o;
        engraver.current = lib;
        setLoaded(o);
      } catch {
        if (live) setFailed('file');
      }
    })();
    return () => {
      live = false;
      osmd.current = null;
      el.replaceChildren();
    };
  }, [xml, names, page, asNotes]);

  // Drawn again only when something it depends on changed.
  React.useEffect(() => {
    const o = osmd.current;
    const lib = engraver.current;
    if (!o || !lib || loaded !== o || !look.width) return;
    try {
      o.setOptions(inkOptions(page ? 'currentColor' : look.ink || '#000'));
      o.Zoom = zoom;
      o.Sheet.Transpose = semitones;
      const left = placeTab(o.Sheet, lib, o.EngravingRules.TabTransposeMaxFret);
      // A part with nothing but a tab, and a key its strings can't play: its notes.
      if (left.bare.length && !asNotes) {
        setNoTab({ xml, by: semitones, parts: left.bare });
        return;
      }
      setGaps(left);
      o.updateGraphic();
      renderWithRests(o);
      host.current?.querySelectorAll('svg').forEach((svg) => svg.setAttribute('aria-hidden', 'true'));
      if (wantsNotes && host.current) setNotes(measureNotes(o, host.current));
      setBoxes(host.current ? roomyBoxes(measureBoxes(o), drawnIn(host.current)) : measureBoxes(o));
    } catch {
      setFailed('file');
    }
  }, [loaded, xml, look, zoom, semitones, page, wantsNotes, asNotes]);

  /** Measure → the chart cells it is ("section:bar"). */
  const cells = React.useMemo(() => {
    if (named) return new Map(named.map((c, i) => [i, c]));
    const out = new Map<number, string>();
    let n = 0;
    form?.chart.sections.forEach((s, section) => s.bars.forEach((_, bar) => out.set(form.measures[n++], `${section}:${bar}`)));
    return out;
  }, [form, named]);

  // Drawn after the bar being played was looked for: it lights now, on a paused song too.
  const barsDrawn = React.useContext(BarsDrawnContext);
  React.useEffect(() => {
    if (boxes.length) barsDrawn?.();
  }, [boxes, cells, barsDrawn]);

  const ready = boxes.length > 0 && !failed;
  /** What the tab can't say in this key, said over it. */
  const said = !ready ? [] : [
    ...(asNotes ? [t('This part can’t be played on these strings in this key: here are the notes instead of the tab.')] : []),
    ...(gaps?.lighter ? [t('Some chords don’t fit the strings in this key: the tab leaves out doubled notes.')] : []),
    ...(gaps?.none ? [t('The ? in the tab marks what these strings can’t play in this key: read the notes.')] : []),
  ];
  return (
    <>
    {/* Always here, so what comes into it is read out. */}
    <p aria-live="polite" data-tab-says={said.length ? '' : undefined} className={said.length ? cn('bw-body-sm', muted) : 'sr-only'}>{said.join(' ')}</p>
    <div ref={root} data-score-sheet={failed ? 'error' : ready ? 'ready' : 'loading'} className={cn('relative w-full min-w-0', className)}>
      <div ref={host} role="img" aria-label={label} className={cn('relative w-full overflow-hidden', !ready && 'invisible h-0')} />
      {boxes.map((b) => (
        <span
          key={b.measure}
          aria-hidden
          data-cell={cells.get(b.measure)?.split(' ')[0] || undefined}
          data-cells={cells.get(b.measure)?.includes(' ') ? cells.get(b.measure) : undefined}
          data-measure={b.measure}
          // The bars of a long rest lie one on the other: held, it is its first bar.
          className={cn('absolute rounded-[6px]', b.rest && b.rest[0] > 1 && 'pointer-events-none')}
          style={{ left: b.left, top: b.top, width: b.width, height: b.height }}
        >
          {/* Counting a long rest: seen on the bar being played (follow.css). */}
          {b.rest && <span className="bw-rest-count bw-label-sm">{b.rest.join('/')}</span>}
        </span>
      ))}
      {ready && host.current && over?.(boxes, host.current, notes)}
      {!ready && (
        <p role={failed ? 'alert' : 'status'} className={cn('bw-body-md py-4', muted)}>
          {failed === 'engraver' ? t('This score isn’t on this device yet. It opens as soon as you’re online.') : failed ? t('This score couldn’t be shown. Check that the file is MusicXML (.musicxml or .mxl).') : t('Loading score…')}
        </p>
      )}
    </div>
    </>
  );
};

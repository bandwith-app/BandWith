import React from 'react';
import { useT } from '@/lib/i18n';
import type { ScoreForm } from '@/lib/score/parts';
import { engraverChordNames, engraverRenames } from '@/lib/score/labels';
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

type Osmd = import('opensheetmusicdisplay').OpenSheetMusicDisplay;

/** The reader's text size (24 px by default) → the drawing's scale. Notes are read from further away than words. */
export const scoreZoom = (size: number) => Math.max(0.5, Math.min(2, size / 26));

/** One engraver unit (a tenth of a staff line gap) in px, at scale 1. */
const UNIT = 10;

interface Box {
  measure: number;
  left: number;
  top: number;
  width: number;
  height: number;
  /** A bar inside a rest of several: which one, and of how many. */
  rest?: [number, number];
}

const inkOptions = (ink: string) => ({
  defaultColorMusic: ink,
  defaultColorNotehead: ink,
  defaultColorStem: ink,
  defaultColorRest: ink,
  defaultColorLabel: ink,
  defaultColorTitle: ink,
  defaultColorChordSymbol: ink,
});

/** Where each measure was drawn. In a rest of several bars, each bar is the whole rest. */
function measureBoxes(osmd: Osmd): Box[] {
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
  className?: string;
  muted?: string;
}> = ({ xml, label, size, semitones = 0, names = false, form, className, muted = 'text-muted-foreground' }) => {
  const t = useT();
  const root = React.useRef<HTMLDivElement | null>(null);
  const host = React.useRef<HTMLDivElement | null>(null);
  const osmd = React.useRef<Osmd | null>(null);
  const [loaded, setLoaded] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState<'file' | 'engraver' | null>(null);
  const [boxes, setBoxes] = React.useState<Box[]>([]);
  const [look, setLook] = React.useState({ ink: '', width: 0 });
  const zoom = scoreZoom(size);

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
        const lib = await import('opensheetmusicdisplay').catch(() => null);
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
        rules.resetChordAccidentalTexts?.(rules.ChordAccidentalTexts, true);
        const kinds = lib.ChordSymbolEnum as unknown as Record<string, number>;
        for (const [name, text] of Object.entries(engraverChordNames())) {
          if (typeof kinds[name] === 'number') rules.ChordSymbolLabelTexts.setValue(kinds[name], text);
        }
        const renames = engraverRenames();
        for (const c of (rules.CustomChords ?? []) as { alternateName: string }[]) c.alternateName = renames[c.alternateName] ?? c.alternateName;
        await o.load(xml);
        if (!live) return;
        osmd.current = o;
        setLoaded(xml);
      } catch {
        if (live) setFailed('file');
      }
    })();
    return () => {
      live = false;
      osmd.current = null;
      el.replaceChildren();
    };
  }, [xml, names]);

  // Drawn again only when something it depends on changed.
  React.useEffect(() => {
    const o = osmd.current;
    if (!o || loaded !== xml || !look.width) return;
    try {
      o.setOptions(inkOptions(look.ink || '#000'));
      o.Zoom = zoom;
      o.Sheet.Transpose = semitones;
      o.updateGraphic();
      o.render();
      host.current?.querySelectorAll('svg').forEach((svg) => svg.setAttribute('aria-hidden', 'true'));
      setBoxes(measureBoxes(o));
    } catch {
      setFailed('file');
    }
  }, [loaded, xml, look, zoom, semitones]);

  /** Measure → the chart cells it is ("section:bar"). */
  const cells = React.useMemo(() => {
    const out = new Map<number, string>();
    let n = 0;
    form?.chart.sections.forEach((s, section) => s.bars.forEach((_, bar) => out.set(form.measures[n++], `${section}:${bar}`)));
    return out;
  }, [form]);

  const ready = boxes.length > 0 && !failed;
  return (
    <div ref={root} data-score-sheet={failed ? 'error' : ready ? 'ready' : 'loading'} className={cn('relative w-full min-w-0', className)}>
      <div ref={host} role="img" aria-label={label} className={cn('relative w-full overflow-hidden', !ready && 'invisible h-0')} />
      {boxes.map((b) => (
        <span
          key={b.measure}
          aria-hidden
          data-cell={cells.get(b.measure)}
          data-measure={b.measure}
          // The bars of a long rest lie one on the other: held, it is its first bar.
          className={cn('absolute rounded-[6px]', b.rest && b.rest[0] > 1 && 'pointer-events-none')}
          style={{ left: b.left, top: b.top, width: b.width, height: b.height }}
        >
          {/* Counting a long rest: seen on the bar being played (follow.css). */}
          {b.rest && <span className="bw-rest-count bw-label-sm">{b.rest.join('/')}</span>}
        </span>
      ))}
      {!ready && (
        <p role={failed ? 'alert' : 'status'} className={cn('bw-body-md py-4', muted)}>
          {failed === 'engraver' ? t('This score isn’t on this device yet. It opens as soon as you’re online.') : failed ? t('This score couldn’t be shown. Check that the file is MusicXML (.musicxml or .mxl).') : t('Loading score…')}
        </p>
      )}
    </div>
  );
};

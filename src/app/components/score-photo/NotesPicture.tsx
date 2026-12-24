import React from 'react';
import { useT } from '@/lib/i18n';
import { cn } from '@/app/components/ui/utils';
import type { NoteAt, VoiceKey } from '@/lib/scorePhoto/edit';

/**
 * What was read, drawn as notes. OpenSheetMusicDisplay is its own chunk, only
 * loaded here. (At integration this can become the shared ScoreSheet.)
 *
 * - `one`: a single bar as large as the space allows, each note a button when
 *   `onNote` is given.
 * - otherwise the whole score, wrapped to the width, each bar of each staff a button
 *   when `onBar` is given.
 */
type Osmd = import('opensheetmusicdisplay').OpenSheetMusicDisplay;

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
interface NoteBox extends Box {
  at: NoteAt;
}
interface BarBox extends Box {
  part: number;
  bar: number;
}
interface Drawn {
  /** The drawing's own size, after cutting the empty margins. */
  width: number;
  height: number;
  notes: NoteBox[];
  bars: BarBox[];
}

/** The largest a single bar is drawn: beyond this the notes only get fat. */
const MAX_SCALE = 1.9;
const UNIT = 10;

const inkOptions = (ink: string) => ({
  defaultColorMusic: ink,
  defaultColorNotehead: ink,
  defaultColorStem: ink,
  defaultColorRest: ink,
  defaultColorLabel: ink,
  defaultColorTitle: ink,
  defaultColorChordSymbol: ink,
});

const boxOf = (el: Element | null | undefined): DOMRect | null => {
  try {
    const b = (el as SVGGraphicsElement | null)?.getBBox?.();
    return b && b.width >= 0 && b.height > 0 ? b : null;
  } catch {
    return null;
  }
};

/** Every note of the one bar: where it is drawn, and which one it is in the reading. */
function noteBoxes(osmd: Osmd): NoteBox[] {
  const out: NoteBox[] = [];
  const count = new Map<number, number>();
  const measure = osmd.GraphicSheet?.MeasureList?.[0]?.[0];
  for (const entry of measure?.staffEntries ?? []) {
    for (const voice of entry.graphicalVoiceEntries) {
      const id = voice.parentVoiceEntry.ParentVoice.VoiceId;
      const index = count.get(id) ?? 0;
      count.set(id, index + 1);
      const key: VoiceKey = id === 2 ? 'voice2' : 'notes';
      const g = (voice.notes[0] as unknown as { getSVGGElement?: () => SVGGElement | null } | undefined)?.getSVGGElement?.();
      const b = boxOf(g);
      if (b) out.push({ at: { voice: key, index }, left: b.x, top: b.y, width: b.width, height: b.height });
    }
  }
  return out;
}

function barBoxes(osmd: Osmd): BarBox[] {
  const k = UNIT * osmd.Zoom;
  return (osmd.GraphicSheet?.MeasureList ?? []).flatMap((staves, bar) =>
    // One staff is one part (toMusicXml): the staff's place is the part's.
    staves.flatMap((s, part) => {
      const at = s?.PositionAndShape;
      return at ? [{ part, bar, left: at.AbsolutePosition.x * k, top: (at.AbsolutePosition.y - 2) * k, width: at.Size.width * k, height: 8 * k }] : [];
    }),
  );
}

export const NotesPicture: React.FC<{
  xml: string;
  label: string;
  one?: boolean;
  selected?: NoteAt | null;
  onNote?: (at: NoteAt) => void;
  noteLabel?: (at: NoteAt) => string;
  onBar?: (part: number, bar: number) => void;
  barLabel?: (part: number, bar: number) => string;
  className?: string;
}> = ({ xml, label, one = false, selected, onNote, noteLabel, onBar, barLabel, className }) => {
  const t = useT();
  const root = React.useRef<HTMLDivElement | null>(null);
  const host = React.useRef<HTMLDivElement | null>(null);
  const [look, setLook] = React.useState({ ink: '', w: 0, h: 0 });
  const [drawn, setDrawn] = React.useState<Drawn | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    let frame = 0;
    const read = () => {
      const next = { ink: getComputedStyle(el).color, w: Math.round(el.clientWidth), h: Math.round(el.clientHeight) };
      setLook((was) => (was.ink === next.ink && was.w === next.w && was.h === next.h ? was : next));
    };
    const soon = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(read);
    };
    read();
    const theme = new MutationObserver(soon);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
    const size = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(soon);
    size?.observe(el);
    return () => {
      theme.disconnect();
      size?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  // One bar is drawn once at its own size and scaled; the whole score is laid out for the width.
  const layoutWidth = one ? 0 : look.w;
  React.useEffect(() => {
    const el = host.current;
    if (!el || !look.ink || (!one && !layoutWidth)) return;
    let live = true;
    void (async () => {
      try {
        const lib = await import('opensheetmusicdisplay');
        if (!live) return;
        const sheet = document.createElement('div');
        sheet.style.width = `${one ? 1400 : layoutWidth}px`;
        const osmd = new lib.OpenSheetMusicDisplay(sheet, {
          backend: 'svg',
          autoResize: false,
          drawTitle: false,
          drawSubtitle: false,
          drawComposer: false,
          drawLyricist: false,
          drawCredits: false,
          drawPartNames: !one,
          drawPartAbbreviations: !one,
          drawMeasureNumbers: !one,
          drawMeasureNumbersOnlyAtSystemStart: true,
          renderSingleHorizontalStaffline: one,
          drawingParameters: 'compact',
          defaultFontFamily: 'Geist, system-ui, sans-serif',
          disableCursor: true,
          pageBackgroundColor: 'transparent',
          ...inkOptions(look.ink),
        });
        await osmd.load(xml);
        if (!live) return;
        // Measuring needs the drawing in the page; what was there stays until then.
        sheet.style.position = 'absolute';
        sheet.style.visibility = 'hidden';
        el.appendChild(sheet);
        osmd.Zoom = one ? 1 : Math.min(1, Math.max(0.62, layoutWidth / 620));
        osmd.render();
        const svg = sheet.querySelector('svg');
        if (!svg) throw new Error('Nothing drawn');
        svg.setAttribute('aria-hidden', 'true');
        const ink = one ? boxOf(svg) : null;
        const pad = 6;
        const view = ink
          ? { x: ink.x - pad, y: ink.y - pad, w: ink.width + pad * 2, h: ink.height + pad * 2 }
          : { x: 0, y: 0, w: svg.clientWidth || layoutWidth || 1, h: svg.clientHeight || 1 };
        const inView = <B extends Box>(b: B): B => ({ ...b, left: b.left - view.x, top: b.top - view.y });
        const next: Drawn = {
          width: view.w,
          height: view.h,
          notes: one ? noteBoxes(osmd).map(inView) : [],
          bars: one ? [] : barBoxes(osmd).map(inView),
        };
        if (one) {
          svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
          svg.setAttribute('width', '100%');
          svg.setAttribute('height', '100%');
          svg.style.width = '100%';
          svg.style.height = '100%';
        }
        sheet.style.position = '';
        sheet.style.visibility = '';
        sheet.style.width = '100%';
        sheet.style.height = '100%';
        el.replaceChildren(sheet);
        setDrawn(next);
        setFailed(false);
      } catch {
        if (live) setFailed(true);
      }
    })();
    return () => {
      live = false;
    };
  }, [xml, one, layoutWidth, look.ink]);

  const k = !drawn ? 1 : one ? Math.min(MAX_SCALE, look.w / drawn.width, look.h ? look.h / drawn.height : MAX_SCALE) : 1;
  const place = (b: Box, grow = 0): React.CSSProperties => ({ left: b.left * k - grow, top: b.top * k - grow, width: b.width * k + grow * 2, height: b.height * k + grow * 2 });
  return (
    <div
      ref={root}
      data-notes-picture={failed ? 'error' : drawn ? 'ready' : 'loading'}
      className={cn('relative w-full min-w-0 flex items-center justify-center', one && 'h-full min-h-[84px] overflow-hidden', className)}
    >
      <div className={cn('relative shrink-0', (!drawn || failed) && 'invisible')} style={drawn ? { width: drawn.width * k, height: drawn.height * k } : { width: 1, height: 1 }}>
        <div ref={host} role="img" aria-label={label} className="absolute inset-0" />
        {!failed &&
          drawn?.notes.map((b) => {
            const on = selected?.voice === b.at.voice && selected.index === b.at.index;
            return onNote ? (
              <button
                key={`${b.at.voice}${b.at.index}`}
                type="button"
                aria-pressed={on}
                aria-label={noteLabel?.(b.at)}
                data-note={`${b.at.voice}:${b.at.index}`}
                onClick={() => onNote(b.at)}
                className={cn('absolute rounded-[10px] focus-visible:outline-2 focus-visible:outline-foreground', on && 'bg-accent/45 outline outline-2 outline-accent-ink')}
                style={place(b, 5)}
              />
            ) : null;
          })}
        {!failed &&
          onBar &&
          drawn?.bars.map((b) => (
            <button
              key={`${b.part}:${b.bar}`}
              type="button"
              aria-label={barLabel?.(b.part, b.bar)}
              data-bar={`${b.part}:${b.bar}`}
              onClick={() => onBar(b.part, b.bar)}
              className="absolute rounded-[8px] hover:bg-foreground/[0.06] focus-visible:outline-2 focus-visible:outline-foreground"
              style={place(b)}
            />
          ))}
      </div>
      {(failed || !drawn) && (
        <p role={failed ? 'alert' : 'status'} className="absolute inset-0 flex items-center justify-center text-center bw-body-md text-muted-foreground">
          {failed ? t('These notes couldn’t be drawn. Compare them with the photo and fix them.') : t('Drawing the notes…')}
        </p>
      )}
    </div>
  );
};

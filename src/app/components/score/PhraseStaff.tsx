import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { cutBars, type Phrase } from '@/lib/phrase';
import { playerName } from '@/lib/songPage/barMusic';
import { inkOptions, loadEngraver, measureBoxes, measureNotes, type Box, type NoteBox, type Osmd } from './ScoreSheet';

export interface Drawn { boxes: Box[]; notes: NoteBox[]; width: number; /** px between two lines. */ gap: number }
/** The editor's scale: its own, or smaller to fit the room, never under 0.8. */
export const growZoom = (zoom: number, room: number, need: number) => (room > 0 ? Math.max(Math.min(0.8, zoom), Math.min(zoom, room / need)) : zoom);

/**
 * A few bars on one line of staff, by the same engraver as the scores.
 * The ink is the text colour itself, so every theme is right at once, with nothing to draw again.
 * `fit`: as large as the room allows, never under `min`; then `onTight` asks for more room.
 * `grow`: its own size, as wide as it needs (the editor: it scrolls).
 */
export const PhraseStaff: React.FC<{ xml: string; label: string; semitones?: number; zoom?: number; min?: number; grow?: boolean; time?: boolean; /** Room over and under the staff, in staff spaces: where notes will go. */ air?: number; onTight?: () => void; onDrawn?: (d: Drawn) => void; className?: string }> = ({ xml, label, semitones = 0, zoom = 0.8, min = 0.56, grow, time, air = 0.4, onTight, onDrawn, className }) => {
  const t = useT();
  const root = React.useRef<HTMLDivElement>(null), host = React.useRef<HTMLDivElement>(null), osmd = React.useRef<Osmd | null>(null), last = React.useRef(''), cb = React.useRef({ onTight, onDrawn });
  cb.current = { onTight, onDrawn };
  const [look, setLook] = React.useState({ width: 0 }), [state, setState] = React.useState<'loading' | 'ready' | 'error'>('loading');
  React.useLayoutEffect(() => {
    const el = root.current!; let frame = 0;
    const read = () => { const width = Math.floor(el.clientWidth); setLook((was) => (was.width === width ? was : { width })); };
    const soon = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(read); };
    read();
    const width = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(soon); width?.observe(el);
    return () => { width?.disconnect(); cancelAnimationFrame(frame); };
  }, []);
  React.useEffect(() => {
    if (!look.width) return; let live = true;
    void (async () => {
      try {
        const lib = await loadEngraver(); if (!live || !host.current) return;
        const el = host.current;
        if (!osmd.current) {
          osmd.current = new lib.OpenSheetMusicDisplay(el, { backend: 'svg', autoResize: false, drawTitle: false, drawSubtitle: false, drawComposer: false, drawLyricist: false, drawCredits: false, drawPartNames: false, drawPartAbbreviations: false, drawMeasureNumbers: false, autoGenerateMultipleRestMeasuresFromRestMeasures: false, drawingParameters: 'compact', defaultFontFamily: 'Geist, system-ui, sans-serif', disableCursor: true, pageBackgroundColor: 'transparent' });
          osmd.current.TransposeCalculator = new lib.TransposeCalculator();
          const r = osmd.current.EngravingRules; r.PageLeftMargin = 0.3; r.PageRightMargin = 0.3; r.PageTopMargin = air; r.PageBottomMargin = air; r.VoiceSpacingMultiplierVexflow = 0.6; r.VoiceSpacingAddendVexflow = 1; r.RenderTimeSignatures = !!time;
        }
        const o = osmd.current;
        if (last.current !== xml) { await o.load(xml); if (!live) return; last.current = xml; }
        o.setOptions(inkOptions('currentColor')); o.Sheet.Transpose = semitones; o.updateGraphic();
        // Its own width, on one endless line; then the size it is read at.
        const rules = o.EngravingRules, draw = (z: number, one = false) => { rules.RenderSingleHorizontalStaffline = one; rules.StretchLastSystemLine = !one; o.Zoom = z; o.render(); return measureBoxes(o); };
        el.style.width = ''; const one = draw(1, true), need = Math.max(...one.map((b) => b.left + b.width)) + 6; let z = zoom, boxes: Box[];
        if (grow) {
          // The editor's own strip (`data-roll`): smaller first, so that two bars read whole on a phone 360 wide, and only then it scrolls (7.6).
          const strip = el.closest<HTMLElement>('[data-roll]');
          const room = strip ? strip.clientWidth - parseFloat(getComputedStyle(strip).paddingLeft) * 2 : look.width;
          z = growZoom(zoom, room, need);
          el.style.width = `${Math.max(Math.min(look.width, room), Math.ceil(need * z))}px`; boxes = draw(z);
        }
        else {
          z = Math.min(zoom, look.width / need); if (z < min) { z = min; cb.current.onTight?.(); }
          const lines = () => new Set(boxes.map((b) => Math.round(b.top))).size; boxes = draw(z);
          while (lines() > 1 && z - 0.04 >= min) boxes = draw((z -= 0.04));
        }
        el.querySelectorAll('svg').forEach((s) => s.setAttribute('aria-hidden', 'true'));
        setState('ready'); cb.current.onDrawn?.({ boxes, notes: measureNotes(o, el), width: el.clientWidth, gap: 10 * z });
      } catch { if (live) setState('error'); }
    })();
    return () => { live = false; };
  }, [xml, look, semitones, zoom, min, grow, time]);
  return (
    <div ref={root} data-staff={state} className={cn('relative min-w-0', className)}>
      <div ref={host} role="img" aria-label={label} className={cn('relative', !grow && 'overflow-hidden', state !== 'ready' && 'min-h-[40px]')} />
      {state === 'error' && <p role="alert" className="bw-body-sm">{t('These notes couldn’t be drawn.')}</p>}
    </div>
  );
};

/** A phrase under its bars, one strip for each row of the chart it crosses: the staff stands under its own bars, or takes the row when it is dense. */
export const PhraseStrip: React.FC<{ phrase: Phrase; from: number; bars: number; col: number; first: number; cell: string; size: number; muted: string }> = ({ phrase, from, bars, col, first, cell, size, muted }) => {
  const xml = React.useMemo(() => cutBars(phrase.xml, from, bars), [phrase.xml, from, bars]), [full, setFull] = React.useState(false), box = React.useRef<HTMLDivElement>(null), wide = full || bars === 4;
  React.useEffect(() => setFull(false), [xml, size, phrase.up]);
  React.useEffect(() => { const el = box.current; if (!el || typeof ResizeObserver === 'undefined') return; let w = el.clientWidth; const o = new ResizeObserver(() => { if (Math.abs(el.clientWidth - w) > 1) { w = el.clientWidth; setFull(false); } }); o.observe(el); return () => o.disconnect(); }, []);
  const t = useT(), who = playerName(phrase.name, t);
  const where = bars > 1 ? t('bars {from}–{to}', { from: first + 1, to: first + bars }) : t('bar {bar}', { bar: first + 1 });
  return (
    <div ref={box} data-phrase={cell} className="min-w-0 pb-1" style={{ gridColumn: '1 / -1' }}>
      <div className="min-w-0" style={wide ? undefined : { marginLeft: `${col * 25}%`, width: `${bars * 25}%` }}>
        <p className={cn('bw-label-xs normal-case truncate', muted)}>{who}{full && bars < 4 && ` · ${where}`}</p>
        <PhraseStaff key={String(full)} xml={xml} semitones={phrase.up ?? 0} zoom={Math.max(0.6, Math.min(1.1, size / 30))} min={0.56} label={t('{name}, notes for {where}', { name: who, where })} onTight={wide ? undefined : () => setFull(true)} />
      </div>
    </div>
  );
};

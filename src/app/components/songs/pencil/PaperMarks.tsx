import React from 'react';
import { flushSync } from 'react-dom';
import { useT } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { widthOf } from '@/lib/songPage/inkWidth';
import { useBandPencil, useMyMarks } from '@/lib/songPage/myMarks';
import { useBandMarks } from '@/lib/songPage/prefs';
import { anchorOn, applyOnPaper, drawOnPaper, inkOn, lostOn, markOn, PaperInk, PULLED, rubbed, shownAt, textUnderFinger, turnsTo, U, type Pt, type Sheet } from '@/lib/songPage/paperMarks';
import { isKind, viewOf, WHOSE, whoseOf, type PencilMark } from '@/lib/songPage/pencil';
import { usePersonalScope } from '@/app/components/songs/PersonalLayer';
import { useToolName, useWhoseName } from './toolName';
import { PencilContext, withTyped, type Pencil } from './usePencil';
import { BandPlays, useMarksSong } from './MyMarks';

const NONE: PencilMark[] = [];
interface OnPages {
  /** In hand: a finger on a page writes. */
  pencil: Pencil | null;
  /** The band's and mine on these pages, with the words being typed or moved. */
  marks: PencilMark[];
  setShift: (m: PencilMark | null) => void;
}

/** My pencil over the pages of a PDF or photos, all together: the bar's words come from here. */
export function usePagesPencil(sheets: Sheet[] | null): OnPages {
  const scope = usePersonalScope();
  const pencil = React.useContext(PencilContext);
  const song = useMarksSong();
  const songId = scope?.song?.id ?? song;
  const saved = useMyMarks(scope?.song?.id);
  const bandSaved = useBandPencil(songId);
  // While the band plays, what comes in waits.
  const playing = React.useContext(BandPlays);
  const kept = React.useRef({ songId, marks: bandSaved });
  if (!playing || kept.current.songId !== songId) kept.current = { songId, marks: bandSaved };
  const theirs = kept.current.marks;
  const bandOn = useBandMarks();
  const on = !!pencil?.on;
  const forBand = on && !!pencil?.forBand;
  const [shift, setShift] = React.useState<PencilMark | null>(null);
  const onPaper = (m: PencilMark) => viewOf(m) === 'paper' && isKind(m.k);
  const all = React.useMemo(
    () => {
      const mine = scope?.show || on ? saved.filter(onPaper) : NONE;
      const band = bandOn || on ? theirs.filter(onPaper) : NONE;
      return band.length ? [...band, ...mine] : mine;
    },
    [saved, theirs, scope?.show, on, bandOn],
  );
  const { ask, typed } = pencil ?? {};
  const marks = React.useMemo(() => withTyped(all, ask, typed, shift), [all, ask, typed, shift]);

  const setUnder = pencil?.setUnder;
  const reach = React.useMemo(() => (on ? all.filter((m) => !!m.band === forBand) : NONE), [all, on, forBand]);
  const lost = React.useMemo(() => (sheets ? lostOn(reach, sheets) : NONE), [reach, sheets]);
  const drawn = reach.length - lost.length;
  React.useEffect(() => {
    if (on && setUnder && sheets) setUnder({ drawn, lost, once: 0, moved: 0, on: 'pages', places: true, notes: false });
  }, [on, setUnder, sheets, drawn, lost]);
  React.useEffect(() => (on && setUnder ? () => setUnder(null) : undefined), [on, setUnder]);
  return { pencil: on ? pencil : null, marks, setShift };
}

/** What is written on one page; with the pencil in hand, what a finger writes on it. Laid over the page whole, its margins too. */
export const PageMarks: React.FC<{ sheet: Sheet; on: OnPages; label: string; dark: boolean }> = ({ sheet, on: { pencil, marks, setShift }, label, dark }) => {
  const nameOf = useToolName();
  const whoseName = useWhoseName();
  const t = useT();
  const [begun, setBegun] = React.useState<PencilMark | null>(null);
  const [off, setOff] = React.useState<ReadonlySet<PencilMark> | null>(null);
  const mine = React.useMemo(() => marks.filter((m) => turnsTo(m, sheet) !== null), [marks, sheet]);
  const shown = [...(off ? mine.filter((m) => !off.has(m)) : mine), ...(begun ? [pencil?.forBand ? { ...begun, band: true as const } : begun] : [])];
  return (
    <span data-my-marks="">
      <PaperInk marks={shown} sheet={sheet} dark={dark} />
      {WHOSE.map((whose) => {
        const heard = mine.filter((m) => whoseOf(m) === whose);
        return heard.length > 0 && (
          <ul key={whose} className="sr-only" aria-label={whoseName(whose)}>
            {heard.map((m, i) => <li key={m.id ?? i}>{m.k === 'text' ? m.t : isKind(m.k) ? nameOf(m.k) : ''}</li>)}
          </ul>
        );
      })}
      {pencil && <PaperHand key={`${pencil.tool} ${pencil.rub} ${pencil.who}`} {...{ sheet, mine: mine.filter((m) => !!m.band === pencil.forBand), pencil, label, dark, setBegun, setOff, setShift }} />}
    </span>
  );
};

type Gesture =
  | { k: 'stroke'; from: Pt; line: Pt[]; moved: boolean }
  | { k: 'wipe'; at: Pt; moved: boolean; off: Set<PencilMark> }
  | { k: 'grab'; m: PencilMark; from: Pt; off: Pt; to?: PencilMark };
interface HandProps {
  sheet: Sheet;
  mine: PencilMark[];
  pencil: Pencil;
  label: string;
  dark: boolean;
  setBegun: (m: PencilMark | null) => void;
  setOff: (s: ReadonlySet<PencilMark> | null) => void;
  setShift: (m: PencilMark | null) => void;
}
const STEPS: Record<string, [number, number] | undefined> = { ArrowRight: [0.03, 0], ArrowLeft: [-0.03, 0], ArrowDown: [0, 0.02], ArrowUp: [0, -0.02] };
const within = (n: number) => Math.max(0, Math.min(1, n));

/**
 * What takes the finger on a page while the pencil is in hand. There are no words or notes to hold a mark here:
 * it goes exactly where it is put. What is pulled takes one finger anywhere, two move the page (PagesView).
 */
const PaperHand: React.FC<HandProps> = ({ sheet, mine, pencil: p, label, dark, setBegun, setOff, setShift }) => {
  const t = useT();
  const nameOf = useToolName();
  const self = React.useRef<HTMLDivElement | null>(null);
  const g = React.useRef<Gesture | null>(null);
  const fingers = React.useRef(new Set<number>());
  /** A tap that has to open the keyboard waits for its click: only then iOS lets the field have it. */
  const tapped = React.useRef(false);
  const [cursor, setCursor] = React.useState<Pt | null>(null);
  const { tool, rub } = p;
  const pulled = rub || PULLED.includes(tool);
  const color = tool === 'marker' ? p.color : undefined;

  const clear = () => {
    g.current = null;
    setBegun(null);
    setOff(null);
    setShift(null);
  };
  const clearNow = React.useRef(clear);
  clearNow.current = clear;
  React.useEffect(() => () => clearNow.current(), []);
  // In hand, or done typing: the keyboard goes on from the page being read, unless it is on the tools.
  const typing = !!p.ask;
  React.useEffect(() => {
    const r = self.current?.getBoundingClientRect();
    const middle = window.innerHeight / 2;
    if (!typing && r && r.top <= middle && r.bottom >= middle && !document.activeElement?.closest('[data-pencil-bar]')) self.current?.focus({ preventScroll: true });
  }, [typing]);

  const at = (e: { clientX: number; clientY: number }): Pt => {
    const r = self.current!.getBoundingClientRect();
    return { x: within((e.clientX - r.left) / (r.width || 1)), y: within((e.clientY - r.top) / (r.height || 1)) };
  };
  /** Page units in a pixel of the screen, as large as the page is now. */
  const px = () => U / (self.current?.getBoundingClientRect().width || U);
  /** How far apart two points are, in pixels. */
  const far = (a: Pt, b: Pt) => Math.hypot((a.x - b.x) * U, (a.y - b.y) * U * sheet.tall) / px();
  const done = (next: PencilMark[]) => {
    if (p.change(next)) haptic.tap();
  };
  const without = (gone: Iterable<PencilMark>) => {
    const ids = new Set([...gone].map((m) => m.id));
    return p.marks.filter((m) => !ids.has(m.id));
  };
  const writeAt = (pt: Pt) => {
    const was = textUnderFinger(mine, sheet, pt, px());
    // The words stand on the finger, not under it.
    p.askFor(was ?? markOn(sheet, 'text', { x: pt.x, y: within(pt.y + 8 / (U * sheet.tall)) }, null), was);
  };
  const tap = (pt: Pt) => {
    if (rub) {
      const gone = rubbed(mine, sheet, pt, px(), true);
      if (gone.length) done(without(gone));
    } else if (tool === 'draw') {
      // A tap with it, on a line already drawn: rubbed out, as with the other tools.
      const [was] = rubbed(mine.filter((m) => m.k === 'draw'), sheet, pt, px(), true);
      if (was) done(without([was]));
    } else {
      // Only what is on this page can be under the finger.
      const next = applyOnPaper(mine, sheet, tool, pt, null, px(), color);
      const left = new Set(next);
      done([...p.marks.filter((m) => !mine.includes(m) || left.has(m)), ...next.filter((m) => !mine.includes(m))]);
    }
  };

  const down = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.isPrimary) fingers.current.clear();
    fingers.current.add(e.pointerId);
    tapped.current = false;
    setCursor(null);
    clear();
    // A second finger moves the page, or makes it larger: what the first one had begun is dropped.
    if (fingers.current.size > 1) return;
    const pt = at(e);
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (rub) g.current = { k: 'wipe', at: pt, moved: false, off: new Set() };
    else if (p.ask || tool === 'text') {
      tapped.current = true;
      const m = p.ask ? null : textUnderFinger(mine, sheet, pt, px());
      const s = m && shownAt(m, sheet);
      if (m && s) g.current = { k: 'grab', m, from: pt, off: { x: s.x - pt.x, y: s.y - pt.y } };
    } else {
      g.current = { k: 'stroke', from: pt, line: [pt], moved: false };
      // What sits on one point is there under the finger, and goes with it until it is lifted.
      if (!pulled) setBegun(markOn(sheet, tool, pt, null, color));
    }
  };
  const move = (e: React.PointerEvent) => {
    e.stopPropagation();
    const now = g.current;
    if (!now || fingers.current.size !== 1 || !fingers.current.has(e.pointerId)) return;
    const pt = at(e);
    if (now.k === 'stroke') {
      if (!now.moved && far(now.from, pt) < 6) return;
      now.moved = true;
      now.line.push(pt);
      setBegun(tool === 'draw' ? { a: anchorOn(sheet, now.from), k: 'draw', f: sheet.f, d: now.line.map((q) => `${q.x},${q.y}`).join(' ') } : pulled ? markOn(sheet, tool, now.from, pt, color) : markOn(sheet, tool, pt, null, color));
    } else if (now.k === 'wipe') {
      const n = far(now.at, pt);
      if (!now.moved && n < 6) return;
      now.moved = true;
      const was = now.off.size;
      // A quick finger skips over things: what lies between counts too.
      const steps = Math.max(1, Math.ceil(n / 8));
      for (let i = 0; i <= steps; i++) rubbed(mine, sheet, { x: now.at.x + ((pt.x - now.at.x) * i) / steps, y: now.at.y + ((pt.y - now.at.y) * i) / steps }, px(), false).forEach((m) => now.off.add(m));
      now.at = pt;
      if (now.off.size !== was) setOff(new Set(now.off));
    } else {
      if (!now.to && far(now.from, pt) < 6) return;
      tapped.current = false;
      now.to = { ...now.m, a: anchorOn(sheet, { x: within(pt.x + now.off.x), y: within(pt.y + now.off.y) }) };
      setShift(now.to);
    }
  };
  const up = (e: React.PointerEvent) => {
    e.stopPropagation();
    const mineNow = fingers.current.has(e.pointerId);
    fingers.current.delete(e.pointerId);
    const now = g.current;
    if (!mineNow || !now) return;
    clear();
    if (e.type === 'pointercancel') return;
    if (now.k === 'stroke') {
      if (!now.moved) tap(now.from);
      else if (tool === 'draw') done(drawOnPaper(p.marks, sheet, now.line));
      else if (pulled) done(applyOnPaper(p.marks, sheet, tool, now.from, now.line[now.line.length - 1], px(), color));
      else done([...p.marks, markOn(sheet, tool, now.line[now.line.length - 1], null)]);
    } else if (now.k === 'wipe') {
      if (!now.moved) tap(now.at);
      else if (now.off.size) done(without(now.off));
    } else if (now.to) done(p.marks.map((m) => (m.id === now.to!.id ? now.to! : m)));
  };
  const click = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!tapped.current) return;
    tapped.current = false;
    // The page tapped while typing: that's it, written.
    if (p.ask) p.write();
    else {
      const pt = at(e);
      flushSync(() => writeAt(pt));
    }
  };
  /** With the keyboard: a point goes over the page, a line of words at a time. */
  const keys = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    const step = STEPS[e.key];
    const [bx, by, bw, bh] = sheet.box ?? [0, 0, 1, 1];
    if (step) {
      e.preventDefault();
      e.stopPropagation();
      const c = cursor ?? { x: bx + bw / 2, y: by + Math.min(bh / 2, 0.2) };
      setCursor(cursor ? { x: Math.max(bx, Math.min(bx + bw, c.x + step[0])), y: Math.max(by, Math.min(by + bh, c.y + step[1])) } : c);
      return;
    }
    if ((e.key !== 'Enter' && e.key !== ' ') || !cursor) return;
    e.preventDefault();
    if (!rub && tool === 'text') writeAt(cursor);
    else tap(cursor);
  };
  const point = React.useRef<HTMLSpanElement | null>(null);
  React.useEffect(() => {
    if (cursor) point.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [cursor]);
  const here = cursor ? rubbed(mine, sheet, cursor, px(), false) : [];
  return (
    <span className="contents" style={inkOn(dark)}>
      <div
        ref={self}
        data-pencil-hand
        role="application"
        tabIndex={0}
        aria-label={`${label}. ${p.forBand ? t('The page, with the pencil for the band. Arrows move, Enter writes.') : t('The page, with my pencil. Arrows move, Enter writes.')}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onClick={click}
        onKeyDown={keys}
        onBlur={() => setCursor(null)}
        onContextMenu={(e) => e.preventDefault()}
        className="absolute inset-0 z-[2] cursor-crosshair select-none [-webkit-touch-callout:none] outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[color:var(--ring)]"
        // What sits on a point leaves one finger to scroll; what is pulled goes anywhere, and two fingers move the page.
        style={{ touchAction: pulled ? 'none' : 'pan-x pan-y' }}
      >
        {/* Written words can be picked up and pulled anywhere. */}
        {tool === 'text' && !rub && !p.ask && mine.filter((m) => m.k === 'text').map((m) => {
          const s = shownAt(m, sheet);
          return s && <span key={m.id} aria-hidden data-grab className="absolute cursor-move" style={{ left: `${s.x * 100}%`, top: `${s.y * 100}%`, width: `${widthOf(33)(m.t ?? '') / 10}%`, height: 44, transform: 'translateY(-60%)', touchAction: 'none' }} />;
        })}
        {cursor && <span ref={point} aria-hidden data-pencil-point className="absolute w-4 h-4 -ml-2 -mt-2 rounded-full border-2" style={{ left: `${cursor.x * 100}%`, top: `${cursor.y * 100}%`, borderColor: p.forBand ? 'var(--accent-rehearsal-ink)' : 'var(--accent-personal-ink)' }} />}
      </div>
      <span className="sr-only" role="status">
        {cursor ? [`${Math.round(cursor.x * 100)}%, ${Math.round(cursor.y * 100)}%`, ...here.map((m) => (m.k === 'text' ? m.t : isKind(m.k) ? nameOf(m.k) : ''))].join(', ') : ''}
      </span>
    </span>
  );
};

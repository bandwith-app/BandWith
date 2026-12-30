import React from 'react';
import { flushSync } from 'react-dom';
import { useT } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { drawOn, lineAt, nearest, RANGE, spotFor, textAt, textUnder, under, applyTool, type Drawn, type OnPage, type PencilMark, type PencilPage, type Spot } from '@/lib/songPage/pencil';
import { openMyNote, rubMyNote, usePersonalScope } from '@/app/components/songs/PersonalLayer';
import { useTranspose } from '@/app/components/ui/Transpose';
import { useToolName } from './toolName';
import type { Pencil } from './usePencil';

/** Around the page: a finger that starts beside the first word is still on it. Above it, less: something else may be there. */
const EDGE = 16;
const TOP = 4;
type Gesture =
  | { k: 'aim'; i: number; j: number }
  | { k: 'wipe'; x: number; y: number; moved: boolean; off: Set<PencilMark> }
  | { k: 'draw'; line: [number, number][]; moved: boolean }
  | { k: 'grab'; d: Drawn; x: number; y: number; dx: number; dy: number; moved: boolean; to?: PencilMark };

interface HandProps {
  root: HTMLElement;
  page: PencilPage;
  shown: OnPage;
  lyrics: string;
  pencil: Pencil;
  aimNotes: boolean;
  called: (d: { from: number; to: number; on: 'place' | 'note' }) => string;
  setAim: (a: [number, number] | null) => void;
  setLine: (l: [number, number][] | null) => void;
  setOff: (s: ReadonlySet<PencilMark> | null) => void;
  setShift: (m: PencilMark | null) => void;
}

/** What takes the finger while the pencil is in hand: it lies over the page, so nothing on it answers with something else. */
export const Hand: React.FC<HandProps> = ({ root, page, shown, lyrics, pencil: p, aimNotes, called, setAim, setLine, setOff, setShift }) => {
  const t = useT();
  const nameOf = useToolName();
  const scope = usePersonalScope();
  const self = React.useRef<HTMLDivElement | null>(null);
  const g = React.useRef<Gesture | null>(null);
  const fingers = React.useRef(new Map<number, number>());
  /** A tap that has to open the keyboard waits for its click: only then iOS lets the field have it. */
  const tapped = React.useRef(false);
  const [key, setKey] = React.useState<number | null>(null);
  const { tool, rub } = p;
  const free = tool === 'draw' && !rub;
  const list: Spot[] = aimNotes ? page.notes : page.places;
  const kindOf = aimNotes ? 'note' : 'place';
  const cursor = key === null ? null : Math.min(key, list.length - 1);

  const clear = () => {
    g.current = null;
    setAim(null);
    setLine(null);
    setOff(null);
    setShift(null);
  };
  // Another tool, or put down in the middle of a stroke: nothing of it stays.
  const clearNow = React.useRef(clear);
  clearNow.current = clear;
  React.useEffect(() => () => clearNow.current(), []);

  // In hand, or done typing: the keyboard goes on from the page, unless it is on the tools.
  const typing = !!p.ask;
  React.useEffect(() => {
    if (!typing && !document.activeElement?.closest('[data-pencil-bar]')) self.current?.focus({ preventScroll: true });
  }, [typing]);

  const moved = useTranspose();
  const at = (e: { clientX: number; clientY: number }): [number, number] => {
    const o = root.getBoundingClientRect();
    const z = o.width && root.offsetWidth ? o.width / root.offsetWidth : 1;
    return [(e.clientX - o.left) / z, (e.clientY - o.top) / z];
  };
  const done = (next: PencilMark[]) => {
    if (p.change(next)) haptic.tap();
  };
  const without = (gone: Iterable<PencilMark>) => {
    const ids = new Set([...gone].map((m) => m.id));
    return p.marks.filter((m) => !ids.has(m.id));
  };
  /** Today's notes, whole under their line, are under this layer too. */
  const noteAt = (e: { clientX: number; clientY: number }) =>
    [...root.querySelectorAll<HTMLElement>('[data-my-note]')].find((x) => {
      const r = x.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    })?.dataset.myNote;
  /** Something printed right there, a word, a chord, a note: what is written goes under it. */
  const onPrint = (x: number, y: number, e: { clientX: number; clientY: number }) => {
    const hit = (r: DOMRect) => e.clientX >= r.left - 3 && e.clientX <= r.right + 3 && e.clientY >= r.top && e.clientY <= r.bottom;
    if (page.view === 'words') return page.places.some(({ r }) => x >= r.left - 3 && x <= r.left + r.width + 3 && y >= r.top && y <= r.top + r.height) || [...root.querySelectorAll('.bw-chord')].some((c) => hit(c.getBoundingClientRect()));
    if (page.view === 'score') return page.notes.some((n) => x >= n.x - 3 && x <= n.x + n.w + 3 && y >= n.ink[0] && y <= n.ink[1]);
    return [...root.querySelectorAll('[data-cell]')].some((c) => {
      const all = c.getBoundingClientRect();
      if (!hit(all)) return false;
      const r = document.createRange();
      r.selectNodeContents(c);
      return [...(r.getClientRects?.() ?? [])].some((q) => q.width > 0 && q.height < all.height * 0.8 && hit(q));
    });
  };
  const textOn = (i: number) => shown.drawn.find((d) => d.k === 'text' && !d.src.d && d.on === kindOf && d.from === i)?.src;
  const writeAt = (e: React.MouseEvent) => {
    // My notes are mine: not reached while I write for the band.
    const id = p.forBand ? undefined : noteAt(e);
    if (id && scope) return openMyNote(scope, id, moved);
    const [x, y] = at(e);
    const was = textAt(shown.drawn, x, y);
    if (was) return p.askFor(was.src, was.src);
    const i = onPrint(x, y, e) ? nearest(list, x, y) : -1;
    if (i >= 0) {
      const there = textOn(i);
      return p.askFor(there ?? textUnder(list[i].a, lyrics), there ?? null);
    }
    const m = spotFor(page, aimNotes, x, y, lyrics);
    if (m) p.askFor(m, null);
  };
  const rubAt = (x: number, y: number, e: React.PointerEvent) => {
    const gone = under(shown.drawn, page, x, y, true);
    if (gone.length) return done(without(gone));
    const id = p.forBand ? undefined : noteAt(e);
    if (id && scope) rubMyNote(scope, id);
  };

  const down = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    tapped.current = false;
    setKey(null);
    const [x, y] = at(e);
    if (free) {
      if (e.isPrimary) fingers.current.clear();
      fingers.current.set(e.pointerId, e.clientY);
      setLine(null);
      // A second finger moves the page: what the first one had begun is dropped.
      g.current = fingers.current.size > 1 ? null : { k: 'draw', line: [[x, y]], moved: false };
      e.currentTarget.setPointerCapture?.(e.pointerId);
      return;
    }
    clear();
    if (!e.isPrimary) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (rub) {
      g.current = { k: 'wipe', x, y, moved: false, off: new Set() };
      return;
    }
    if (p.ask || tool === 'text') {
      tapped.current = true;
      const d = p.ask ? null : textAt(shown.drawn, x, y);
      if (d) {
        const s = d.shapes[0];
        g.current = { k: 'grab', d, x, y, dx: s.x - x, dy: s.y + s.h / 2 - y, moved: false };
      }
      return;
    }
    const i = nearest(list, x, y);
    if (i < 0) return;
    g.current = { k: 'aim', i, j: i };
    setAim([i, i]);
  };
  const move = (e: React.PointerEvent) => {
    e.stopPropagation();
    const [x, y] = at(e);
    if (free) {
      const was = fingers.current.get(e.pointerId);
      if (was === undefined) return;
      fingers.current.set(e.pointerId, e.clientY);
      if (fingers.current.size > 1) {
        // On a chart two fingers also make it larger, and move it (PinchToRead.tsx).
        if (!root.querySelector('[data-pinch-chart]')) root.closest('[data-song-body]')?.scrollBy(0, (was - e.clientY) / fingers.current.size);
        return;
      }
      const f = g.current;
      if (f?.k !== 'draw' || (!f.moved && Math.hypot(x - f.line[0][0], y - f.line[0][1]) < 5)) return;
      f.moved = true;
      f.line.push([Math.max(-EDGE, Math.min(page.width + EDGE, x)), Math.max(-EDGE, y)]);
      setLine([...f.line]);
      return;
    }
    const now = g.current;
    if (!now || !e.isPrimary) return;
    if (now.k === 'wipe') {
      const far = Math.hypot(x - now.x, y - now.y);
      if (!now.moved && far < 6) return;
      now.moved = true;
      const was = now.off.size;
      // A quick finger skips over things: what lies between counts too.
      const steps = Math.max(1, Math.ceil(far / 8));
      for (let i = 0; i <= steps; i++) under(shown.drawn, page, now.x + ((x - now.x) * i) / steps, now.y + ((y - now.y) * i) / steps, false).forEach((m) => now.off.add(m));
      now.x = x;
      now.y = y;
      if (now.off.size !== was) setOff(new Set(now.off));
    } else if (now.k === 'grab') {
      if (!now.moved && Math.hypot(x - now.x, y - now.y) < 6) return;
      now.moved = true;
      tapped.current = false;
      const to = spotFor(page, now.d.on === 'note', Math.max(0, x + now.dx), Math.max(0, y + now.dy), lyrics);
      if (!to) return;
      now.to = { ...to, id: now.d.src.id, t: now.d.src.t, band: now.d.src.band };
      setShift(now.to);
    } else if (now.k === 'aim') {
      const j = nearest(list, x, y, 60);
      if (j < 0 || j === now.j) return;
      now.j = j;
      setAim(RANGE.includes(tool) ? [Math.min(now.i, j), Math.max(now.i, j)] : [j, j]);
    }
  };
  const up = (e: React.PointerEvent) => {
    e.stopPropagation();
    fingers.current.delete(e.pointerId);
    const now = g.current;
    if (free ? now?.k !== 'draw' : !e.isPrimary) return;
    clear();
    if (!now || e.type === 'pointercancel') return;
    const [x, y] = at(e);
    if (now.k === 'draw') {
      // A tap with it, on a line already drawn: rubbed out, as with the other tools.
      const was = now.moved ? null : lineAt(shown.drawn, x, y);
      if (now.moved) done(drawOn(p.marks, page, now.line, lyrics));
      else if (was) done(without([was]));
    } else if (now.k === 'wipe') {
      if (!now.moved) rubAt(x, y, e);
      else if (now.off.size) done(without(now.off));
    } else if (now.k === 'grab') {
      if (now.to) done(p.marks.map((m) => (m.id === now.to!.id ? now.to! : m)));
    } else done(applyTool(p.marks, shown, page, tool, now.i, now.j, aimNotes, lyrics, p.color));
  };
  const click = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!tapped.current) return;
    tapped.current = false;
    // The page tapped while typing: that's it, written.
    if (p.ask) p.write();
    else flushSync(() => writeAt(e));
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget || !list.length) return;
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (step) {
      e.preventDefault();
      e.stopPropagation();
      const next = cursor === null ? 0 : Math.max(0, Math.min(list.length - 1, cursor + step));
      setKey(next);
      setAim([next, next]);
      return;
    }
    if ((e.key !== 'Enter' && e.key !== ' ') || cursor === null) return;
    e.preventDefault();
    if (rub) done(without(marksHere(cursor).map((d) => d.src)));
    else if (tool === 'text') {
      const was = textOn(cursor);
      p.askFor(was ?? textUnder(list[cursor].a, lyrics), was ?? null);
    } else if (tool !== 'draw') done(applyTool(p.marks, shown, page, tool, cursor, cursor, aimNotes, lyrics, p.color));
  };
  const marksHere = (i: number) => shown.drawn.filter((d) => d.on === kindOf && d.from <= i && d.to >= i);
  const texts = tool === 'text' && !rub && !p.ask ? shown.drawn.filter((d) => d.k === 'text') : [];
  return (
    <>
      <div
        ref={self}
        data-pencil-hand
        role="application"
        tabIndex={0}
        aria-label={p.forBand ? t('The page, with the pencil for the band. Arrows move, Enter writes.') : t('The page, with my pencil. Arrows move, Enter writes.')}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onClick={click}
        onKeyDown={keys}
        onBlur={() => {
          setKey(null);
          if (!g.current) setAim(null);
        }}
        onContextMenu={(e) => e.preventDefault()}
        // Over a bar with a sign on it, which stands over its neighbors (ChordChartPage, z-[1]).
        className="absolute z-[2] pointer-events-auto cursor-crosshair select-none [-webkit-touch-callout:none] rounded-[12px] outline-none focus-visible:outline-2 focus-visible:outline-[color:var(--ring)]"
        // Up and down still scrolls; a line drawn by hand goes anywhere, and two fingers move the page.
        style={{ inset: `-${TOP}px -${EDGE}px -${EDGE}px`, touchAction: free ? 'none' : 'pan-y' }}
      >
        {/* Written words can be picked up and pulled anywhere. */}
        {texts.flatMap((d, k) => d.shapes.map((s, i) => <span key={`${k} ${i}`} aria-hidden className="absolute cursor-move" style={{ left: s.x + EDGE - 6, top: s.y + TOP - 8, width: s.w + 12, height: s.h + 16, touchAction: 'none' }} />))}
      </div>
      <span className="sr-only" role="status">
        {cursor === null || !list.length ? '' : [called({ from: cursor, to: cursor, on: kindOf }), ...marksHere(cursor).map((d) => (d.k === 'text' ? d.t : nameOf(d.k)))].join(', ')}
      </span>
    </>
  );
};

import React from 'react';
import { useT } from '@/lib/i18n';
import { numbered } from '@/lib/songPage/anchors';
import { keepScroll, lettersOf, spotsOf, wordsOf } from '@/lib/songPage/drawnWords';
import { useMyMarks } from '@/lib/songPage/myMarks';
import { rowsOf, type NoteSpot, type Rect, type Shape } from '@/lib/songPage/noteShapes';
import { putOn, rowsBetween, type PencilMark, type PencilPage } from '@/lib/songPage/pencil';
import { songLineRefs } from '@/lib/personalNotes';
import { useSongOver } from '@/app/components/ui/SongOver';
import type { NoteBox } from '@/app/components/score/ScoreSheet';
import { usePersonalScope } from '@/app/components/songs/PersonalLayer';
import { cn } from '@/app/components/ui/utils';
import { Hand } from './Hand';
import { Again, colorOf, FreeLine, Highlight, Ink, letterOf, type Letter } from './ink';
import { useToolName } from './toolName';
import { PencilContext } from './usePencil';
import '@/styles/song-reading.css';

const NONE: PencilMark[] = [];
const PINK = 'color-mix(in srgb, var(--accent-personal-ink) 22%, transparent)';

let pad: CanvasRenderingContext2D | null | undefined;
const widthOf = (px: number) => (text: string) => {
  try {
    pad ??= document.createElement('canvas').getContext('2d');
  } catch {
    pad = null;
  }
  if (!pad?.measureText) return Math.ceil(text.length * px * 0.55);
  pad.font = `italic 600 ${px}px ${getComputedStyle(document.body).fontFamily}`;
  return Math.ceil(pad.measureText(text).width) + 2;
};
const fontOf = (el: Element) => parseFloat(getComputedStyle(el).fontSize) || 16;

/** The marks as they were while `still`: what comes in from my other device meanwhile waits. Another song shows its own. */
function useStill(marks: PencilMark[], song: string | undefined, still: boolean): PencilMark[] {
  const kept = React.useRef({ song, marks });
  if (!still || kept.current.song !== song) kept.current = { song, marks };
  return kept.current.marks;
}

/**
 * On the words or the chart: rendered as what SongOver lays over them.
 * `still`: the band plays (Live). A mark that takes room under a line would move the words being read.
 */
export const MyMarks: React.FC<{ still?: boolean }> = ({ still }) => {
  const over = useSongOver();
  if (!over) return null;
  const { root, lyrics, view, rev } = over;
  const px = Math.max(15, Math.min(view === 'chart' ? 20 : 26, Math.round(fontOf(root) * 0.5)));
  return <Layer root={root} lyrics={lyrics} view={view} rev={rev} px={px} still={still} />;
};

/** A score that isn't laid on the song: its bars are its own, never taken for the song's when it is one day. */
const barName = (cell: string, measure: number, follows: boolean) => {
  const own = cell.split(' ')[0];
  const [s, b, n] = own.split(':');
  if (b === undefined) return `900:${measure}`;
  return follows ? own : `${900 + Number(s)}:${b}${n ? `:${n}` : ''}`;
};
/** On a digital score. `part` null: the whole score, where only bars are written on. `cells`: each measure's bar; `follows`: they are the song's own. */
export const ScoreMarks: React.FC<{ host: HTMLElement; boxes: unknown; notes: NoteBox[]; cells: string[]; follows: boolean; part: string | null; parts: string[] }> = ({ host, boxes, notes, cells, follows, part, parts }) => {
  const root = host.parentElement;
  // What stands over the bars finds its place a moment after them.
  const [later, setLater] = React.useState(0);
  React.useEffect(() => {
    const id = requestAnimationFrame(() => setLater((n) => n + 1));
    return () => cancelAnimationFrame(id);
  }, [boxes, notes]);
  const rev = React.useMemo(() => ({ boxes, notes, later }), [boxes, notes, later]);
  const spots = React.useMemo((): NoteSpot[] => {
    if (part === null) return [];
    const keys = numbered(notes.map((n) => `n|${part}|${barName(cells[n.measure] ?? '', n.measure, follows)}|${n.t}${n.staff ? `s${n.staff}` : ''}`));
    return notes.map((n, i) => {
      const top = Math.min(n.lines[0], n.ink[0]);
      return { a: keys[i], r: new DOMRect(n.x, top, n.w, Math.max(n.lines[1], n.ink[1]) - top), x: n.x, w: n.w, y: n.y, h: n.h, lines: n.lines, ink: n.ink };
    });
  }, [notes, cells, part, follows]);
  return root ? <Layer root={root} lyrics="" view="score" rev={rev} px={15} notes={spots} part={part} parts={parts} /> : null;
};

const NO_NOTES: NoteSpot[] = [];
const NO_PARTS: string[] = [];
interface LayerProps {
  root: HTMLElement;
  lyrics: string;
  view: PencilPage['view'];
  rev: unknown;
  px: number;
  notes?: NoteSpot[];
  part?: string | null;
  parts?: string[];
  still?: boolean;
}

/** My marks over the page as it is drawn now; with the pencil in hand, what the finger writes. */
const Layer: React.FC<LayerProps> = ({ root, lyrics, view, rev, px, notes = NO_NOTES, part = null, parts = NO_PARTS, still = false }) => {
  const tr = useT();
  const nameOf = useToolName();
  const scope = usePersonalScope();
  const pencil = React.useContext(PencilContext);
  const saved = useStill(useMyMarks(scope?.song?.id), scope?.song?.id, still);
  const on = !!pencil?.on;
  // In hand they are all there, whatever the switch says.
  const marks = scope?.show || on ? saved : NONE;
  const [page, setPage] = React.useState<PencilPage | null>(null);
  const [shift, setShift] = React.useState<PencilMark | null>(null);
  const [aim, setAim] = React.useState<[number, number] | null>(null);
  const [line, setLine] = React.useState<[number, number][] | null>(null);
  const [off, setOff] = React.useState<ReadonlySet<PencilMark> | null>(null);

  // Words being typed, or moved, are already in their place.
  const ask = pencil?.ask;
  const typed = pencil?.typed ?? '';
  const live = React.useMemo(() => {
    if (shift) return marks.map((m) => (m.id === shift.id ? shift : m));
    if (!ask) return marks;
    const now = { ...ask.m, t: `${typed}|` };
    return ask.was ? marks.map((m) => (m.id === ask.was!.id ? { ...m, t: now.t } : m)) : [...marks, now];
  }, [marks, shift, ask, typed]);

  // The lines with words or a hairpin written under theirs: they get the room for them, nothing else moves.
  const written = React.useMemo(() => {
    if (view !== 'words' || !page) return '';
    const low = live.filter((m) => (m.k === 'text' && !m.d) || m.k === 'louder' || m.k === 'softer');
    return [...new Set(putOn(low, page, lyrics).drawn.flatMap((d) => (d.k === 'text' ? [d.from] : [d.from, d.to]).map((i) => page.places[i].a)))].join('\n');
  }, [live, page, lyrics, view]);
  const back = React.useRef<(() => void) | null>(null);
  React.useLayoutEffect(() => {
    const held = back.current;
    back.current = null;
    if (!written) return held?.();
    const touched: HTMLElement[] = [];
    const under = written.split('\n').map((a) => ({ line: a.slice(0, a.lastIndexOf('|')), word: Number(a.slice(a.lastIndexOf('|') + 1)) }));
    for (const l of songLineRefs(lyrics)) {
      const mine = under.filter((u) => u.line === `${l.key}|${l.occ}`);
      const e = mine.length ? root.querySelector<HTMLElement>(`[data-line="${l.section}:${l.index}"]`) : null;
      if (!e) continue;
      const at = wordsOf(e);
      // Measured before any of them moves: two marks can stand under the same row.
      const chords = [...e.querySelectorAll<HTMLElement>('[data-chord]')].map((c) => ({ c, bottom: c.getBoundingClientRect().bottom }));
      for (const { word } of mine) {
        if (!at[word]) continue;
        const next = Math.min(...at.filter((r) => r.bottom > at[word].bottom + 6).map((r) => r.bottom));
        // Its row is the last one: the line under it steps down.
        if (next === Infinity) {
          e.style.marginBottom = `${Math.round(px * 0.9)}px`;
          touched.push(e);
          continue;
        }
        // The next row has chords: they step down with their words. With none, the rows part.
        const chord = chords.find((x) => Math.abs(x.bottom - next) < 10)?.c;
        if (chord) {
          chord.style.marginTop = `${Math.round(px * 0.9)}px`;
          touched.push(chord);
        } else {
          e.style.setProperty('--marks-line', `${Math.round((parseFloat(getComputedStyle(e).lineHeight) || fontOf(e) * 1.45) + px * 0.9)}px`);
          e.dataset.marksRoom = '';
          touched.push(e);
        }
      }
    }
    held?.();
    return () => {
      back.current = keepScroll(root);
      touched.forEach((e) => {
        e.style.marginBottom = '';
        e.style.marginTop = '';
        e.style.removeProperty('--marks-line');
        delete e.dataset.marksRoom;
      });
    };
  }, [written, root, lyrics, px, rev]);

  const needs = on || live.length > 0;
  // What is highlighted lies between the page and its ink.
  React.useLayoutEffect(() => {
    if (!needs) return;
    root.dataset.marked = '';
    return () => void delete root.dataset.marked;
  }, [root, needs]);
  React.useLayoutEffect(() => {
    if (!needs) return setPage(null);
    const o = root.getBoundingClientRect();
    const z = o.width && root.offsetWidth ? o.width / root.offsetWidth : 1;
    const local = (r: DOMRect) => ({ left: (r.left - o.left) / z, top: (r.top - o.top) / z, width: r.width / z, height: r.height / z });
    const printed: Rect[] =
      view === 'score'
        ? [...root.querySelectorAll('svg text, [data-bar-mark]')]
            .filter((e) => getComputedStyle(e).visibility !== 'hidden')
            .map((e) => local(e.getBoundingClientRect()))
            .map((r) => ({ left: r.left, top: r.top, right: r.left + r.width, bottom: r.top + r.height }))
        : [];
    // On the chart a closing sign has its own room at the end of its bar.
    const ends = view === 'chart' ? [...root.querySelectorAll('[data-cell]')].map((c) => { const row = c.querySelector(':scope > .flex-1'); const pad = row ? parseFloat(getComputedStyle(row).paddingRight) || 0 : 0; return row && pad > fontOf(row) * 0.4 ? Math.round(pad) : 0; }) : [];
    // And under the bar, in the same cell, the strip with "2×" or "D.S. al Coda".
    const feet = view === 'chart' ? [...root.querySelectorAll('[data-cell]')].map((c) => (c.querySelector(':scope > .flex-1') ? parseFloat(getComputedStyle(c).paddingBottom) || 0 : 0)) : [];
    const next: PencilPage = { view, places: spotsOf(root, lyrics).map(({ a, r }, i) => ({ a, r: local(r), ...(ends[i] ? { end: ends[i] } : {}), ...(feet[i] ? { foot: feet[i] } : {}) })), notes, printed, width: root.clientWidth || o.width, part, parts, px, wide: widthOf(px) };
    setPage((was) => (was && JSON.stringify(was) === JSON.stringify(next) ? was : next));
  }, [root, lyrics, view, rev, px, notes, part, parts, needs, written]);

  const shown = React.useMemo(() => (page ? putOn(live, page, lyrics) : null), [live, page, lyrics]);
  // Today's notes, under their lines, can be rubbed out too.
  const cards = scope?.show && view === 'words' ? scope.placed.byLine.size : 0;
  const setUnder = pencil?.setUnder;
  const places = !!page?.places.length;
  const onNotes = view === 'score' && notes.length > 0;
  const said = shown && [shown.drawn.length, shown.once, shown.moved, cards, places, onNotes, ...shown.lost.map((m) => m.id)].join('|');
  React.useEffect(() => {
    if (!on || !setUnder || !shown) return;
    setUnder({ drawn: shown.drawn.length + cards, lost: shown.lost, once: shown.once, moved: shown.moved, on: view === 'words' ? 'words' : view === 'score' ? 'score' : 'bars', places, notes: onNotes });
  }, [on, said, view, setUnder]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => (on && setUnder ? () => setUnder(null) : undefined), [on, setUnder]);

  const marking = pencil?.tool === 'marker';
  // What is on a marker is read in black, on the dark page too. (A score turns its own ink over, in song-reading.css.)
  const [letters, setLetters] = React.useState<Letter[]>([]);
  const onMarker = React.useMemo(() => {
    if (!page || !shown) return '';
    const all = shown.drawn.filter((d) => d.k === 'marker' && d.on === 'place' && !off?.has(d.src)).map((d): [number, number] => [d.from, d.to]);
    if (aim && marking && view !== 'score') all.push(aim);
    return [...new Set(all.flatMap(([from, to]) => page.places.slice(from, to + 1).map((p) => p.a)))].join('\n');
  }, [page, shown, view, off, aim, marking]);
  React.useLayoutEffect(() => {
    if (!onMarker) return setLetters((was) => (was.length ? [] : was));
    const places = new Set(onMarker.split('\n'));
    if (view === 'words') return setLetters(lettersOf(root, lyrics, places).map((r) => letterOf(r, root)));
    const cells = spotsOf(root, lyrics).flatMap(({ a }, i) => (places.has(a) ? [i] : []));
    const bars = [...root.querySelectorAll<HTMLElement>('[data-cell]')].filter((_, i) => cells.includes(i));
    bars.forEach((e) => (e.dataset.onMarker = ''));
    return () => bars.forEach((e) => delete e.dataset.onMarker);
  }, [onMarker, root, lyrics, view, rev]);

  if (!page || !shown) return null;
  const drawn = off ? shown.drawn.filter((d) => !off.has(d.src)) : shown.drawn;
  const highlights = drawn.filter((d) => d.k === 'marker');
  const inks = drawn.filter((d) => d.k !== 'marker');
  /** The finger is on notes, not on whole bars. */
  const aimNotes = onNotes && !(pencil?.whole && places);
  const aimed = ([from, to]: [number, number]): Shape[] => {
    if (!aimNotes) return rowsBetween(page.places, from, to).map((s) => ({ x: s.x - 5, y: s.y - 2, w: s.w + 10, h: s.h + 4 }));
    if (!page.notes[from] || !page.notes[to]) return [];
    return rowsOf(page.notes, from, to).map((row) => {
      const z = row[row.length - 1];
      const top = Math.min(row[0].lines[0], ...row.map((n) => n.y)) - 6;
      return { x: row[0].x - 7, y: top, w: z.x + z.w - row[0].x + 14, h: Math.max(row[0].lines[1], ...row.map((n) => n.y + n.h)) + 6 - top };
    });
  };
  /** What a place is called, for who hears the page: its words, its bar, its note. */
  const called = (d: { from: number; to: number; on: 'place' | 'note' }) => {
    if (d.on === 'note') return tr('Note {n}', { context: 'music', n: d.from + 1 });
    if (view !== 'words') return tr('Bar {n}', { n: d.from + 1 });
    const [, , word] = page.places[d.from].a.match(/^(.*)\|\d+\|(\d+)$/) ?? [];
    const words = page.places[d.from].a.replace(/\|\d+\|\d+$/, '').split(' ');
    return words.slice(Number(word), Number(word) + 1 + d.to - d.from).join(' ');
  };
  const overWords = view === 'words' ? '' : undefined;
  const overInk = view === 'score' ? '' : undefined;
  return (
    // Live is black in light mode too.
    <div data-my-marks="" className={cn('absolute inset-0 pointer-events-none', scope?.stage && 'dark')}>
      {highlights.length > 0 && (
        <div aria-hidden data-over-words={overWords} data-over-ink={overInk} className="absolute inset-0 bw-marker">
          {highlights.map((d, i) => <Highlight key={`${d.src.id ?? ''} ${i}`} d={d} turn={view === 'score'} />)}
        </div>
      )}
      <div aria-hidden data-over-words={marking ? overWords : undefined} data-over-ink={marking ? overInk : undefined} className={cn('absolute inset-0', marking && 'bw-marker')}>
        {aim && marking && overInk === '' && aimed(aim).map((s, i) => <span key={`turn ${i}`} data-turn className="absolute block rounded-[8px]" style={{ left: s.x, top: s.y, width: s.w, height: s.h }} />)}
        {aim && aimed(aim).map((s, i) => <span key={i} data-aim className="absolute block rounded-[8px]" style={{ left: s.x, top: s.y, width: s.w, height: s.h, background: marking ? colorOf(pencil?.color) : PINK }} />)}
      </div>
      {letters.length > 0 && (
        <div aria-hidden data-over-words="" className="absolute inset-0 bw-marker">
          <Again letters={letters} />
        </div>
      )}
      <div aria-hidden className="absolute inset-0" style={{ color: 'var(--accent-personal-ink)' }}>
        {inks.map((d, i) => <Ink key={`${d.src.id ?? ''} ${i}`} d={d} px={px} />)}
        {line && <FreeLine pts={line} />}
      </div>
      {shown.drawn.length > 0 && (
        <ul className="sr-only" aria-label={tr('My pencil')}>
          {shown.drawn.map((d, i) => <li key={i}>{`${d.k === 'text' ? d.t : nameOf(d.k)}: ${called(d)}`}</li>)}
        </ul>
      )}
      {on && pencil && <Hand key={`${pencil.tool} ${pencil.rub}`} {...{ root, page, shown, lyrics, pencil, aimNotes, called, setAim, setLine, setOff, setShift }} />}
    </div>
  );
};

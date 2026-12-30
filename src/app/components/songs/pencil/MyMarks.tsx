import React from 'react';
import { useT } from '@/lib/i18n';
import { numbered, staffName } from '@/lib/songPage/anchors';
import { keepScroll, lettersOf, spotsOf, wordsOf } from '@/lib/songPage/drawnWords';
import type { Added } from '@/lib/songPage/freehand';
import { widthOf } from '@/lib/songPage/inkWidth';
import { useBandPencil, useMyMarks } from '@/lib/songPage/myMarks';
import { useBandMarks } from '@/lib/songPage/prefs';
import { onStageNow } from '@/lib/onStage';
import { rowsOf, type NoteSpot, type Rect, type Shape } from '@/lib/songPage/noteShapes';
import { putOn, rowsBetween, type PencilMark, type PencilPage } from '@/lib/songPage/pencil';
import { songLineRefs } from '@/lib/personalNotes';
import { SongOverScope, useOuterOver, useSongOver } from '@/app/components/ui/SongOver';
import type { NoteBox } from '@/app/components/score/ScoreSheet';
import { usePersonalScope } from '@/app/components/songs/PersonalLayer';
import { cn } from '@/app/components/ui/utils';
import { Hand } from './Hand';
import { Again, colorOf, FreeLine, Highlight, Ink, letterOf, type Letter } from './ink';
import { useToolName } from './toolName';
import { PencilContext, withTyped } from './usePencil';
import '@/styles/song-reading.css';

const NONE: PencilMark[] = [];
const PINK = 'color-mix(in srgb, var(--accent-personal-ink) 22%, transparent)';
const BLUE = 'color-mix(in srgb, var(--accent-rehearsal-ink) 22%, transparent)';

const fontOf = (el: Element) => parseFloat(getComputedStyle(el).fontSize) || 16;

/** The marks as they were while `still`: what comes in from my other device meanwhile waits. Another song shows its own. */
function useStill(marks: PencilMark[], song: string | undefined, still: boolean): PencilMark[] {
  const kept = React.useRef({ song, marks });
  if (!still || kept.current.song !== song) kept.current = { song, marks };
  return kept.current.marks;
}

/** The band plays (Live): what comes in meanwhile waits, on every view inside. */
export const BandPlays = React.createContext(false);
/** Which song is drawn here, where there is no personal layer around it to say. */
const MarksSong = React.createContext<string | null>(null);
export const useMarksSong = () => React.useContext(MarksSong);

/**
 * On the words or the chart: rendered as what SongOver lays over them.
 * `still`: the band plays (Live). A mark that takes room under a line would move the words being read.
 * `bandOnly`: a view where my own pencil isn't drawn; the band's is, as its signs are.
 */
export const MyMarks: React.FC<{ still?: boolean; bandOnly?: boolean }> = ({ still, bandOnly }) => {
  const over = useSongOver();
  if (!over) return null;
  const { root, lyrics, view, rev } = over;
  const px = Math.max(15, Math.min(view === 'chart' ? 20 : 26, Math.round(fontOf(root) * 0.5)));
  return <Layer root={root} lyrics={lyrics} view={view} rev={rev} px={px} still={still} bandOnly={bandOnly} />;
};

const THEIRS = <MyMarks bandOnly />;
/**
 * Around a song wherever its words, chart, score or pages are drawn: what the band wrote with the pencil goes with it,
 * also where nothing else lays marks over it (the floor display, Song only, the words in a window).
 */
export const BandPencil: React.FC<{ songId: string | null | undefined; children: React.ReactNode }> = ({ songId, children }) => {
  const outer = useOuterOver();
  const any = useBandPencil(songId).length > 0;
  // While the band plays, a first mark doesn't come in: the lines under it would move.
  const playing = React.useContext(BandPlays);
  const kept = React.useRef({ songId, any });
  if (!playing || kept.current.songId !== songId) kept.current = { songId, any };
  return (
    <MarksSong.Provider value={songId ?? null}>
      <SongOverScope over={outer === undefined && kept.current.any ? THEIRS : undefined}>{children}</SongOverScope>
    </MarksSong.Provider>
  );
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
    const keys = numbered(notes.map((n) => `n|${part}|${barName(cells[n.measure] ?? '', n.measure, follows)}|${n.t}${staffName(n.staff, n.added)}`));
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
  bandOnly?: boolean;
}

/** The pencil's marks over the page as it is drawn now; with the pencil in hand, what the finger writes. */
const Layer: React.FC<LayerProps> = ({ root, lyrics, view, rev, px, notes = NO_NOTES, part = null, parts = NO_PARTS, still: held = false, bandOnly = false }) => {
  const tr = useT();
  const nameOf = useToolName();
  const scope = usePersonalScope();
  const pencil = React.useContext(PencilContext);
  const song = React.useContext(MarksSong);
  const songId = scope?.song?.id ?? song;
  const playing = React.useContext(BandPlays);
  const still = held || playing;
  const mineSaved = useStill(useMyMarks(bandOnly ? undefined : scope?.song?.id), songId ?? undefined, still);
  const bandSaved = useStill(useBandPencil(songId), songId ?? undefined, still);
  const bandOn = useBandMarks();
  const on = !bandOnly && !!pencil?.on;
  const forBand = on && !!pencil?.forBand;
  // In hand they are all there, whatever the switches say. Mine are written over the band's.
  const mineShown = scope?.show || on ? mineSaved : NONE;
  const bandShown = bandOn || on ? bandSaved : NONE;
  const marks = React.useMemo(() => (bandShown.length ? [...bandShown, ...mineShown] : mineShown), [bandShown, mineShown]);
  const [page, setPage] = React.useState<PencilPage | null>(null);
  const [shift, setShift] = React.useState<PencilMark | null>(null);
  const [aim, setAim] = React.useState<[number, number] | null>(null);
  const [line, setLine] = React.useState<[number, number][] | null>(null);
  const [off, setOff] = React.useState<ReadonlySet<PencilMark> | null>(null);

  // Words being typed, or moved, are already in their place.
  const ask = pencil?.ask;
  const typed = pencil?.typed;
  const live = React.useMemo(() => withTyped(marks, ask, typed, shift), [marks, shift, ask, typed]);

  // The lines with words or a hairpin written under theirs: they get the room for them, nothing else moves.
  const written = React.useMemo(() => {
    if (view !== 'words' || !page) return '';
    const low = live.filter((m) => (m.k === 'text' && !m.d) || m.k === 'louder' || m.k === 'softer');
    const all = putOn(low, page, lyrics).drawn;
    const places = [...new Set(all.flatMap((d) => (d.k === 'text' ? [d.from] : [d.from, d.to]).map((i) => page.places[i].a)))];
    // The band's words and mine under one word stand one under the other.
    const twice = (a: string) => [true, false].every((band) => all.some((d) => d.k === 'text' && !!d.src.band === band && page.places[d.from].a === a));
    return places.map((a) => (twice(a) ? `${a}\t2` : a)).join('\n');
  }, [live, page, lyrics, view]);
  const back = React.useRef<(() => void) | null>(null);
  React.useLayoutEffect(() => {
    const held = back.current;
    back.current = null;
    if (!written) return held?.();
    const touched: HTMLElement[] = [];
    const under = written.split('\n').map((x) => {
      const [a, rows] = x.split('\t');
      return { line: a.slice(0, a.lastIndexOf('|')), word: Number(a.slice(a.lastIndexOf('|') + 1)), tall: rows ? 2 : 1 };
    });
    for (const l of songLineRefs(lyrics)) {
      const mine = under.filter((u) => u.line === `${l.key}|${l.occ}`);
      const e = mine.length ? root.querySelector<HTMLElement>(`[data-line="${l.section}:${l.index}"]`) : null;
      if (!e) continue;
      const at = wordsOf(e);
      // Measured before any of them moves: two marks can stand under the same row.
      const chords = [...e.querySelectorAll<HTMLElement>('[data-chord]')].map((c) => ({ c, bottom: c.getBoundingClientRect().bottom }));
      for (const { word, tall } of mine) {
        if (!at[word]) continue;
        const next = Math.min(...at.filter((r) => r.bottom > at[word].bottom + 6).map((r) => r.bottom));
        // Its row is the last one: the line under it steps down.
        if (next === Infinity) {
          e.style.marginBottom = `${Math.round(px * 0.9 * tall)}px`;
          touched.push(e);
          continue;
        }
        // The next row has chords: they step down with their words. With none, the rows part.
        const chord = chords.find((x) => Math.abs(x.bottom - next) < 10)?.c;
        if (chord) {
          chord.style.marginTop = `${Math.round(px * 0.9 * tall)}px`;
          touched.push(chord);
        } else {
          e.style.setProperty('--marks-line', `${Math.round((parseFloat(getComputedStyle(e).lineHeight) || fontOf(e) * 1.45) + px * 0.9 * tall)}px`);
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
    // Bars with a staff put over a tab, in this key only.
    const added = view === 'score' ? [...root.querySelectorAll<HTMLElement>('[data-cell]')].map((c) => (c.dataset.added ? (JSON.parse(c.dataset.added) as Added[]) : undefined)) : [];
    const next: PencilPage = { view, places: spotsOf(root, lyrics).map(({ a, r }, i) => ({ a, r: { ...local(r), ...(added[i] ? { added: added[i] } : {}) }, ...(ends[i] ? { end: ends[i] } : {}), ...(feet[i] ? { foot: feet[i] } : {}) })), notes, printed, width: root.clientWidth || o.width, part, parts, px, wide: widthOf(px) };
    setPage((was) => (was && JSON.stringify(was) === JSON.stringify(next) ? was : next));
  }, [root, lyrics, view, rev, px, notes, part, parts, needs, written]);

    const shown = React.useMemo(() => {
    if (!page) return null;
    const all = putOn(live, page, lyrics);
    const theirs = all.drawn.filter((d) => d.k === 'text' && d.src.band && !d.src.d);
    if (!theirs.length) return all;
    return { ...all, drawn: all.drawn.map((d) => (d.k === 'text' && !d.src.band && !d.src.d && theirs.some((o) => o.on === d.on && o.from === d.from) ? { ...d, shapes: d.shapes.map((s) => ({ ...s, y: s.y + s.h })) } : d)) };
  }, [live, page, lyrics]);
  // The finger reaches the chosen list alone: the other is there to be read.
  const reach = React.useMemo(() => {
    if (!shown || !on) return shown;
    const chosen = (m: PencilMark) => !!m.band === forBand;
    return { ...shown, drawn: shown.drawn.filter((d) => chosen(d.src)), lost: shown.lost.filter(chosen) };
  }, [shown, on, forBand]);
  // Today's notes, under their lines, can be rubbed out too.
  const cards = !forBand && scope?.show && view === 'words' ? scope.placed.byLine.size : 0;
  const setUnder = pencil?.setUnder;
  const places = !!page?.places.length;
  const onNotes = view === 'score' && notes.length > 0;
  const said = reach && [reach.drawn.length, reach.once, reach.moved, cards, places, onNotes, forBand, ...reach.lost.map((m) => m.id)].join('|');
  React.useEffect(() => {
    if (!on || !setUnder || !reach) return;
    setUnder({ drawn: reach.drawn.length + cards, lost: reach.lost, once: reach.once, moved: reach.moved, on: view === 'words' ? 'words' : view === 'score' ? 'score' : 'bars', places, notes: onNotes });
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

  if (!page || !shown || !reach) return null;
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
  const aimColor = forBand ? BLUE : PINK;
  /** The band's highlights keep their color, with a blue line under them: told apart without the color alone. */
  const lines = highlights.filter((d) => d.src.band && !d.src.unsent).flatMap((d) => d.shapes);
  /** Whose ink: what the band didn't take is in neither color. */
  const inkOf = (m: PencilMark) => (m.unsent ? 'unsent' : m.band ? 'band' : 'mine');
  const heard = (whose: 'band' | 'unsent' | 'mine') => shown.drawn.filter((d) => inkOf(d.src) === whose);
  const dashed = highlights.filter((d) => d.src.unsent).flatMap((d) => d.shapes);
  return (
    // Live is black in light mode too.
    <div data-my-marks="" className={cn('absolute inset-0 pointer-events-none', (scope?.stage || (bandOnly && onStageNow())) && 'dark')}>
      {highlights.length > 0 && (
        <div aria-hidden data-over-words={overWords} data-over-ink={overInk} className="absolute inset-0 bw-marker">
          {highlights.map((d, i) => <Highlight key={`${d.src.id ?? ''} ${i}`} d={d} turn={view === 'score'} />)}
        </div>
      )}
      <div aria-hidden data-over-words={marking ? overWords : undefined} data-over-ink={marking ? overInk : undefined} className={cn('absolute inset-0', marking && 'bw-marker')}>
        {aim && marking && overInk === '' && aimed(aim).map((s, i) => <span key={`turn ${i}`} data-turn className="absolute block rounded-[8px]" style={{ left: s.x, top: s.y, width: s.w, height: s.h }} />)}
        {aim && aimed(aim).map((s, i) => <span key={i} data-aim className="absolute block rounded-[8px]" style={{ left: s.x, top: s.y, width: s.w, height: s.h, background: marking ? colorOf(pencil?.color) : aimColor }} />)}
      </div>
      {letters.length > 0 && (
        <div aria-hidden data-over-words="" className="absolute inset-0 bw-marker">
          <Again letters={letters} />
        </div>
      )}
      {(['band', 'unsent', 'mine'] as const).map((whose) => (
        <div key={whose} aria-hidden data-band-ink={whose === 'band' ? '' : undefined} data-unsent-ink={whose === 'unsent' ? '' : undefined} className={cn('absolute inset-0', whose === 'unsent' && 'text-muted-foreground')} style={whose === 'unsent' ? undefined : { color: `var(--accent-${whose === 'band' ? 'rehearsal' : 'personal'}-ink)` }}>
          {inks.filter((d) => inkOf(d.src) === whose).map((d, i) => <Ink key={`${d.src.id ?? ''} ${i}`} d={d} px={px} />)}
          {whose === 'band' && lines.map((s, i) => <span key={`line ${i}`} data-band-line className="absolute block h-[3px] rounded-full bg-current" style={{ left: s.x, top: s.y + s.h, width: s.w }} />)}
          {whose === 'unsent' && dashed.map((s, i) => <span key={`line ${i}`} data-unsent-line className="absolute block border-t-[3px] border-dashed border-current" style={{ left: s.x, top: s.y + s.h, width: s.w }} />)}
          {line && whose === (forBand ? 'band' : 'mine') && <FreeLine pts={line} />}
        </div>
      ))}
      {(['band', 'unsent', 'mine'] as const).map((whose) => heard(whose).length > 0 && (
        <ul key={whose} className="sr-only" aria-label={whose === 'band' ? tr('The band’s marks') : whose === 'unsent' ? tr('Not sent to the band') : tr('My pencil')}>
          {heard(whose).map((d, i) => <li key={i}>{`${d.k === 'text' ? d.t : nameOf(d.k)}: ${called(d)}`}</li>)}
        </ul>
      ))}
      {on && pencil && <Hand key={`${pencil.tool} ${pencil.rub} ${pencil.who}`} {...{ root, page, shown: reach, lyrics, pencil, aimNotes, called, setAim, setLine, setOff, setShift }} />}
    </div>
  );
};

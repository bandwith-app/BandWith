import React from 'react';
import type { SongChart } from '@/lib/ireal';
import { sectionLabel } from '@/lib/songFormat';
import { useT } from '@/lib/i18n';
import { watchSize } from '@/lib/watchSize';
import { useTextScale } from '@/lib/textScale';
import { ownOnWords, signsOnWords, type Sign, type SignsOnWords } from '@/lib/songPage/bandSigns';
import { signText, waitText } from '@/lib/songPage/signWords';
import { keepScroll, wordsOf } from '@/lib/songPage/drawnWords';
import { inksOnLines, inkVar, type Ink, type Inks, type LineInks, type Tint } from '@/lib/songPage/inks';
import { cn } from './utils';
import { NoteText } from '@/app/components/ui/Accidentals';

/**
 * One layer over a song, whatever is written on it: the band's signs first,
 * with the room they need, then a musician's own pencil (`over`). The words and
 * the chart are never changed: a line only gets taller over a sign. It is the
 * last thing inside the drawn words (LyricsText) or the chart (ChordChartPage),
 * which draws its own signs on its bars.
 */
export interface BandOver {
  /** The song's chart: its signs shown on the words, and the parts nobody sings ("Intro · 4 bars"). */
  chart?: SongChart | null;
  /** The signs on the words: a song with no chart, or the ones with no bar in it. */
  signs?: Sign[];
  /** The colors of single words and of their chords. */
  tints?: Tint[];
  /** The colors of the whole song: its chords, and the line under each style. */
  inks?: Inks;
}
interface Scope {
  band?: BandOver | null;
  over?: React.ReactNode;
}
const ScopeContext = React.createContext<Scope>({});

/** Around a song: what is laid over it. One inside another adds its own. */
export const SongOverScope: React.FC<Scope & { children: React.ReactNode }> = ({ band, over, children }) => {
  const outer = React.useContext(ScopeContext);
  const value = React.useMemo(() => ({ band: band === undefined ? outer.band : band, over: over === undefined ? outer.over : over }), [band, over, outer]);
  return <ScopeContext.Provider value={value}>{children}</ScopeContext.Provider>;
};

/** What an outer scope already lays over the song: undefined, nothing (null: nothing, on purpose). */
export const useOuterOver = () => React.useContext(ScopeContext).over;

/** The song's own colors, for everything drawn inside. */
export const inkStyle = (inks?: Inks) =>
  Object.fromEntries(Object.entries(inks ?? {}).flatMap(([k, v]) => (v ? [[k === 'chords' ? '--chord-ink' : `--voice-${k}`, inkVar(v as Ink)]] : []))) as React.CSSProperties;
/** The band's colors on the words being drawn, line by line. */
export function useBandInks(lyrics: string): { any: boolean; inks?: Inks; lines?: Map<string, LineInks> } {
  const { band } = React.useContext(ScopeContext);
  const tints = band?.tints;
  const inks = band?.inks;
  return React.useMemo(() => ({ any: !!tints?.length || !!inks?.chords, inks, lines: tints?.length ? inksOnLines(tints, lyrics) : undefined }), [tints, inks, lyrics]);
}

/** The band's signs on a song with no chart, for what draws them itself. */
export const useBandSigns = (): Sign[] => React.useContext(ScopeContext).band?.signs ?? NO_SIGNS;
const NO_SIGNS: Sign[] = [];

export interface SongOverPlace {
  /** What the layer covers, exactly: a place on screen less this one's corner is a place in the layer. */
  root: HTMLElement;
  lyrics: string;
  view: 'words' | 'chart';
  /** Goes up when something under the layer moved: measure again. */
  rev: number;
}
const PlaceContext = React.createContext<SongOverPlace | null>(null);
/** For what is drawn as `over`: where the song is. Null outside the layer. */
export const useSongOver = () => React.useContext(PlaceContext);

/** The box of a sign, the same on the words, on the chart and in the editor. */
export const SIGN = 'rounded-[4px] border-[1.5px] border-current px-1 font-sans font-bold normal-case not-italic tracking-normal no-underline';

interface Put {
  t: string;
  x: number;
  y: number;
  /** How far it may go: the next one, or the edge. */
  max: number;
  /** A part with no words, to wait through. */
  wait?: { from: number; bars: number; name: string };
}
const NOTHING: SignsOnWords = { bars: [], sections: {}, before: {} };
const both = (a: SignsOnWords, b: SignsOnWords): SignsOnWords => ({ bars: [...a.bars, ...b.bars.filter((x) => !a.bars.some((y) => y.line === x.line && y.word === x.word))], sections: { ...b.sections, ...a.sections }, before: a.before });

/** Rendered by the words and by the chart themselves, as their last child; the parent must be `relative`. */
export const SongOverLayer: React.FC<{ lyrics: string; view: 'words' | 'chart'; size: number; muted?: string }> = ({ lyrics, view, size, muted = 'text-muted-foreground' }) => {
  const { band, over } = React.useContext(ScopeContext);
  const t = useT();
  const self = React.useRef<HTMLDivElement>(null);
  const [puts, setPuts] = React.useState<Put[]>([]);
  const [place, setPlace] = React.useState<SongOverPlace | null>(null);
  const signs = React.useMemo(() => (view === 'words' && band ? both(signsOnWords(band.chart, lyrics), ownOnWords(band.signs ?? [], lyrics)) : NOTHING), [band, lyrics, view]);
  const any = signs.bars.length > 0 || Object.keys(signs.sections).length > 0 || Object.keys(signs.before).length > 0;
  // As big as the words let it be: read from a stand, a small sign says nothing.
  const px = Math.max(12, Math.round(size * 0.44));
  // The phone's text size draws the sign's words larger than `px`: the room it is given grows with them.
  const scale = useTextScale();
  const tall = Math.round(px * scale * 1.25) + 3;
  React.useLayoutEffect(() => {
    const root = self.current?.parentElement;
    if (!root) return;
    // Room made here is measured at once: also with Reduce Motion (index.css).
    root.dataset.measured = '';
    const touched: HTMLElement[] = [];
    const room = (e: HTMLElement | null | undefined, k: 'paddingTop' | 'paddingBottom' | 'lineHeight', v: string) => {
      if (!e) return;
      e.style[k] = v;
      touched.push(e);
    };
    const clear = () => touched.splice(0).forEach((e) => (e.style.paddingTop = e.style.paddingBottom = e.style.lineHeight = ''));
    const measure = () => {
      const back = keepScroll(root);
      clear();
      let o = root.getBoundingClientRect();
      // Seen through a zoom (a preview, a page being pulled): measured in its own pixels.
      const z = o.width && root.offsetWidth ? o.width / root.offsetWidth : 1;
      const out: Put[] = [];
      const add = (text: string, x: number, y: number, wait?: Put['wait']) => out.push({ t: text, x: Math.round((x - o.left) / z), y: Math.round((y - o.top) / z), max: 0, ...(wait ? { wait } : {}) });
      const sections = root.querySelectorAll<HTMLElement>('[data-lyric-section]');
      const say = (text: string) => signText(text, t);
      // First every room, then every place: one line that grows moves the ones under it.
      const later: (() => void)[] = [];
      for (const b of signs.bars) {
        const line = root.querySelector<HTMLElement>(`[data-line="${b.line}"]`);
        if (!line) continue;
        const box = b.chord >= 0 ? line.querySelector<HTMLElement>(`[data-chord="${b.chord}"]`) : null;
        if (box) {
          room(box, 'paddingTop', `${tall + 2}px`);
          later.push(() => { const r = box.getBoundingClientRect(); add(say(b.t), r.left, r.top); });
          continue;
        }
        const w = wordsOf(line)[b.word];
        if (!w) continue;
        // Between chords: their row makes room, and the sign stands level with them.
        const row = [...line.querySelectorAll<HTMLElement>('[data-chord]')].filter((x) => Math.abs(x.getBoundingClientRect().bottom - w.bottom) < 10);
        if (row.length) {
          row.forEach((x) => room(x, 'paddingTop', `${tall + 2}px`));
          later.push(() => add(say(b.t), wordsOf(line)[b.word].left, row[0].getBoundingClientRect().top));
          continue;
        }
        // On the first row of the line the whole line steps down; on a later one its rows part.
        if (w.top - line.getBoundingClientRect().top - (parseFloat(line.style.paddingTop) || 0) * z < w.height * 0.8) room(line, 'paddingTop', `${tall}px`);
        else room(line, 'lineHeight', '2.1');
        later.push(() => { const r = wordsOf(line)[b.word]; add(say(b.t), r.left, r.top - (tall - 1) * z); });
      }
      for (const [i, text] of Object.entries(signs.sections)) {
        const h = sections[Number(i)]?.querySelector('h3');
        if (!h) continue;
        later.push(() => {
          const g = document.createRange();
          g.selectNodeContents(h);
          const r = g.getBoundingClientRect?.() ?? h.getBoundingClientRect();
          add(say(text), r.right + 8 * z, r.top + r.height / 2 - (tall / 2) * z);
        });
      }
      const step = tall + 6;
      for (const [i, all] of Object.entries(signs.before)) {
        const last = Number(i) >= sections.length;
        const e = sections[last ? sections.length - 1 : Number(i)];
        if (!e) continue;
        room(e, last ? 'paddingBottom' : 'paddingTop', `${all.length * step + 4}px`);
        later.push(() => {
          const r = e.getBoundingClientRect();
          all.forEach((w, j) => add(waitText(w.t, t), r.left, (last ? r.bottom - all.length * step * z : r.top) + j * step * z, { from: w.from, bars: w.bars, name: sectionLabel(w.name, t) }));
        });
      }
      // The page back where it was, and only now where the song is.
      back();
      o = root.getBoundingClientRect();
      later.forEach((f) => f());
      // Never past the edge, never over the next one.
      const wide = root.clientWidth;
      out.forEach((p) => { p.max = Math.min(...out.filter((q) => q !== p && Math.abs(q.y - p.y) < tall - 2 && q.x > p.x).map((q) => q.x - 4), wide) - p.x; });
      setPuts((was) => (JSON.stringify(was) === JSON.stringify(out) ? was : out));
      setPlace((was) => ({ root, lyrics, view, rev: (was?.rev ?? 0) + 1 }));
    };
    let seen = '';
    const unwatch = watchSize(root, () => {
      const now = `${root.clientWidth}x${root.clientHeight}`;
      if (now === seen) return;
      measure();
      seen = `${root.clientWidth}x${root.clientHeight}`;
    });
    // The words drawn again in the same room (chords shown or hidden, my part): their places are others.
    const redrawn = typeof MutationObserver === 'undefined' ? null : new MutationObserver((all) => {
      if (all.some((r) => !self.current?.contains(r.target))) measure();
    });
    redrawn?.observe(root, { childList: true, subtree: true });
    let live = true;
    void document.fonts?.ready.then(() => live && measure());
    return () => {
      live = false;
      unwatch();
      redrawn?.disconnect();
      clear();
    };
  }, [signs, lyrics, view, tall, t, any, !!over]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!any && !over) return null;
  return (
    <div ref={self} data-song-over={view} className="absolute inset-0 pointer-events-none">
      {puts.map((p, i) => {
        if (p.wait) {
          return (
            <span key={i} data-wait={`${p.wait.from}:${p.wait.bars}`} className="absolute right-0 flex items-center gap-2 rounded-[4px]" style={{ left: p.x, top: p.y, height: tall + 2 }}>
              <span className={cn('shrink-0 bw-label-md uppercase', muted)}><NoteText text={[p.wait.name, p.wait.bars === 1 ? t('1 bar') : t('{n} bars', { n: p.wait.bars })].filter(Boolean).join(' · ')} /></span>
              {p.t && <span data-cue className={cn(SIGN, 'truncate')} style={{ fontSize: px, lineHeight: 1.25 }}>{p.t}</span>}
            </span>
          );
        }
        const edge = p.x + p.max >= (place?.root.clientWidth ?? 0) - 1;
        return <BandSign key={i} text={p.t} x={p.x} y={p.y} max={edge ? null : p.max} px={px} />;
      })}
      {place && over && <PlaceContext.Provider value={place}>{over}</PlaceContext.Provider>}
    </div>
  );
};

/** One sign. The last of its row slides left until it is whole; one with another after it stops there. */
const BandSign: React.FC<{ text: string; x: number; y: number; max: number | null; px: number }> = ({ text, x, y, max, px }) => {
  const e = React.useRef<HTMLSpanElement>(null);
  const [by, setBy] = React.useState(0);
  React.useLayoutEffect(() => {
    const n = e.current;
    const wide = (n?.offsetParent as HTMLElement | null)?.clientWidth ?? 0;
    setBy(n && max === null && wide ? Math.min(x, Math.max(0, x + n.offsetWidth - wide)) : 0);
  }, [text, x, max, px]);
  return (
    <span ref={e} data-cue className={cn('absolute whitespace-nowrap max-w-full truncate', SIGN)} style={{ left: x - by, top: y, fontSize: px, lineHeight: 1.25, ...(max === null ? {} : { maxWidth: max }) }}>
      {text}
    </span>
  );
};

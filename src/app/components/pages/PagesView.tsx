import React from 'react';
import '@/styles/pages.css';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { useFlag } from '@/lib/appFlags';
import { useOptionalAuth } from '@/lib/AuthContext';
import { BarsDrawnContext } from '@/lib/songPage/drawnCell';
import { heightOf, ownPages, pointIn, runOf, startsOn, stripsOf, type Page, type Run, type Start } from '@/lib/pages/paper';
import { useSongPaper } from '@/lib/pages/store';
import { usePageTurns } from '@/lib/pages/turn';
import { sheetOf } from '@/lib/songPage/paperMarks';
import { PAGE_SIZE, pageSizeOf, setPageSize, useDarkPages, usePageSize } from '@/lib/songPage/pageLook';
import { useWritesOnPages } from '@/lib/songPage/pagesShown';
import { usePinch } from '@/lib/songPage/usePinch';
import { PageMarks, usePagesPencil } from '@/app/components/songs/pencil/PaperMarks';
import { watchSize } from '@/lib/watchSize';
import type { SongContent } from '@/lib/songFormat';
import { PageSheet, scrollerOf } from './PageSheet';
import { troubleOf, usePageFiles, type FileTrouble } from './usePageFiles';

const LINK = 'min-h-11 text-left bw-label-md normal-case text-inherit underline underline-offset-4';
/** Between two pages. */
const GAP = 8;
/** A part this tall, of what can be read, stays still while it plays: its top near the top. */
const WHOLE = 0.92;
/**
 * FollowArea brings what is played about a third of the way down (StageFollow.tsx PAGE_SHARE, followScrollTop). A part
 * that fits whole is brought up by its first line instead: its place is told this much lower.
 */
const LOWER = 0.32;

interface Laid {
  strips: { s: number; from: number; to: number }[];
  places: { s: number; name: string; y: number; lower: number }[];
  /** Words only: the part itself, for one with no line in it (a solo). */
  parts: { s: number; y: number; lower: number }[];
}

/** What is laid over each page, for the song to light and to scroll to. `width`: a page's, in pixels; `view`: how tall what can be read is. */
export function layOut(pages: readonly Page[], starts: readonly Start[], run: Run, width: number, view: number): Laid[] {
  const out: Laid[] = pages.map(() => ({ strips: [], places: [], parts: [] }));
  run.names.forEach((_, s) => {
    const strips = stripsOf(pages, starts, run, s);
    if (!strips.length) return;
    for (const x of strips) out[x.p].strips.push({ s, from: x.from, to: x.to });
    const height = heightOf(pages, strips) * width + GAP * (strips[strips.length - 1].p - strips[0].p);
    const whole = view > 0 && height <= view * WHOLE;
    const first = { p: strips[0].p, y: strips[0].from };
    const lower = whole ? Math.round(view * LOWER) : 0;
    if (run.kind === 'lines') out[first.p].parts.push({ s, y: first.y, lower });
    const cells = run.cells[s];
    cells.forEach((name, i) => {
      const at = whole ? first : (pointIn(pages, strips, i / cells.length) ?? first);
      out[at.p].places.push({ s, name, y: at.y, lower });
    });
  });
  return out;
}

const PLAYED = ['data-follow-now', 'data-count-first', 'data-practice-first'];

/** The part of the paper being played lights, on every page it runs over: Follow marks one place, the strips of its part follow. */
export function lightParts(root: HTMLElement) {
  const on = new Set([...root.querySelectorAll<HTMLElement>(PLAYED.map((a) => `[data-place][${a}]`).join())].map((e) => e.dataset.place));
  root.querySelectorAll<HTMLElement>('[data-strip]').forEach((e) => {
    if (on.has(e.dataset.strip)) e.setAttribute('data-lit', '');
    else e.removeAttribute('data-lit');
  });
}

/**
 * The pages of the song's score, one under the other: its file's, or the ones
 * the band put in order. While it plays the part being played lights and the
 * page moves to it, where the band showed once where each part starts.
 * Two fingers make them larger.
 */
export const PagesView: React.FC<{
  /** songs.chart_url, one of the app's own files. */
  score: string;
  songId?: string | null;
  title?: string;
  /** The song's chart and words: its parts. */
  song?: Pick<SongContent, 'chart' | 'lyrics'>;
  /** The first file can't be drawn here. */
  onFail: (why: FileTrouble) => void;
  /** The song's own page says when the pages don't move; an admin goes from there to show where the parts start. */
  still?: { onPlace?: () => void };
  /** A PDF: its file in the phone's own viewer, always one tap away (46, review M3). */
  outside?: { open: () => void; problem: string | null };
  className?: string;
}> = ({ score, songId, title, song, onFail, still, outside, className }) => {
  const t = useT();
  const userId = useOptionalAuth()?.user?.id ?? null;
  const canPlace = useFlag('song_pages');
  const files = usePageFiles(userId, songId, score);
  const { paper, ready } = useSongPaper(songId, score);
  const [own, setOwn] = React.useState<{ score: string; pages: Page[] } | null>(null);
  const fail = React.useRef(onFail);
  fail.current = onFail;
  const asItIs = ready && !paper?.pages;
  React.useEffect(() => {
    if (!asItIs) return;
    let live = true;
    files.open(undefined).then(
      (f) => live && setOwn({ score, pages: ownPages(f.count, f.w, f.h) }),
      (e) => live && fail.current(troubleOf(e)),
    );
    return () => {
      live = false;
    };
  }, [asItIs, files, score]);
  const pages = paper?.pages ?? (own?.score === score ? own.pages : null);

  const root = React.useRef<HTMLDivElement>(null);
  const side = React.useRef<HTMLDivElement>(null);
  const [box, setBox] = React.useState({ width: 0, view: 0 });
  const shown = !!pages;
  React.useLayoutEffect(() => {
    if (!shown) return;
    const scroller = scrollerOf(root.current);
    return watchSize([side.current, scroller], () => setBox((was) => {
      const now = { width: side.current?.clientWidth ?? 0, view: scroller?.clientHeight ?? 0 };
      return was.width === now.width && was.view === now.view ? was : now;
    }));
  }, [shown]);

  // ── Larger, with two fingers (or a trackpad's), or "Page size" ──
  const zoom = usePageSize(score);
  // As wide as the screen the next time.
  React.useEffect(() => () => setPageSize(score, 1), [score]);
  /** The point under the fingers stays there while the size changes. */
  const keep = React.useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const from = React.useRef(1);
  usePinch(() => root.current, shown, {
    start: () => {
      from.current = pageSizeOf(score);
    },
    move: ({ ratio, x, y, dx, dy }) => {
      const s = side.current;
      const scroller = scrollerOf(root.current);
      if (s) s.scrollLeft -= dx;
      if (scroller) scroller.scrollTop -= dy;
      const next = Math.max(PAGE_SIZE.min, Math.min(PAGE_SIZE.max, from.current * ratio));
      if (!s || Math.abs(next - pageSizeOf(score)) < 0.01) return;
      const r = s.getBoundingClientRect();
      keep.current = { x: (x - r.left + s.scrollLeft) / s.scrollWidth, y: (y - r.top) / r.height, cx: x, cy: y };
      setPageSize(score, next);
    },
  });
  const was = React.useRef(zoom);
  React.useLayoutEffect(() => {
    const s = side.current;
    const by = zoom / was.current;
    was.current = zoom;
    if (!s || by === 1) return;
    const scroller = scrollerOf(root.current);
    const r = s.getBoundingClientRect();
    let k = keep.current;
    keep.current = null;
    if (!k) {
      // From "Page size": what is in the middle of the screen stays there.
      const v = (scroller ?? s).getBoundingClientRect();
      const [cx, cy] = [r.left + r.width / 2, Math.max(r.top, v.top + v.height / 2)];
      k = { x: Math.min(1, ((r.width / 2 + s.scrollLeft) * by) / s.scrollWidth), y: r.height ? Math.min(1, ((cy - r.top) * by) / r.height) : 0, cx, cy };
    }
    s.scrollLeft = k.x * s.scrollWidth - (k.cx - r.left);
    if (scroller) scroller.scrollTop += r.top + k.y * r.height - k.cy;
  }, [zoom]);

  // ── With the music ──
  const run = React.useMemo(() => runOf({ chart: song?.chart, lyrics: song?.lyrics }), [song?.chart, song?.lyrics]);
  const starts = paper?.starts;
  const width = Math.floor(box.width * zoom);
  const laid = React.useMemo(() => (pages && starts?.length && width ? layOut(pages, starts, run, width, box.view) : null), [pages, starts, run, width, box.view]);
  React.useEffect(() => {
    const el = root.current;
    if (!laid || !el || typeof MutationObserver === 'undefined') return;
    lightParts(el);
    const seen = new MutationObserver(() => lightParts(el));
    seen.observe(el, { subtree: true, attributes: true, attributeFilter: PLAYED });
    return () => seen.disconnect();
  }, [laid]);
  // Follow looks for the bar being played again, now that it has a place (paused too).
  const drawn = React.useContext(BarsDrawnContext);
  React.useEffect(() => {
    if (laid) drawn?.();
  }, [laid, drawn]);

  usePageTurns(root, shown, scrollerOf);

  // ── My pencil on them ──
  const sheets = React.useMemo(() => pages?.map((p) => sheetOf(p, score)) ?? null, [pages, score]);
  const mine = usePagesPencil(sheets);
  useWritesOnPages(score, shown);
  const dark = useDarkPages();

  if (!pages) {
    return (
      // A sheet of paper where the first page will be: nothing jumps when it comes.
      <div className={cn('w-full flex flex-col', className)} role="status" aria-label={t('Loading…')}>
        <div className={cn('w-full rounded-[8px] motion-safe:animate-pulse', dark ? 'bg-black' : 'bg-white')} style={{ aspectRatio: '1 / 1.414' }} />
      </div>
    );
  }
  const total = pages.length;
  const quiet = !!still && canPlace && run.names.length > 0 && !(!!starts && startsOn(pages, starts).length > 0);
  return (
    <div ref={root} data-pages data-dark-pages={dark || undefined} data-testid="score-pages" className={cn('w-full flex flex-col gap-3', className)}>
      {quiet && (
        <div className="-my-2 bw-body-sm flex flex-wrap items-center gap-x-4">
          <span className="text-muted-foreground">{t('These pages stay still while it plays.')}</span>
          {still?.onPlace && (
            <button type="button" onClick={still.onPlace} className={LINK}>
              {t('Show where each part starts')}
            </button>
          )}
        </div>
      )}
      <div ref={side} className="w-full overflow-x-auto overflow-y-hidden scrollbar-hide" style={{ overscrollBehaviorX: 'contain', /* As wide as the screen there is nothing to pan: a swipe is the screen's (the next song in Live). */ touchAction: zoom > 1 ? undefined : 'pan-y' }}>
        <div className="flex flex-col" style={{ gap: GAP, width: `${zoom * 100}%` }}>
          {pages.map((p, i) => {
            const label = total > 1 ? t('Page {n} of {total}', { n: i + 1, total }) : title ? t('Score · {title}', { title }) : t('Score');
            return (
              <PageSheet key={p.id} page={p} files={files} width={width} label={label} className={dark ? 'bg-black text-white' : undefined}>
                {laid && <Laying page={p} laid={laid[i]} kind={run.kind} />}
                <PageMarks sheet={sheets![i]} on={mine} label={label} dark={dark} />
              </PageSheet>
            );
          })}
        </div>
      </div>
      {/* At the foot: the music starts at the top, right under the song's name. In the ink of the page it is on (Live is white on black). */}
      {outside && (
        <button type="button" onClick={outside.open} className="self-start min-h-11 bw-label-md normal-case underline underline-offset-4">
          {t('Open PDF')}
        </button>
      )}
      {outside?.problem && (
        <p role="alert" className="bw-body-sm text-destructive">
          {outside.problem}
        </p>
      )}
    </div>
  );
};

const Laying: React.FC<{ page: Page; laid: Laid; kind: Run['kind'] }> = React.memo(({ page, laid, kind }) => {
  const top = (y: number, lower: number) => (lower ? `calc(${y * 100}% + ${lower}px)` : `${y * 100}%`);
  return (
    <span aria-hidden>
      {laid.strips.map((x) => (
        <span key={`s${x.s}`} data-strip={x.s} style={{ left: `${(page.box?.[0] ?? 0) * 100}%`, width: `${(page.box?.[2] ?? 1) * 100}%`, top: `${x.from * 100}%`, height: `${(x.to - x.from) * 100}%` }} />
      ))}
      {laid.parts.map((x) => (
        <span key={`p${x.s}`} data-place={x.s} data-structure-section={x.s} style={{ top: top(x.y, x.lower) }} />
      ))}
      {laid.places.map((x) => (
        <span key={x.name} data-place={x.s} {...(kind === 'bars' ? { 'data-cell': x.name } : { 'data-line': x.name })} style={{ top: top(x.y, x.lower) }} />
      ))}
    </span>
  );
});

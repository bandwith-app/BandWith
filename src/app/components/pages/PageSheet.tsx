import React from 'react';
import { RotateCcw } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { drawPage, letGo } from '@/lib/pages/draw';
import type { Page } from '@/lib/pages/paper';
import { troubleOf, type FileTrouble, type PageFiles } from './usePageFiles';

/** The box that scrolls this one, whatever is in it now. */
export const scrollerOf = (el: Element | null): HTMLElement | null => {
  for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if (o === 'auto' || o === 'scroll') return p;
  }
  return null;
};

/** A finger still on the glass: drawn sharp again once it rests. */
const SETTLES_MS = 180;

/**
 * One page, its margins left out. Drawn when it is a screen away or nearer, its
 * memory let go when it is farther: forty of them are as light as three.
 *
 * What is laid over it is placed on the whole page (`data-paper-page`), in
 * fractions of it, so it stays on its note at any size.
 */
export const PageSheet: React.FC<{
  page: Page;
  files: PageFiles;
  /** As drawn, in CSS pixels. */
  width: number;
  label: string;
  children?: React.ReactNode;
  className?: string;
}> = ({ page, files, width, label, children, className }) => {
  const t = useT();
  const box = React.useRef<HTMLDivElement>(null);
  const paper = React.useRef<HTMLDivElement>(null);
  const [near, setNear] = React.useState(typeof IntersectionObserver === 'undefined');
  const [trouble, setTrouble] = React.useState<FileTrouble | null>(null);
  const [again, setAgain] = React.useState(0);
  const [text, setText] = React.useState('');
  const [bx, by, bw, bh] = page.box ?? [0, 0, 1, 1];

  React.useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || !box.current) return;
    const seen = new IntersectionObserver((e) => setNear(e[e.length - 1].isIntersecting), { root: scrollerOf(box.current), rootMargin: '100% 100%' });
    seen.observe(box.current);
    return () => seen.disconnect();
  }, []);

  // The whole page's width, for the part that shows to be `width` wide.
  const whole = Math.round(width / bw);
  const [size, setSize] = React.useState(whole);
  const drawnOnce = React.useRef(false);
  React.useEffect(() => {
    if (!drawnOnce.current) return void setSize(whole);
    const timer = window.setTimeout(() => setSize(whole), SETTLES_MS);
    return () => window.clearTimeout(timer);
  }, [whole]);

  const { file, n, turn, white } = page;
  React.useEffect(() => {
    const on = paper.current;
    if (!on) return;
    const clear = () => on.querySelectorAll('canvas').forEach(letGo);
    if (!near) {
      clear();
      drawnOnce.current = false;
      return;
    }
    if (size < 1) return;
    let live = true;
    let stop: (() => void) | null = null;
    void (async () => {
      try {
        const source = await files.open(file);
        if (!live) return;
        const job = drawPage(source, { n, turn, white }, size);
        stop = job.cancel;
        const drawn = await job.canvas;
        if (!drawn) return;
        if (!live) return letGo(drawn.canvas);
        // Swapped in when done: a zoom or a fold never blanks the page.
        clear();
        drawn.canvas.className = 'absolute inset-0 block w-full h-full';
        drawn.canvas.setAttribute('aria-hidden', 'true');
        on.prepend(drawn.canvas);
        drawnOnce.current = true;
        setText(drawn.text);
        setTrouble(null);
      } catch (e) {
        if (live) setTrouble(troubleOf(e));
      }
    })();
    return () => {
      live = false;
      stop?.();
    };
  }, [files, file, n, turn, white, size, near, again]);
  React.useEffect(() => {
    const on = paper.current;
    return () => on?.querySelectorAll('canvas').forEach(letGo);
  }, []);
  // Back online: tried again without a tap.
  React.useEffect(() => {
    if (trouble !== 'missing') return;
    const on = () => setAgain((x) => x + 1);
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, [trouble]);

  return (
    <div ref={box} data-page-box role="group" aria-label={label} className={cn('relative isolate w-full overflow-hidden rounded-[8px] bg-white text-black', className)} style={{ aspectRatio: `${bw * page.w} / ${bh * page.h}` }}>
      <div ref={paper} data-paper-page={page.id} className="absolute" style={{ left: `${(-bx / bw) * 100}%`, top: `${(-by / bh) * 100}%`, width: `${100 / bw}%`, height: `${100 / bh}%` }}>
        {children}
      </div>
      {trouble && (
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center">
          <p className="bw-body-md">{trouble === 'missing' ? t('This page isn’t on this device yet. It opens as soon as you’re online.') : t('This page can’t be shown.')}</p>
          <button type="button" onClick={() => setAgain((x) => x + 1)} className="min-h-11 px-4 inline-flex items-center gap-2 rounded-full border border-current/30 bw-label-md normal-case">
            <RotateCcw className="w-4 h-4" aria-hidden />
            {t('Try again')}
          </button>
        </div>
      )}
      {text && <p className="sr-only">{text}</p>}
    </div>
  );
};

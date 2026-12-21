/**
 * The pages of a PDF, drawn inside the chat's file viewer (feedback 12-20,
 * case 224) where the browser can't show one in a frame: the Android app and
 * phone and tablet browsers. The iPhone and iPad app keeps Quick Look, a
 * computer keeps the browser's own viewer.
 *
 * Loaded only when a PDF opens (ChatFileViewer), so pdf.js stays out of the
 * app's first load. It is Mozilla's pdfjs-dist, Apache-2.0 (ATTRIBUTIONS.md);
 * the `legacy` build, because Android WebViews can be old. Worker, standard
 * fonts, character maps and decoders are files of the app (vite.config.ts),
 * never a CDN.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy, type PDFPageProxy, type RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { Loader2, Minus, Plus } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw';
import { useT } from '@/lib/i18n';

GlobalWorkerOptions.workerSrc = workerUrl;

const ZOOMS = [1, 1.5, 2, 3];
/** A canvas above this is drawn less sharp instead of using more memory. */
const MAX_PIXELS = 6_000_000;
const MAX_SIDE = 4096;
/** The fit before the screen is measured (and where it can't be). */
const DEFAULT_WIDTH = 360;

const dataUrl = (dir: string) => new URL(`${import.meta.env.BASE_URL}pdfjs/${dir}/`, window.location.href).href;

/** Gives a canvas's memory back now (Safari keeps it for long otherwise). */
const letGo = (box: HTMLElement) =>
  box.querySelectorAll('canvas').forEach((c) => {
    c.width = 0;
    c.height = 0;
    c.remove();
  });

/** One page. Drawn when near the screen; its canvas and pictures let go when far from it. */
const PdfPage: React.FC<{
  doc: PDFDocumentProxy;
  n: number;
  width: number;
  /** Height over width until this page says its own. */
  ratio: number;
  scroller: React.RefObject<HTMLDivElement | null>;
  onError: () => void;
}> = ({ doc, n, width, ratio: firstRatio, scroller, onError }) => {
  const t = useT();
  const sheet = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined' && n <= 2);
  const [ratio, setRatio] = useState(firstRatio);
  const [text, setText] = useState('');
  const drawnPage = useRef<PDFPageProxy | null>(null);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || !sheet.current) return;
    // One screen above and one below are ready before they scroll in.
    const seen = new IntersectionObserver((entries) => setNear(entries[entries.length - 1].isIntersecting), {
      root: scroller.current,
      rootMargin: '100% 0px',
    });
    seen.observe(sheet.current);
    return () => seen.disconnect();
  }, [scroller]);

  useEffect(() => {
    const box = sheet.current;
    if (!box) return;
    if (!near) {
      letGo(box);
      // pdf.js keeps every picture of a page it drew until this: a long
      // scanned PDF would fill the phone's memory.
      drawnPage.current?.cleanup();
      drawnPage.current = null;
      return;
    }
    let cancelled = false;
    let task: RenderTask | null = null;
    void (async () => {
      try {
        const page = await doc.getPage(n);
        if (cancelled) return;
        drawnPage.current = page;
        const base = page.getViewport({ scale: 1 });
        setRatio(base.height / base.width);
        const fit = width / base.width;
        const sharp = Math.min(
          Math.min(window.devicePixelRatio || 1, 3),
          Math.sqrt(MAX_PIXELS / (base.width * fit * base.height * fit)),
          MAX_SIDE / (Math.max(base.width, base.height) * fit),
        );
        const viewport = page.getViewport({ scale: fit * sharp });
        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.className = 'block w-full h-full';
        task = page.render({ canvas, viewport });
        await task.promise;
        // Swapped in when done: a zoom or a fold never blanks the page.
        if (cancelled) return;
        letGo(box);
        box.appendChild(canvas);
        // What a screen reader reads: the page is only a picture.
        const { items } = await page.getTextContent().catch(() => ({ items: [] }));
        if (!cancelled) setText(items.map((i) => ('str' in i ? i.str + (i.hasEOL ? '\n' : '') : '')).join(''));
      } catch {
        if (!cancelled) onError();
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, n, width, near, onError]);

  useEffect(() => {
    const box = sheet.current;
    return () => {
      if (box) letGo(box);
    };
  }, []);

  return (
    <div className="flex flex-col items-center gap-1.5">
      <p className="bw-label-sm text-muted-foreground">{t('Page {n} of {total}', { n, total: doc.numPages })}</p>
      <div
        ref={sheet}
        data-pdf-page={n}
        className="rounded-[8px] overflow-hidden border border-border bg-white"
        style={{ width: `${width}px`, height: `${Math.round(width * ratio)}px`, boxSizing: 'content-box' }}
      />
      {text && <p data-pdf-text={n} className="sr-only">{text}</p>}
    </div>
  );
};

export const ChatPdfPages: React.FC<{ data: Blob; name: string; onError: () => void; action?: React.ReactNode }> = ({ data, name, onError, action }) => {
  const t = useT();
  const [loaded, setLoaded] = useState<{ doc: PDFDocumentProxy; ratio: number } | null>(null);
  const [fit, setFit] = useState(DEFAULT_WIDTH);
  const [zoom, setZoom] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const failed = useRef(onError);
  failed.current = onError;
  const fail = useRef(() => failed.current()).current;

  useEffect(() => {
    let gone = false;
    let task: ReturnType<typeof getDocument> | null = null;
    void (async () => {
      try {
        const bytes = new Uint8Array(await data.arrayBuffer());
        if (gone) return;
        // No eval in the page (pdf.js 6 has none left; older ones read this).
        const options = {
          data: bytes,
          isEvalSupported: false,
          cMapUrl: dataUrl('cmaps'),
          standardFontDataUrl: dataUrl('standard_fonts'),
          wasmUrl: dataUrl('wasm'),
          iccUrl: dataUrl('iccs'),
        };
        task = getDocument(options);
        const doc = await task.promise;
        const first = (await doc.getPage(1)).getViewport({ scale: 1 });
        if (!gone) setLoaded({ doc, ratio: first.height / first.width });
      } catch {
        if (!gone) fail();
      }
    })();
    return () => {
      gone = true;
      // Cancels what is loading or being drawn and frees the worker.
      void task?.destroy();
    };
  }, [data, fail]);

  // Fit the width, again when it changes (Duo fold, rotation).
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box) return;
    // 2 px: the sheet's own border.
    const measure = () => setFit(box.clientWidth ? box.clientWidth - 2 : DEFAULT_WIDTH);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    return () => watch.disconnect();
  }, [loaded]);

  const width = Math.floor(fit * ZOOMS[zoom]);

  // The same place stays on screen at the new size: the page at the top edge
  // and how far into it (the labels and gaps between pages don't grow).
  const place = useRef<{ n: number; into: number } | null>(null);
  const keepPlace = () => {
    const box = scroller.current;
    if (!box) return;
    const top = box.getBoundingClientRect().top;
    for (const el of box.querySelectorAll<HTMLElement>('[data-pdf-page]')) {
      const r = el.getBoundingClientRect();
      if (r.bottom <= top) continue;
      place.current = { n: Number(el.dataset.pdfPage), into: r.height ? Math.max(0, (top - r.top) / r.height) : 0 };
      return;
    }
  };
  useLayoutEffect(() => {
    const box = scroller.current;
    const at = place.current;
    const el = at && box?.querySelector<HTMLElement>(`[data-pdf-page="${at.n}"]`);
    if (!box || !at || !el || (at.n === 1 && at.into === 0)) return;
    const r = el.getBoundingClientRect();
    box.scrollTop += r.top + r.height * at.into - box.getBoundingClientRect().top;
  }, [width]);

  if (!loaded) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-label={t('Loading')} />
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2">
      <div ref={scroller} onScroll={keepPlace} role="document" aria-label={name} tabIndex={0} className="flex-1 min-h-0 overflow-auto overscroll-contain">
        <div className="w-max min-w-full flex flex-col items-center gap-3">
          {Array.from({ length: loaded.doc.numPages }, (_, i) => (
            <PdfPage key={i + 1} doc={loaded.doc} n={i + 1} width={width} ratio={loaded.ratio} scroller={scroller} onError={fail} />
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3 shrink-0">
        <IconButton label={t('Zoom out')} variant="outline" icon={<Minus />} disabled={zoom === 0} onClick={() => setZoom((z) => Math.max(0, z - 1))} />
        <IconButton label={t('Zoom in')} variant="outline" icon={<Plus />} disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))} />
        {action}
      </div>
    </div>
  );
};

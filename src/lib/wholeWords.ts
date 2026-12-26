import { onFontsChanged } from '@/lib/fontsChanged';
import { watchSize } from '@/lib/watchSize';

/**
 * With the phone's text enlarged (lib/textScale.ts) a title goes on a new line
 * between its words only: one whose word would go on on the next line
 * ("SUPERS / TITION") is drawn smaller, until every word is whole.
 *
 * On every title and name of a list, whoever draws it; at the normal text size
 * it does not run at all. The size goes in `--bw-whole`, src/styles/large-text.css uses it.
 */
/** `bw-whole-words`: a title that is not a heading. The big date's words take the size they have at the normal text (BigDate). */
const TITLES = 'h1, h2, h3, .bw-whole-words, .bw-row-title, .bw-display:not([data-big-words]), .bw-display-lg, .bw-display-xl';
/** Never smaller than this, as seen (px): a word that still doesn't fit wraps. */
const SMALLEST = 15;
const STEP = 0.92;

/** A word of `el` drawn on more than one line. */
export function hasBrokenWord(el: Element): boolean {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    for (const m of (n.nodeValue ?? '').matchAll(/[^\s\-–—/]{2,}/g)) {
      range.setStart(n, m.index!);
      range.setEnd(n, m.index! + m[0].length);
      let top: number | null = null;
      for (const r of Array.from(range.getClientRects())) {
        if (r.width < 0.5) continue;
        if (top !== null && Math.abs(r.top - top) > r.height / 2) return true;
        top = r.top;
      }
    }
  }
  return false;
}

/** Gives `el` the size at which every word is whole; none when its own does. `scale`: how much the phone enlarges a size. */
function fit(el: HTMLElement, scale: number) {
  const { transitionProperty } = el.style;
  // With Reduce Motion every change is a 0.01 ms transition: the size read would be the one before (lib/tryStyles).
  el.style.transitionProperty = 'none';
  trySizes(el, scale);
  void getComputedStyle(el).fontSize;
  el.style.transitionProperty = transitionProperty;
}
function trySizes(el: HTMLElement, scale: number) {
  el.style.removeProperty('--bw-whole');
  el.removeAttribute('data-whole');
  if (!hasBrokenWord(el)) return;
  // Some WebViews tell the size as seen, some as written: what the same number gives says which.
  const told = parseFloat(getComputedStyle(el).fontSize);
  if (!(told > 0)) return;
  el.setAttribute('data-whole', '');
  el.style.setProperty('--bw-whole', `${told}px`);
  let size = parseFloat(getComputedStyle(el).fontSize) > told * 1.05 ? told / scale : told;
  while (size * scale * STEP >= SMALLEST) {
    size *= STEP;
    el.style.setProperty('--bw-whole', `${size.toFixed(2)}px`);
    if (!hasBrokenWord(el)) break;
  }
}

let forget: (el: HTMLElement) => void = () => {};
/** A title that finds its own size (FitText, useWordFit) is about to measure: without ours, which comes after, if it is still needed. */
export function ownSizeFirst(el: HTMLElement) {
  if (!el.hasAttribute('data-whole')) return;
  el.removeAttribute('data-whole');
  forget(el);
}

/** Two sizes that chase each other end here: the last one stays. */
const TRIES = 12;

export function installWholeWords(scale: number): () => void {
  if (typeof MutationObserver === 'undefined') return () => {};
  /** Measured already, at this width and with these words. */
  let known = new WeakMap<HTMLElement, string>();
  let tries = new WeakMap<HTMLElement, number>();
  /** Each title, and how to stop watching its size. */
  const titles = new Map<HTMLElement, () => void>();
  const key = (el: HTMLElement) => `${(el.clientWidth ? el : el.parentElement)?.clientWidth}|${el.textContent}`;
  const see = () => {
    for (const [el, stop] of titles) {
      if (el.isConnected) continue;
      stop();
      titles.delete(el);
    }
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(TITLES))) {
      // A box that gets wider or narrower: its title is measured again. (What is told at once, here, is measured below.)
      if (!titles.has(el)) {
        let started = false;
        titles.set(el, watchSize(el, () => started && soon()));
        started = true;
      }
      // Only read, not seen (sr-only), or not drawn now.
      if (el.offsetHeight < 8 || known.get(el) === key(el)) continue;
      const n = (tries.get(el) ?? 0) + 1;
      if (n > TRIES) continue;
      tries.set(el, n);
      fit(el, scale);
      known.set(el, key(el));
    }
  };
  let frame = 0;
  const soon = () => {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; see(); });
  };
  const again = () => {
    known = new WeakMap();
    tries = new WeakMap();
    soon();
  };
  const news = (all: MutationRecord[]) => {
    // Other words: a new start.
    for (const m of all) {
      const title = (m.target instanceof HTMLElement ? m.target : m.target.parentElement)?.closest<HTMLElement>(TITLES);
      if (title) tries.delete(title);
    }
    soon();
  };
  const seen = new MutationObserver(news);
  seen.observe(document.body, { childList: true, characterData: true, subtree: true });
  window.addEventListener('resize', again);
  const stopFonts = onFontsChanged(again);
  forget = (el) => {
    known.delete(el);
    soon();
  };
  see();
  return () => {
    forget = () => {};
    titles.forEach((stop) => stop());
    titles.clear();
    if (frame) cancelAnimationFrame(frame);
    seen.disconnect();
    stopFonts();
    window.removeEventListener('resize', again);
    document.querySelectorAll<HTMLElement>('[data-whole]').forEach((el) => {
      el.removeAttribute('data-whole');
      el.style.removeProperty('--bw-whole');
    });
  };
}

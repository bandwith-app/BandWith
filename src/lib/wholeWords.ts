import { onFontsChanged } from '@/lib/fontsChanged';

/**
 * With the phone's text enlarged (lib/textScale.ts) every word is whole, whoever draws it and in whatever
 * row it stands. What doesn't fit gets room before it gets smaller, in this order:
 *
 *  1. cut with "…" or past its box ("5 songs · 1…"): it goes on on the next line;
 *  2. a word in two ("SUPERS / TITION"), or a time ("6:30 / PM"): what stands beside it goes under it,
 *     and tiles side by side ("REPER / TOIRE") have a column fewer;
 *  3. still in two on a line of its own: smaller, until it is whole.
 *
 * So nothing gets smaller while there is another way. Only what doesn't fit is touched; at the normal text
 * size it does not run at all. The marks it leaves are drawn by src/styles/large-text.css. What is
 * meant to be cut (a chat's last message in the list) says `data-preview`; a row that must stay one, `data-one-row`.
 */
/** `bw-whole-words`: a title that is not a heading. The big date's words take the size they have at the normal text (BigDate). */
const TITLES = 'h1, h2, h3, .bw-whole-words, .bw-row-title, .bw-display:not([data-big-words]), .bw-display-lg, .bw-display-xl';
/** Names, values and labels: the rest of what is read at a glance. */
const ON_A_LINE = '.truncate, .whitespace-nowrap, [class*="line-clamp-"]';
const VALUES = `${ON_A_LINE}, [class*="bw-label"], [class*="bw-body"], .font-bold, .bw-num, .bw-h1, .bw-h2, .bw-h3, [data-fit-tier], input, select`;
/** Sizes of their own, or not words. */
const NOT_OURS = '[data-preview], [data-drawn], [data-drawn] *, .invisible *, [data-held-size], [data-nav-label], [data-big-words], [data-field-hint], [data-month-days] *, [role="spinbutton"] *, .sr-only, svg *, input:is([type="checkbox"], [type="radio"], [type="range"], [type="file"], [type="hidden"])';
/** Never smaller than this, as seen (px): a word that still doesn't fit wraps. */
const SMALLEST = 15;
/** A page's name in the bar at the top, large in the page already: down to its size at the normal text before the bar gets a second row. */
const IN_BAR = '.bw-head-name, .bw-bar-title, [data-chat-name], [data-notice-head]';
const IN_BAR_LEAST = 0.78;
/** A label one letter too long ("GUITAR ·" beside "DRUMS ·") is a little smaller, before its row is another one than the rows around it. */
const LABEL = '[class*="bw-label"]';
const LABEL_LEAST = 0.9;
/** Rows around a word that may give it room, from the nearest out. */
const ROWS = 3;

const WORDS = /\d{1,2}(?::\d\d)?\s[AP]M\b|(?:[^\s\-–—/]|\u00a0){2,}/g;

const LONG = 240;
/** How wide the widest word drawn on more than one line, or past its own box, is; 0 when every word is whole. */
function brokenWidth(el: Element): number {
  // Long texts are read, not looked at: they wrap between words, and a whole message would be measured word by word.
  if ((el.textContent?.length ?? 0) > LONG) return 0;
  const edge = el.getBoundingClientRect().right + 1.5;
  // What is only read aloud has a box of 1 px: every word of it would be broken.
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, (n) => (n.parentElement?.closest('.sr-only') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT));
  const range = document.createRange();
  let widest = 0;
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    for (const m of (n.nodeValue ?? '').matchAll(WORDS)) {
      range.setStart(n, m.index!);
      range.setEnd(n, m.index! + m[0].length);
      let top: number | null = null;
      let width = 0;
      let broken = false;
      for (const r of Array.from(range.getClientRects())) {
        if (r.width < 0.5) continue;
        if (top !== null && Math.abs(r.top - top) > r.height / 2) broken = true;
        if (r.right > edge) broken = true;
        top = r.top;
        width += r.width;
      }
      if (broken) widest = Math.max(widest, width);
    }
  }
  return widest;
}
/** A word of `el` drawn on more than one line. */
export const hasBrokenWord = (el: Element) => brokenWidth(el) > 0;

const isField = (el: Element): el is HTMLInputElement | HTMLSelectElement => el instanceof HTMLInputElement || el instanceof HTMLSelectElement;
let pen: CanvasRenderingContext2D | null | undefined;
/** How much wider than its field a value is; 0 when it is whole. */
function fieldLacks(el: HTMLInputElement | HTMLSelectElement): number {
  const text = el instanceof HTMLSelectElement ? el.selectedOptions[0]?.text : el.value;
  if (!text) return 0;
  // Made to be longer than their field: they scroll as they are typed.
  if (el instanceof HTMLInputElement && !el.classList.contains('text-center') && el.inputMode !== 'numeric' && el.inputMode !== 'decimal' && el.type !== 'number') return 0;
  pen ??= document.createElement('canvas').getContext('2d');
  if (!pen) return 0;
  const s = getComputedStyle(el);
  pen.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
  return Math.max(0, pen.measureText(text).width + 2 - (el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)));
}
/** Cut with "…", by its last line, or wider than the box it is in. */
const isCut = (el: HTMLElement) =>
  el.matches(ON_A_LINE) && ((el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && !!el.textContent?.trim())
    || (el.matches('[class*="line-clamp-"]') && el.scrollHeight > el.clientHeight + 5)
    || (!!el.parentElement?.clientWidth && el.offsetWidth > el.parentElement.clientWidth + 1));

type Mark = { row: HTMLElement; item?: HTMLElement; lead?: HTMLElement; end?: HTMLElement };
const beside = (p: HTMLElement) => Array.from(p.children).filter((c): c is HTMLElement => c instanceof HTMLElement && c.offsetWidth > 0 && getComputedStyle(c).position !== 'absolute');
/** An icon, a dot or an arrow: under the word it would say nothing, and it takes little of its room. */
const isSmall = (el: HTMLElement) => el.offsetWidth < 44 && !/[\p{L}\p{N}]/u.test(el.textContent ?? '');
/** The nearest row around `from` where something takes the word's room: `item` is the part of it that holds the word. */
function rowAround(el: HTMLElement, from: HTMLElement): Mark | null {
  for (let item = from, p = item.parentElement; p && p !== document.body; item = p, p = p.parentElement) {
    if (p.matches('[role="dialog"], [data-one-row], [data-bw-main-tab], nav, button[data-variant], button[data-chip], .overflow-x-auto')) return null;
    const s = getComputedStyle(p);
    if (/auto|scroll/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1) return null;
    // A row that wraps gave the word all it has already.
    if (/flex/.test(s.display) && !s.flexDirection.startsWith('column') && s.flexWrap === 'nowrap') {
      const at = item.getBoundingClientRect();
      if (beside(p).some((c) => { const r = c.getBoundingClientRect(); return c !== item && !isSmall(c) && r.top < at.bottom - 2 && r.bottom > at.top + 2; })) return { row: p, item };
    } else if (/grid/.test(s.display)) {
      const cols = s.gridTemplateColumns.split(' ').map(parseFloat);
      if (cols.length > 1 && cols.length < 5 && cols.every((c) => Math.abs(c - cols[0]) < 2)) return { row: p };
    }
  }
  return null;
}

/** Gives `el` the size at which every word is whole; none when its own does. `scale`: how much the phone enlarges a size. */
function fit(el: HTMLElement, scale: number, least = 0) {
  el.style.removeProperty('--bw-whole');
  el.removeAttribute('data-whole');
  if (!hasBrokenWord(el)) return;
  // Some WebViews tell the size as seen, some as written: what the same number gives says which.
  const told = parseFloat(getComputedStyle(el).fontSize);
  if (!(told > 0)) return;
  el.setAttribute('data-whole', '');
  el.style.setProperty('--bw-whole', `${told}px`);
  const most = parseFloat(getComputedStyle(el).fontSize) > told * 1.05 ? told / scale : told;
  const at = (size: number) => (el.style.setProperty('--bw-whole', `${size.toFixed(2)}px`), !hasBrokenWord(el));
  // The largest at which every word is whole.
  let small = Math.max(Math.min(SMALLEST / scale, most), most * least);
  let large = most;
  if (!at(small)) return;
  while (large - small > 0.25) {
    const half = (small + large) / 2;
    if (at(half)) small = half;
    else large = half;
  }
  at(small);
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

/** `values`: names, values and labels too, not only titles (the phone's own larger text). */
export function installWholeWords(scale: number, { values = false }: { values?: boolean } = {}): () => void {
  if (typeof MutationObserver === 'undefined') return () => {};
  const READ = values ? `${TITLES}, ${VALUES}` : TITLES;
  /** Measured already, at this width and with these words. */
  let known = new WeakMap<HTMLElement, string>();
  let tries = new WeakMap<HTMLElement, number>();
  const watched = new Set<HTMLElement>();
  /** What was given room, by the word it was for. */
  const marks = new Map<HTMLElement, Mark[]>();
  /** To look at in the coming frame; null: the whole page. */
  let next: Set<HTMLElement> | null = null;
  /** What its room depends on: a row given to it, or for a word made smaller the box it is in, which may get wider while it doesn't. */
  const around = (el: HTMLElement) => marks.get(el)?.map((m) => m.row) ?? (el.hasAttribute('data-whole') && el.parentElement ? [el.parentElement] : []);
  const key = (el: HTMLElement) => `${(el.clientWidth ? el : el.parentElement)?.clientWidth}|${around(el).map((b) => b.clientWidth)}|${isField(el) ? el.value : el.textContent}`;
  const wards = new WeakMap<Element, Set<HTMLElement>>();
  const boxes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver((entries) => {
    // A box that gets wider or narrower: its words are measured again.
    for (const e of entries ?? []) {
      next?.add(e.target as HTMLElement);
      wards.get(e.target)?.forEach((el) => next?.add(el));
    }
    if (!entries?.length) next = null;
    soon();
  });

  /** With Reduce Motion every change is a 0.01 ms transition: what is read right after would be what it was before. */
  const still = new Set<HTMLElement>();
  const keepStill = (el: HTMLElement) => {
    still.add(el);
    el.setAttribute('data-still', '');
  };
  const undo = (el: HTMLElement) => {
    el.removeAttribute('data-lines');
    el.removeAttribute('data-whole');
    el.style.removeProperty('--bw-whole');
    const own = marks.get(el);
    if (!own) return;
    marks.delete(el);
    for (const { row, item, lead, end } of own) {
      lead?.removeAttribute('data-row-lead');
      end?.removeAttribute('data-row-end');
      if (item) {
        row.removeAttribute('data-wrap-row');
        item.removeAttribute('data-own-line');
        item.style.removeProperty('--bw-line');
      } else row.removeAttribute('data-columns');
    }
  };
  const give = (el: HTMLElement, at: Mark, lacks: number) => {
    const { row, item } = at;
    keepStill(row);
    if (item) {
      // What the word needs, with what is around it inside its part of the row: the rest of the row goes under it when both don't fit.
      const needs = Math.ceil(lacks + item.offsetWidth - (isField(el) ? 0 : el.clientWidth || el.offsetWidth)) + 1;
      // All that is left of its line, so what comes after goes on the next one together (a month's two arrows); the whole line where
      // the word has no room beside what comes before it.
      const s = getComputedStyle(row);
      const inside = row.getBoundingClientRect().right - parseFloat(s.paddingRight || '0') - parseFloat(s.borderRightWidth || '0');
      const left = Math.floor(inside - item.getBoundingClientRect().left);
      const lead = beside(row)[0];
      row.setAttribute('data-wrap-row', item === lead ? 'start' : '');
      item.setAttribute('data-own-line', '');
      item.style.setProperty('--bw-line', left >= needs ? `${left - 1}px` : '100%');
      // Only buttons and arrows are left for the next line: at its end, where they were.
      const rest = beside(row);
      const after = rest.slice(rest.indexOf(item) + 1);
      if (after.length && !/[\p{L}\p{N}]/u.test(after.map((c) => c.textContent).join(''))) {
        after[0].setAttribute('data-row-end', '');
        at = { ...at, end: after[0] };
      }
      if (item !== lead && left < needs) {
        // A round picture alone on its line stays where it was.
        lead.setAttribute('data-row-lead', '');
        at = { ...at, lead };
      }
    } else {
      row.setAttribute('data-columns', String(getComputedStyle(row).gridTemplateColumns.split(' ').length - 1));
    }
    marks.set(el, [...(marks.get(el) ?? []), at]);
  };

  const see = () => {
    const asked = next;
    next = new Set();
    for (const el of watched) {
      if (el.isConnected) continue;
      boxes?.unobserve(el);
      watched.delete(el);
      undo(el);
    }
    const todo = new Set<HTMLElement>();
    for (const el of asked ?? Array.from(document.querySelectorAll<HTMLElement>(READ))) {
      if (!el.isConnected || !el.matches(READ) || el.closest(NOT_OURS)) continue;
      if (!watched.has(el)) {
        watched.add(el);
        boxes?.observe(el);
      }
      // Only read, not seen (sr-only), or not drawn now; a field in use keeps its place.
      if (el.offsetHeight < 8 || el === document.activeElement || known.get(el) === key(el)) continue;
      const n = (tries.get(el) ?? 0) + 1;
      if (n > TRIES) continue;
      tries.set(el, n);
      todo.add(el);
    }
    if (!todo.size) return;
    // A row is decided for all its words together.
    for (let more = true; more;) {
      more = false;
      const rows = new Set([...todo].flatMap((el) => marks.get(el) ?? []).map((m) => m.row));
      if (rows.size) for (const [el, own] of marks) if (!todo.has(el) && own.some((m) => rows.has(m.row))) { todo.add(el); more = true; }
    }
    // Everything is read before anything is written, for all of them at once: a page of 500 songs is laid out a few times, not 500.
    const all = [...todo];
    all.forEach((el) => { keepStill(el); marks.get(el)?.forEach((m) => keepStill(m.row)); });
    all.forEach(undo);
    // Meant to stay on one line ("You're in"): it is given room first, as a word is, and goes on two only without it.
    const short = new Set(values ? all.filter((el) => el.matches('.whitespace-nowrap') && isCut(el)) : []);
    if (values) all.filter((el) => !short.has(el) && isCut(el)).forEach((el) => el.setAttribute('data-lines', ''));
    const lacks = (el: HTMLElement) => (isField(el) ? fieldLacks(el) : short.has(el) ? (isCut(el) ? Math.max(el.scrollWidth, el.offsetWidth) : 0) : brokenWidth(el));
    let bad = all.map((el) => [el, lacks(el)] as const).filter(([, w]) => w > 0);
    if (values) {
      bad = bad.filter(([el]) => {
        const least = isField(el) ? 0 : el.matches(IN_BAR) ? IN_BAR_LEAST : el.matches(LABEL) && !short.has(el) ? LABEL_LEAST : 0;
        if (!least) return true;
        fit(el, scale, least);
        if (!hasBrokenWord(el)) return false;
        // Not by so little: at its own size, with more room.
        el.removeAttribute('data-whole');
        el.style.removeProperty('--bw-whole');
        return true;
      });
      const last = new Map<HTMLElement, HTMLElement>();
      for (let i = 0; i < ROWS && bad.length; i++) {
        const plans = bad.flatMap(([el, w]) => {
          const at = rowAround(el, last.get(el) ?? el);
          return at ? [[el, at, w] as const] : [];
        });
        if (!plans.length) break;
        const done = new Set<HTMLElement>();
        for (const [el, at, w] of plans) {
          // Tiles lose one column a time, however many of their words are broken.
          if (!at.item && done.has(at.row)) continue;
          done.add(at.row);
          give(el, at, w);
          // A row goes on to the next one out; tiles may lose another column.
          if (at.item) last.set(el, at.row);
        }
        bad = bad.map(([el]) => [el, lacks(el)] as const).filter(([, w]) => w > 0);
      }
    }
    for (const [el] of bad) if (short.delete(el)) el.setAttribute('data-lines', '');
    for (const [el] of bad) if (!isField(el)) fit(el, scale);
    all.forEach((el) => {
      known.set(el, key(el));
      for (const box of around(el)) {
        if (!wards.has(box)) {
          wards.set(box, new Set());
          boxes?.observe(box);
        }
        wards.get(box)!.add(el);
      }
    });
    // The last change is read before they may move again.
    void document.body.offsetHeight;
    still.forEach((el) => el.removeAttribute('data-still'));
    still.clear();
  };
  let frame = 0;
  const soon = () => {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; see(); });
  };
  const again = () => {
    known = new WeakMap();
    tries = new WeakMap();
    next = null;
    soon();
  };
  const news = (records: MutationRecord[]) => {
    for (const m of records) {
      const at = m.target instanceof HTMLElement ? m.target : m.target.parentElement;
      // Other words: a new start.
      for (let el = at?.closest<HTMLElement>(READ); el; el = el.parentElement?.closest<HTMLElement>(READ)) {
        tries.delete(el);
        next?.add(el);
      }
      if (next) for (const n of Array.from(m.addedNodes)) {
        if (!(n instanceof HTMLElement)) continue;
        if (n.matches(READ)) next.add(n);
        for (const el of Array.from(n.querySelectorAll<HTMLElement>(READ))) next.add(el);
      }
    }
    if (!next || next.size) soon();
  };
  const seen = new MutationObserver(news);
  seen.observe(document.body, { childList: true, characterData: true, subtree: true });
  window.addEventListener('resize', again);
  const stopFonts = onFontsChanged(again);
  forget = (el) => {
    known.delete(el);
    next?.add(el);
    soon();
  };
  see();
  return () => {
    forget = () => {};
    boxes?.disconnect();
    if (frame) cancelAnimationFrame(frame);
    seen.disconnect();
    stopFonts();
    window.removeEventListener('resize', again);
    [...watched].forEach(undo);
    watched.clear();
  };
}

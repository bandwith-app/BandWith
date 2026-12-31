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
const VALUES = `${ON_A_LINE}, [class*="bw-label"], [class*="bw-body"], [class*="bw-value"], .font-bold, .font-semibold, .bw-num, .bw-h1, .bw-h2, .bw-h3, [data-fit-tier], input, select`;
/** Sizes of their own, or not words; tabs that make their own room (SegmentedTabs `fit`: closer, without counts, on two lines). */
/** A person's or a band's initials in their circle: a face, not a word (large-text.css holds its size). */
const FACE = '.rounded-full:is(.w-7.h-7, .w-8.h-8, .w-9.h-9, .w-10.h-10, .w-11.h-11, .w-12.h-12):not(button, a)';
const NOT_OURS = '[data-fits-itself] *, [data-preview="true"], [data-drawn], [data-drawn] *, .invisible *, [data-held-size], [data-nav-label], [data-big-words], [data-field-hint], [data-month-days] *, [role="spinbutton"] *, .sr-only, svg *, input:is([type="checkbox"], [type="radio"], [type="range"], [type="file"], [type="hidden"])' + `, ${FACE}`;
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

const WORDS = /\d{1,2}(?::\d\d)?\s[AP]M\b|(?:[^\s\-–—/·]|[\u00a0\u202f](?!·)){2,}/g;

const LONG = 240;
/** How wide the widest word drawn on more than one line, or past its own box, is; 0 when every word is whole. */
function brokenWidth(el: Element): number {
  // Long texts are read, not looked at: they wrap between words, and a whole message would be measured word by word.
  if ((el.textContent?.length ?? 0) > LONG) return 0;
  const edge = el.getBoundingClientRect().right + 1.5;
  // What is only read aloud has a box of 1 px: every word of it would be broken. What is meant to be cut never makes what is around it smaller.
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, (n) => (n.parentElement?.closest('.sr-only, [data-preview="true"]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT));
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

/** Whole, but pushed past the end of its row by what stands before it ("30 min total"): how wide it is, else 0. */
function pastRow(el: HTMLElement): number {
  const row = el.parentElement!.getBoundingClientRect();
  const at = el.getBoundingClientRect();
  if (!(row.width > 0 && at.right > row.right + 1.5)) return 0;
  // A small button's room for the finger is outside its row on purpose.
  const s = getComputedStyle(el);
  return /absolute|fixed/.test(s.position) || at.right + (parseFloat(s.marginRight) || 0) <= row.right + 1.5 ? 0 : Math.ceil(at.width);
}

type Mark = { row: HTMLElement; item?: HTMLElement; lead?: HTMLElement; end?: HTMLElement };
const beside = (p: HTMLElement) => Array.from(p.children).filter((c): c is HTMLElement => c instanceof HTMLElement && c.offsetWidth > 0 && getComputedStyle(c).position !== 'absolute');
/** An icon, a dot or an arrow: under the word it would say nothing, and it takes little of its room. */
const isSmall = (el: HTMLElement) => el.offsetWidth < 44 && !/[\p{L}\p{N}]/u.test(el.textContent ?? '');
/** The nearest row around `from` where something takes the word's room: `item` is the part of it that holds the word. */
function rowAround(el: HTMLElement, from: HTMLElement): Mark | null {
  // Play's words, in the bar at the bottom of the stage: its buttons stay on one row, or the last ones are under the screen.
  if (el.matches('[data-play-words]')) return null;
  for (let item = from, p = item.parentElement; p && p !== document.body; item = p, p = p.parentElement) {
    if (p.matches('[role="dialog"], [data-one-row], [data-bw-main-tab], .bw-nav-bar, button[data-variant], button[data-chip], .overflow-x-auto')) return null;
    const s = getComputedStyle(p);
    // The columns of a tablet's page stand side by side: that is the page, not a row. A phone has none: as tall there is a
    // part with too little room for its words.
    if (window.innerWidth >= 600 && item.offsetHeight > window.innerHeight * 0.7) return null;
    if (/auto|scroll/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1) return null;
    // Parts of one value, meant for one line ("3:00" and its small "PM"): they stay together, what is around them gives.
    if (p.classList.contains('whitespace-nowrap')) continue;
    // Also a row that wraps by itself: a part with a width of its own ("min 150 px") shares its line as long as that fits, word or no word.
    if (/flex/.test(s.display) && !s.flexDirection.startsWith('column') && !p.hasAttribute('data-wrap-row')) {
      const at = item.getBoundingClientRect();
      if (beside(p).some((c) => { const r = c.getBoundingClientRect(); return c !== item && !isSmall(c) && r.top < at.bottom - 2 && r.bottom > at.top + 2; })) return { row: p, item };
    } else if (/grid/.test(s.display)) {
      const cols = s.gridTemplateColumns.split(' ').map(parseFloat);
      if (cols.length > 1 && cols.length < 5 && cols.every((c) => Math.abs(c - cols[0]) < 2)) return { row: p };
    }
  }
  return null;
}

/**
 * Gives each of `els` the largest size at which every word is whole, never under `least` of its own; `scale`: how much the
 * phone enlarges a size. All of them a try at a time, so a page of 500 names is laid out eight times.
 */
function fit(els: HTMLElement[], scale: number, least = 0) {
  const told = els.map((el) => parseFloat(getComputedStyle(el).fontSize));
  const write = (el: HTMLElement, size: number) => el.style.setProperty('--bw-whole', `${size.toFixed(2)}px`);
  els.forEach((el, i) => {
    if (!(told[i] > 0)) return;
    el.setAttribute('data-whole', '');
    write(el, told[i]);
  });
  // Some WebViews tell the size as seen, some as written: what the same number gives says which.
  let tries = els.flatMap((el, i) => {
    if (!(told[i] > 0)) return [];
    const large = parseFloat(getComputedStyle(el).fontSize) > told[i] * 1.05 ? told[i] / scale : told[i];
    return [{ el, large, small: Math.max(Math.min(SMALLEST / scale, large), large * least) }];
  });
  tries.forEach(({ el, small }) => write(el, small));
  const broken = tries.map(({ el }) => hasBrokenWord(el));
  tries = tries.filter((_, i) => !broken[i]);
  for (let on = tries; on.length;) {
    on = on.filter((x) => x.large - x.small > 0.25);
    on.forEach((x) => write(x.el, (x.small + x.large) / 2));
    const still = on.map(({ el }) => hasBrokenWord(el));
    on.forEach((x, i) => { if (still[i]) x.large = (x.small + x.large) / 2; else x.small = (x.small + x.large) / 2; });
  }
  tries.forEach(({ el, small }) => write(el, small));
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

/** `values`: names, values and labels too, not only titles (the phone's own larger text). `also`: what else is a title on this page. */
export function installWholeWords(scale: number, { values = false, also }: { values?: boolean; also?: string } = {}): () => void {
  // Nothing here draws words that could be measured (tests).
  if (typeof MutationObserver === 'undefined' || typeof Range.prototype.getClientRects !== 'function') return () => {};
  const READ = [TITLES, ...(values ? [VALUES] : []), ...(also ? [also] : [])].join(', ');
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
  /** What a word needs, with what is around it inside its part of the row: the rest of the row goes under it when both don't fit. */
  const needsOf = (el: HTMLElement, item: HTMLElement, lacks: number) => Math.ceil(lacks + item.offsetWidth - (isField(el) ? 0 : el.clientWidth || el.offsetWidth)) + 1;
  /** From where its part of the row starts to the row's end: all of it is its own, so what comes after goes on the next line together
   *  (a month's two arrows). The whole line where the word has no room beside what comes before it. */
  const roomOf = ({ row, item }: Mark) => {
    const s = getComputedStyle(row);
    const inside = row.getBoundingClientRect().right - parseFloat(s.paddingRight || '0') - parseFloat(s.borderRightWidth || '0');
    return Math.floor(inside - item!.getBoundingClientRect().left);
  };
  /** All that is read to give a word room; what comes back writes it. Reading and writing apart: 500 rows are laid out once, not 500 times. */
  const plan = (el: HTMLElement, at: Mark, lacks: number): (() => void) | null => {
    const { row, item } = at;
    const keep = (mark: Mark) => marks.set(el, [...(marks.get(el) ?? []), mark]);
    if (!item) {
      const columns = getComputedStyle(row).gridTemplateColumns.split(' ').length - 1;
      return () => { keepStill(row); row.setAttribute('data-columns', String(columns)); keep(at); };
    }
    const needs = needsOf(el, item, lacks);
    const left = roomOf(at);
    // A few words meant for one line don't push away what stands before them (a card's day): they go on two.
    if (left < needs && short.has(el) && /\s/.test(el.textContent ?? '')) return null;
    const parts = beside(row);
    const after = parts.slice(parts.indexOf(item) + 1);
    // Only buttons and arrows are left for the next line: at its end, where they were.
    const end = after.length && !/[\p{L}\p{N}]/u.test(after.map((c) => c.textContent).join('')) ? after[0] : undefined;
    // A round picture alone on its line stays where it was.
    const lead = item !== parts[0] && left < needs ? parts[0] : undefined;
    return () => {
      keepStill(row);
      row.setAttribute('data-wrap-row', item === parts[0] ? 'start' : '');
      item.setAttribute('data-own-line', '');
      item.style.setProperty('--bw-line', left >= needs ? `${left - 1}px` : '100%');
      end?.setAttribute('data-row-end', '');
      lead?.setAttribute('data-row-lead', '');
      keep({ ...at, end, lead });
    };
  };
  /** Meant to stay on one line ("You're in"): it is given room first, as a word is, and goes on two only without it. */
  let short = new Set<HTMLElement>();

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
      // One that is so low because of our own size is looked at again, or it would stay that small for good.
      if (el.offsetHeight < (el.hasAttribute('data-whole') ? 1 : 8) || el === document.activeElement || known.get(el) === key(el)) continue;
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
    short = new Set(values ? all.filter((el) => el.matches('.whitespace-nowrap') && isCut(el)) : []);
    if (values) all.filter((el) => !short.has(el) && isCut(el)).forEach((el) => el.setAttribute('data-lines', ''));
    const lacks = (el: HTMLElement) => (isField(el) ? fieldLacks(el) : short.has(el) ? (isCut(el) ? Math.max(el.scrollWidth, el.offsetWidth) : 0) : brokenWidth(el) || (values ? pastRow(el) : 0));
    let bad = all.map((el) => [el, lacks(el)] as const).filter(([, w]) => w > 0);
    if (values) {
      const bars = bad.flatMap(([el]) => (!isField(el) && el.matches(IN_BAR) ? [el] : []));
      const labels = bad.flatMap(([el]) => (!isField(el) && !el.matches(IN_BAR) && el.matches(LABEL) && !short.has(el) ? [el] : []));
      fit(bars, scale, IN_BAR_LEAST);
      fit(labels, scale, LABEL_LEAST);
      const tried = new Set([...bars, ...labels]);
      const whole = new Set([...tried].filter((el) => !lacks(el)));
      bad = bad.filter(([el]) => !whole.has(el));
      // Not by so little: at its own size, with more room.
      for (const el of tried) if (!whole.has(el)) {
        el.removeAttribute('data-whole');
        el.style.removeProperty('--bw-whole');
      }
      const last = new Map<HTMLElement, HTMLElement>();
      for (let i = 0; i < ROWS && bad.length; i++) {
        const done = new Set<HTMLElement>();
        const plans = bad.flatMap(([el, w]) => {
          const at = rowAround(el, last.get(el) ?? el);
          // Tiles lose one column a time, however many of their words are broken.
          if (!at || (!at.item && done.has(at.row))) return [];
          const write = plan(el, at, w);
          if (!write) return [];
          done.add(at.row);
          // A row goes on to the next one out; tiles may lose another column.
          if (at.item) last.set(el, at.row);
          return [write];
        });
        if (!plans.length) break;
        plans.forEach((write) => write());
        bad = bad.map(([el]) => [el, lacks(el)] as const).filter(([, w]) => w > 0);
      }
    }
    for (const [el] of bad) if (short.delete(el)) el.setAttribute('data-lines', '');
    fit(bad.flatMap(([el]) => (!isField(el) && hasBrokenWord(el) ? [el] : [])), scale);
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

import type { Locator, Page } from '@playwright/test';
import type { App } from '../fixtures';

/**
 * The phone's larger text, as the Android app shows it: the words grow, the
 * spaces, buttons and icons stay. (`html { font-size: 200% }` does the
 * opposite here: our text styles are in pixels, only the rem spacing grows.)
 *
 * Doubles the computed font size of every element with words of its own, and
 * its line height; what is drawn later gets the same. Usage:
 *
 *   await largeText(app);
 *   expect(await cutText(sheet)).toEqual([]);
 */
export async function largeText(app: App, factor = 2): Promise<void> {
  await app.page.evaluate((k) => {
    // A size that glides would be read halfway.
    const still = document.createElement('style');
    still.textContent = '*, *::before, *::after { transition: none !important; }';
    document.head.append(still);
    const own = new Map<HTMLElement, [string, string]>();
    const hasWords = (el: Element) =>
      // (A room kept for words that may come is written by its style, and Live's next line measures itself in letters: both grow with them.)
      el.matches('input, textarea, select, [data-room], [data-v2-strip-next]') || Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && !!n.nodeValue?.trim());
    const apply = () => {
      seen.disconnect();
      // Small again for a moment, a long list would lose its place.
      const places = Array.from(document.querySelectorAll('*')).filter((el) => el.scrollTop || el.scrollLeft).map((el) => [el, el.scrollTop, el.scrollLeft] as const);
      // From the page's own sizes every time: a child of a doubled element inherits the double.
      own.forEach(([size, line], el) => { el.style.fontSize = size; el.style.lineHeight = line; });
      own.clear();
      const words = Array.from(document.body.querySelectorAll<HTMLElement>('*')).filter((el) => el.style && hasWords(el));
      const sizes = words.map((el) => { const c = getComputedStyle(el); return [parseFloat(c.fontSize), parseFloat(c.lineHeight)]; });
      words.forEach((el, i) => {
        own.set(el, [el.style.fontSize, el.style.lineHeight]);
        el.style.setProperty('font-size', `${sizes[i][0] * k}px`, 'important');
        // "normal" follows the size by itself.
        if (!Number.isNaN(sizes[i][1])) el.style.setProperty('line-height', `${sizes[i][1] * k}px`, 'important');
      });
      places.forEach(([el, y, x]) => {
        if (el.scrollTop !== y) el.scrollTop = y;
        if (el.scrollLeft !== x) el.scrollLeft = x;
      });
      seen.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class'] });
    };
    // Before the next paint, so a test never sees the small words.
    // New words in an element already made large need nothing. Made large again each time, a whole page was gone
    // through at every beat of a song in Live, and a slow machine never got to the tap.
    const seen = new MutationObserver((changes) => {
      if (changes.every((m) => m.type === 'characterData' && m.target.parentElement && own.has(m.target.parentElement))) return;
      apply();
    });
    apply();
  }, factor);
  await app.settle();
}

/**
 * The words inside `root` that can't be read whole: cut by a box that hides
 * what overflows (an ellipsis too), sticking out of their button or field,
 * past the side of the screen, or lying over other words. Empty when all is well.
 * Not counted: the rest of a preview kept to a few lines (line-clamp), unless
 * it is a title or all a button says. Call it on the whole pane or sheet: a
 * box around `root` that hides what overflows is not looked at.
 */
export function cutText(root: Locator): Promise<string[]> {
  return root.evaluate((top) => {
    const found: string[] = [];
    const placed: { text: string; r: DOMRect; el: Element; pin: Element | null }[] = [];
    const say = (what: string, text: string) => { if (!found.includes(`${what}: ${text}`)) found.push(`${what}: ${text}`); };
    const walk = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const text = n.nodeValue?.trim();
      const el = n.parentElement;
      if (!text || !el || el.closest('.sr-only, [hidden], option')) continue;
      const style = getComputedStyle(el);
      // Read out only, from a class of its state ("group-data-[tight]/tabs:sr-only", the count of a tab with no room).
      if (style.position === 'absolute' && style.overflow === 'hidden' && el.offsetWidth <= 1 && el.offsetHeight <= 1) continue;
      if (style.visibility === 'hidden' || style.display === 'none') continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const size = parseFloat(style.fontSize);
      for (const full of Array.from(range.getClientRects())) {
        if (full.width < 1 || full.height < 1) continue;
        // The letters, without the empty room a font keeps above and below them.
        const trim = Math.max(0, (full.height - size * 0.9) / 2);
        const r = new DOMRect(full.x, full.y + trim, full.width, full.height - trim * 2);
        const out = (b: DOMRect, x = true, y = true) => (x && (r.left < b.left - 1 || r.right > b.right + 1)) || (y && (r.top < b.top - 1 || r.bottom > b.bottom + 1));
        let hidden = false;
        // A box that scrolls that way: what is past its edge is one swipe away, not cut.
        let swipeX = false;
        let swipeY = false;
        let pin: Element | null = null;
        // The part of it that is drawn: what a scrolling box has under its edge is over nothing.
        let [left, right, upper, lower] = [r.left, r.right, r.top, r.bottom];
        let fixed = false;
        for (let box: Element | null = el; box; box = box.parentElement) {
          const c = getComputedStyle(box);
          if (!fixed) {
            const edge = box.getBoundingClientRect();
            if (/auto|scroll/.test(c.overflowX)) [left, right] = [Math.max(left, edge.left), Math.min(right, edge.right)];
            if (/auto|scroll/.test(c.overflowY)) [upper, lower] = [Math.max(upper, edge.top), Math.min(lower, edge.bottom)];
            fixed = c.position === 'fixed';
          }
          if (!pin && (c.position === 'sticky' || c.position === 'fixed')) pin = box;
          if (c.display === 'inline' || c.display === 'contents') continue;
          const inside = top.contains(box);
          const b = box.getBoundingClientRect();
          // A preview kept to a few lines on purpose: whole where it opens.
          if (inside && c.webkitLineClamp !== 'none') {
            if (r.top >= b.bottom - 1) {
              const button = box.closest('button, a, [role="button"]');
              if (box.closest('h1, h2, h3, h4, [role="heading"]') || button?.textContent?.trim() === box.textContent?.trim()) say('cut', box.textContent!.trim());
              hidden = true;
              break;
            }
            // Fewer lines is meant; a word past the side is not.
            if (out(b, true, false)) say('cut', text);
            continue;
          }
          const hides = (o: string) => o === 'hidden' || o === 'clip';
          if (inside && out(b, !swipeX && hides(c.overflowX), !swipeY && hides(c.overflowY))) say('cut', text);
          if (inside && box.matches('button, a, [role="button"], [role="checkbox"], [role="tab"], label') && out(b)) say('out of its button', text);
          // A page that scrolls down is "auto" sideways too (CSS), but nobody swipes it that way.
          const page = /auto|scroll/.test(c.overflowY) && (box.scrollHeight > box.clientHeight + 1 || box.clientHeight > window.innerHeight / 2);
          swipeX ||= !page && /auto|scroll/.test(c.overflowX) && box.scrollWidth > box.clientWidth + 1;
          swipeY ||= /auto|scroll/.test(c.overflowY) && box.scrollHeight > box.clientHeight + 1;
        }
        if (!hidden && !swipeX && (r.left < -1 || r.right > window.innerWidth + 1)) say('off the screen', text);
        if (!hidden && right > left && lower > upper) placed.push({ text, r: new DOMRect(left, upper, right - left, lower - upper), el, pin });
      }
    }
    placed.forEach((a, i) => placed.slice(i + 1).forEach((b) => {
      // Words scroll under a pinned head or bar: that is not one over the other.
      if (a.el === b.el || a.pin !== b.pin) return;
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (w > 2 && h > 2) say('over other words', `${a.text} / ${b.text}`);
    }));
    // Fields: one line of their own size, and the example words whole.
    const pen = document.createElement('canvas').getContext('2d');
    for (const f of Array.from(top.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('textarea, input:not([type]), ' + ['text', 'search', 'email', 'tel', 'url', 'number', 'password', 'date', 'time'].map((k) => `input[type="${k}"]`).join(', ')))) {
      if (!f.getClientRects().length) continue;
      const c = getComputedStyle(f);
      let box: Element = f;
      while (box.parentElement && box.getBoundingClientRect().height >= box.parentElement.getBoundingClientRect().height - 4 && box.parentElement !== top) box = box.parentElement;
      if (box.getBoundingClientRect().height < parseFloat(c.fontSize) * 1.15 || f.clientHeight < parseFloat(c.fontSize)) say('field too low', f.value || f.placeholder);
      // Its example is drawn beside it, on as many lines as it needs (HintField): those words are looked at above.
      if (pen && !f.value && f.placeholder && !f.matches('textarea') && !f.parentElement?.querySelector(':scope > [data-field-hint]')) {
        // The example has a size of its own (large-text.css).
        pen.font = `${c.fontWeight} ${getComputedStyle(f, '::placeholder').fontSize || c.fontSize} ${c.fontFamily}`;
        const room = f.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight);
        if (pen.measureText(f.placeholder).width > room + 1) say('field too narrow', f.placeholder);
      }
    }
    return found;
  });
}

/** The words that start on a line and end on the next ("rehear / sal"; "Nov 17" is one with a non-breaking space). */
export function brokenWords(root: Locator): Promise<string[]> {
  return root.evaluate((top) => {
    const broken: string[] = [];
    const walk = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      for (const m of (n.nodeValue ?? '').matchAll(/[^ \n-]+/g)) {
        const range = document.createRange();
        range.setStart(n, m.index);
        range.setEnd(n, m.index + m[0].length);
        if (new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1) broken.push(m[0]);
      }
    }
    return broken;
  });
}

/** The titles in sight, and the words of theirs that go on on the next line ("SUPERS / TITION"). */
export async function brokenTitles(page: Page): Promise<string[]> {
  const out: string[] = [];
  for (const title of await page.locator('h1, h2, h3, .bw-row-title, .bw-whole-words').filter({ visible: true }).all()) out.push(...(await brokenWords(title)));
  return Array.from(new Set(out));
}

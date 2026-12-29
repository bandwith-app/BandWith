import React from 'react';
import { watchSize } from '@/lib/watchSize';

type Row = { top: number; bottom: number };

/** The rows a line is drawn on, each with its chords over its words: a long line breaks onto two or more. */
function rowsOf(line: Element): Row[] {
  const rects: DOMRect[] = [];
  const add = (from: Element | Range) => rects.push(...Array.from(from.getClientRects?.() ?? []).filter((r) => r.width > 0 && r.height > 0));
  line.querySelectorAll('[data-chord]').forEach(add);
  line.childNodes.forEach((n) => {
    if (n instanceof Element) add(n);
    else if (n.textContent?.trim()) {
      const words = document.createRange();
      words.selectNodeContents(n);
      add(words);
    }
  });
  const rows: Row[] = [];
  for (const r of rects.sort((a, b) => a.top - b.top)) {
    const last = rows[rows.length - 1];
    // Beside each other when they share more than a line's own closeness to the next.
    if (last && Math.min(last.bottom, r.bottom) - r.top > Math.min(last.bottom - last.top, r.height) * 0.4) last.bottom = Math.max(last.bottom, r.bottom);
    else rows.push({ top: r.top, bottom: r.bottom });
  }
  return rows;
}

/** How much of the foot of the page is left empty, so that no line (or bar) is drawn there in half. */
export function halfLineAtFoot(body: Element): number {
  const { top, bottom } = body.getBoundingClientRect();
  let from = bottom;
  const lines = [...body.querySelectorAll('[data-line], [data-cell]')];
  lines.forEach((el, i) => {
    const box = el.getBoundingClientRect();
    // A row of chords alone over its words: they are read together. Decided from the row, which may end well over the
    // fold; its words are in a holder of their own, so the two are not siblings.
    const next = lines[i + 1];
    if (el.hasAttribute('data-chord-row') && box.top < bottom && next && next.closest('section') === el.closest('section') && !next.querySelector('[data-chord]') && (rowsOf(next)[0]?.bottom ?? 0) > bottom + 1) from = Math.min(from, box.top);
    if (box.bottom < bottom - 1 || box.top > bottom + 1) return;
    const cut = el.matches('[data-cell]') ? [box] : rowsOf(el);
    const row = cut.find((r) => r.top < bottom - 0.5 && r.bottom > bottom + 1);
    if (row) from = Math.min(from, row.top);
  });
  // Taller than the page: what there is of it is better than nothing.
  return from <= top + (bottom - top) / 2 ? 0 : Math.max(0, Math.ceil(bottom - from));
}

/** The part of a line of words that is under its letters. */
const UNDER_LETTERS = 0.2;
/** What the band is on, lit by Follow (StageFollow): never hidden, wherever it is. */
const PLAYED = '[data-line]:is([data-follow-now], [data-follow-row])';

/**
 * On stage only what misleads goes: chords over the fold whose words can't be read. Bars, words with no chords and a
 * line that only loses the room under its letters stay as they are, and so does everything while the band is there.
 */
export function chordsAloneAtFoot(box: Element): number {
  const { top: edge, bottom } = box.getBoundingClientRect();
  const lines = [...box.querySelectorAll('[data-line]')];
  let from = bottom;
  lines.forEach((el, i) => {
    const at = el.getBoundingClientRect();
    if (at.top >= bottom || at.bottom <= edge) return;
    const next = lines[i + 1];
    if (el.hasAttribute('data-chord-row')) {
      if (!next || next.closest('section') !== el.closest('section') || next.querySelector('[data-chord]')) return;
      const words = rowsOf(next)[0];
      if (words && words.bottom - (words.bottom - words.top) * UNDER_LETTERS > bottom) from = Math.min(from, at.top);
      return;
    }
    const word = el.querySelector('.bw-chord-word')?.getBoundingClientRect().height;
    if (!word || at.bottom <= bottom) return;
    const chords = [...el.querySelectorAll('[data-chord]')].map((c) => c.getBoundingClientRect());
    const row = rowsOf(el).find((r) => r.top < bottom && r.bottom - word * UNDER_LETTERS > bottom);
    if (row && chords.some((c) => c.top < bottom && c.bottom > row.top + 1 && c.top < row.bottom - 1)) from = Math.min(from, row.top);
  });
  if (from >= bottom) return 0;
  if ([...box.querySelectorAll(PLAYED)].some((el) => { const r = el.getBoundingClientRect(); return r.bottom > from && r.top < bottom; })) return 0;
  // The song's title is pinned over the first lines. Most of what can be read is one row: it stays.
  const top = Math.max(edge, box.querySelector('[data-v2-title-row]')?.getBoundingClientRect().bottom ?? edge);
  return from <= top + (bottom - top) / 2 ? 0 : Math.ceil(bottom - from);
}
/**
 * Half folded, the page ends at the fold and the menu is right after it: the chords of a line were over the fold and
 * its words under the menu. Such a line waits, whole, for the page to move. Nothing changes place, and a finger there
 * still moves the page (a mask, not a clip: song-reading.css, and index.css for Live). `stage`: the song in Live.
 */
export function useWholeLines(body: React.RefObject<HTMLElement | null>, on: boolean, what: string, stage = false): void {
  React.useLayoutEffect(() => {
    const el = body.current;
    if (!on || !el) return;
    let was = 0;
    const put = (foot: number) => {
      if (foot === was) return;
      was = foot;
      el.toggleAttribute('data-half-line', foot > 0);
      if (foot) el.style.setProperty('--half-line', `${foot}px`);
      else el.style.removeProperty('--half-line');
    };
    const see = () => put(stage ? chordsAloneAtFoot(el) : halfLineAtFoot(el));
    // On stage all that is over the song too (its title, my notes): when that grows, the song is lower.
    const stop = watchSize([el, stage ? el.firstElementChild : el.querySelector('[data-slide]')], see);
    el.addEventListener('scroll', see, { passive: true });
    // The light moves with no scroll too (a hand has just moved the page): drawn together with it.
    const light = stage && typeof MutationObserver !== 'undefined' ? new MutationObserver(see) : null;
    light?.observe(el, { subtree: true, attributes: true, attributeFilter: ['data-follow-now', 'data-follow-row'] });
    return () => {
      stop();
      light?.disconnect();
      el.removeEventListener('scroll', see);
      put(0);
    };
  }, [body, on, what, stage]);
}

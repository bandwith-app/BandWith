import { songLineRefs } from '@/lib/personalNotes';
import { numbered } from './anchors';

/**
 * Where the words of a song are on screen, for whatever is laid over them: the
 * band's signs and a musician's pencil (ui/SongOver). The lines are the
 * reader's own (`data-line`, ui/LyricsViewer), the bars the chart's (`data-cell`).
 */

/** Where the page is scrolled, to put it back: lines measured without their room make it shorter for a moment, and at the end of a song it would jump. */
export function keepScroll(root: Element): () => void {
  const at: [Element, number][] = [];
  for (let e = root.parentElement; e; e = e.parentElement) if (e.scrollTop) at.push([e, e.scrollTop]);
  return () => at.forEach(([e, top]) => { if (e.scrollTop !== top) e.scrollTop = top; });
}

/** Not the line's words: its chords, and who sings it. */
const ASIDE = '.bw-chord, [data-singer], [data-chord-note]';

/** The words of a drawn line, without its chords. */
export function wordRanges(line: Element): Range[] {
  const w = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  const nodes: [Text, number][] = [];
  let all = '';
  while (w.nextNode()) {
    const n = w.currentNode as Text;
    if (n.parentElement!.closest(ASIDE)) continue;
    nodes.push([n, all.length]);
    all += n.data;
  }
  const at = (o: number, end = false): [Text, number] => {
    for (let i = nodes.length - 1; i >= 0; i--) if (end ? nodes[i][1] < o : nodes[i][1] <= o) return [nodes[i][0], o - nodes[i][1]];
    return [nodes[0][0], 0];
  };
  return [...all.matchAll(/\S+/g)].map((m) => {
    const r = document.createRange();
    r.setStart(...at(m.index!));
    r.setEnd(...at(m.index! + m[0].length, true));
    return r;
  });
}

/** Each with its place on screen (a word broken over two lines: its first piece). */
export function wordsOf(line: Element): DOMRect[] {
  return wordRanges(line).map((r) => {
    const rs = [...(r.getClientRects?.() ?? [])].filter((x) => x.width > 0);
    // Not drawn (a test, a page put away): at the line's own corner.
    const f = rs[0] ?? r.getBoundingClientRect?.() ?? line.getBoundingClientRect();
    const same = rs.filter((x) => Math.abs(x.bottom - f.bottom) < 6);
    return new DOMRect(f.left, f.top, Math.max(...same.map((x) => x.right), f.right) - f.left, f.height);
  });
}

/** The letters of these words, piece by piece, each on one row: a chord in the middle of a word is never among them. */
export function lettersOf(root: Element, lyrics: string, places: ReadonlySet<string>): Range[] {
  const out: Range[] = [];
  for (const l of songLineRefs(lyrics)) {
    const at = `${l.key}|${l.occ}|`;
    if (![...places].some((p) => p.startsWith(at))) continue;
    const e = root.querySelector(`[data-line="${l.section}:${l.index}"]`);
    if (!e) continue;
    wordRanges(e).forEach((r, i) => {
      if (!places.has(`${at}${i}`)) return;
      const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) {
        const n = w.currentNode as Text;
        if (!r.intersectsNode(n) || n.parentElement!.closest(ASIDE)) continue;
        const from = n === r.startContainer ? r.startOffset : 0;
        const to = n === r.endContainer ? r.endOffset : n.data.length;
        if (to <= from) continue;
        const piece = (a: number, z: number) => {
          const x = document.createRange();
          x.setStart(n, a);
          x.setEnd(n, z);
          return x;
        };
        const topOf = (x: Range) => x.getClientRects?.()[0]?.top ?? 0;
        const whole = piece(from, to);
        // A word too long for its row goes on in the next one.
        let a = from;
        if ((whole.getClientRects?.().length ?? 0) > 1)
          for (let k = from + 1; k < to; k++)
            if (Math.abs(topOf(piece(k, k + 1)) - topOf(piece(a, a + 1))) > 6) {
              out.push(piece(a, k));
              a = k;
            }
        out.push(a === from ? whole : piece(a, to));
      }
    });
  }
  return out;
}

export interface DrawnSpot {
  a: string;
  r: DOMRect;
}
/** Every word ("line|which|word", as hooks.ts) or, on a chart, every bar ("c|section:bar", with ":time" from the second). */
export function spotsOf(root: Element, lyrics: string): DrawnSpot[] {
  const cells = [...root.querySelectorAll<HTMLElement>('[data-cell]')];
  if (cells.length) {
    // The boxes made from the words' chords are not the bars of a chart: the day the song has one, nothing written on them lands on its bars.
    const nameOf = (e: HTMLElement) => (e.closest('[data-structure-section]') ? e.dataset.cell!.replace(/^\d+/, (s) => String(800 + Number(s))) : e.dataset.cell);
    const keys = numbered(cells.map((e) => `c|${nameOf(e)}`));
    return cells.map((e, i) => ({ a: keys[i], r: e.getBoundingClientRect() }));
  }
  const out: DrawnSpot[] = [];
  for (const l of songLineRefs(lyrics)) {
    const e = root.querySelector(`[data-line="${l.section}:${l.index}"]`);
    if (e) wordsOf(e).forEach((r, i) => out.push({ a: `${l.key}|${l.occ}|${i}`, r }));
  }
  return out;
}

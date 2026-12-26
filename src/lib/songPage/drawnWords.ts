import { songLineRefs } from '@/lib/personalNotes';
import { numbered } from './anchors';

/**
 * Where the words of a song are on screen, for whatever is laid over them: the
 * band's signs and a musician's pencil (ui/SongOver). The lines are the
 * reader's own (`data-line`, ui/LyricsViewer), the bars the chart's (`data-cell`).
 */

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

export interface DrawnSpot {
  a: string;
  r: DOMRect;
}
/** Every word ("line|which|word", as hooks.ts) or, on a chart, every bar ("c|section:bar", with ":time" from the second). */
export function spotsOf(root: Element, lyrics: string): DrawnSpot[] {
  const cells = [...root.querySelectorAll<HTMLElement>('[data-cell]')];
  if (cells.length) {
    const keys = numbered(cells.map((e) => `c|${e.dataset.cell}`));
    return cells.map((e, i) => ({ a: keys[i], r: e.getBoundingClientRect() }));
  }
  const out: DrawnSpot[] = [];
  for (const l of songLineRefs(lyrics)) {
    const e = root.querySelector(`[data-line="${l.section}:${l.index}"]`);
    if (e) wordsOf(e).forEach((r, i) => out.push({ a: `${l.key}|${l.occ}|${i}`, r }));
  }
  return out;
}

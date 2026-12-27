import type { PlotMarkBox, Rect } from '../lib/plotText';

const hit = (a: Rect, b: Rect) =>
  Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left) > 1 && Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top) > 1;

/**
 * On a full stage and a narrow phone some channel numbers have no free place (placePlotText gives them the least bad
 * one). Those are read under the drawing beside their code, "DI 18, 19": here, which ones. The DI boxes first, then the
 * longest; a monitor's mix always stays, for nothing else on the drawing says which one it is.
 */
export function crowdedNumbers(marks: PlotMarkBox[], badges: Record<string, Rect>): Set<string> {
  const out = new Set<string>();
  const solid = marks.filter((m) => m.kind !== 'riser');
  const mayGo = solid
    .filter((m) => badges[m.id] && (m.kind === 'player' || m.kind === 'di'))
    .sort((a, b) => Number(b.kind === 'di') - Number(a.kind === 'di') || (b.badge?.length ?? 0) - (a.badge?.length ?? 0));
  for (const m of mayGo) {
    const own = badges[m.id];
    if (solid.some((x) => x.id !== m.id && (hit(own, x.box) || (badges[x.id] && !out.has(x.id) && hit(own, badges[x.id]))))) out.add(m.id);
  }
  return out;
}

// Long rests in a row, each with its section's name: on one level, each over its own rest.
import { beforeAll, expect, it } from 'vitest';
import { renderWithRests, restWidths } from '../rests';
import { dress, link } from '@/lib/songPage/score';
import { play, rest, tabFile } from './tabFile';

type Lib = typeof import('opensheetmusicdisplay');
type Osmd = import('opensheetmusicdisplay').OpenSheetMusicDisplay;
let lib: Lib;
beforeAll(async () => {
  // A letter is 0.6 of its size, for the engraver's measure as for its drawing: 8 px at 10 pt.
  HTMLCanvasElement.prototype.getContext = (() => ({
    font: '',
    measureText(t: string) { const [, size, unit] = /([\d.]+)(px|pt)/.exec(this.font) ?? ['', '10', 'pt']; return { width: t.length * 0.6 * Number(size) * (unit === 'pt' ? 4 / 3 : 1) }; },
  })) as never;
  (SVGElement.prototype as unknown as { getBBox: () => object }).getBBox = function (this: SVGElement) { return { x: 0, y: 0, width: (this.textContent ?? '').length * 8, height: 12 }; };
  lib = await import('opensheetmusicdisplay');
});

const NAMES = ['Verse 1', 'Pre-Chorus 1', 'Chorus 1', 'Verse 2', 'Pre-Chorus 2', 'Chorus 2', 'Bridge', 'Solo', 'Chorus 3', 'Outro'];
const FILE = tabFile([play('x 0 2 2 1 0'), ...NAMES.flatMap((n, i) => rest(i % 3 === 1 ? 4 : 8, n)), play('x 0 2 2 1 0')]);

async function drawn(width: number, render: (o: Osmd) => void, file = FILE) {
  const page = document.createElement('div');
  Object.defineProperty(page, 'clientWidth', { value: width });
  Object.defineProperty(page, 'offsetWidth', { value: width });
  document.body.append(page);
  const o = new lib.OpenSheetMusicDisplay(page, { backend: 'svg', autoResize: false, drawingParameters: 'compact', autoGenerateMultipleRestMeasuresFromRestMeasures: true });
  await o.load(file);
  o.updateGraphic();
  render(o);
  /** Each name: its line, where it starts and ends, how far it was pushed up, and its rest. */
  const names = o.GraphicSheet.MeasureList.flatMap(([m]) => {
    if (!m || !((m.parentSourceMeasure.multipleRestMeasures ?? 0) > 1)) return [];
    const mark = (m as unknown as { getVFStave: () => { getModifiers: () => { getCategory: () => string; section: string; minBottomY?: number; x: number }[]; x: number } }).getVFStave().getModifiers().find((x) => x.getCategory() === 'stavesection');
    const at = m.PositionAndShape;
    return mark ? [{ name: mark.section, line: at.AbsolutePosition.y, left: at.AbsolutePosition.x, right: at.AbsolutePosition.x + at.Size.width, up: mark.minBottomY ?? 0 }] : [];
  });
  /** The names' frames as they are on the page. */
  const frames = [...page.querySelectorAll('.vf-stavesection rect')].map((r) => { const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((k) => Number(r.getAttribute(k))); return { left: x, top: y, right: x + w, bottom: y + h }; });
  return { o, names, frames };
}
/** A name in its frame, with the air around it. */
const NAME = 20;
const steps = (names: { line: number; up: number }[]) => Math.max(...names.map((n) => Math.max(...names.filter((m) => m.line === n.line).map((m) => m.up)) - Math.min(...names.filter((m) => m.line === n.line).map((m) => m.up))));

it('goes up like stairs when the engraver is left alone', async () => {
  const { names } = await drawn(1200, (o) => o.render());
  expect(names.map((n) => n.name)).toEqual(NAMES);
  expect(steps(names)).toBeGreaterThan(NAME);
});
it.each([360, 768, 1200])('on a page %i wide: one level, and each rest as wide as its name', async (width) => {
  const { o, names } = await drawn(width, renderWithRests);
  expect(names.map((n) => n.name)).toEqual(NAMES);
  expect(steps(names)).toBeLessThan(0.01);
  const widths = [...restWidths(o).values()];
  names.forEach((n, i) => expect(n.right - n.left, n.name).toBeGreaterThanOrEqual(widths[i] - 0.01));
  expect(widths[1]).toBeGreaterThan(widths[7]);
  // The engraver's own rule is back for whoever draws next.
  expect(o.EngravingRules.MultipleRestMeasureDefaultWidth).toBe(4);
});
it('on the song’s page, where the names are the app’s own: the room it keeps for them counts', async () => {
  const page = dress(FILE, link(FILE, null, 0)!, 'P1', { full: false, signs: true, room: (px) => 'm'.repeat(Math.round(px / 18)) })!;
  const { o } = await drawn(800, renderWithRests, page.xml);
  const widths = [...restWidths(o).values()];
  expect(widths).toHaveLength(NAMES.length);
  expect(widths[1]).toBeGreaterThan(widths[7]);
  const rests = o.GraphicSheet.MeasureList.flatMap(([m]) => (m && (m.parentSourceMeasure.multipleRestMeasures ?? 0) > 1 ? [m.PositionAndShape.Size.width] : []));
  rests.forEach((w, i) => expect(w, NAMES[i]).toBeGreaterThanOrEqual(widths[i] - 0.01));
});
it('rests with no names over them are drawn as before', async () => {
  const { o } = await drawn(800, renderWithRests, FILE.replace(/<direction .*?<\/direction>/g, ''));
  expect(restWidths(o).size).toBe(0);
});

const longs = (o: Osmd) => o.GraphicSheet.MeasureList.flatMap(([m]) => (m && (m.parentSourceMeasure.multipleRestMeasures ?? 0) > 1 ? [m] : []));
it('a name alone on the first line is all on the page, over its count', async () => {
  for (const width of [330, 345, 360]) for (const name of ['Verse 1', 'Pre-Chorus 1', 'A', 'WWWWMMMM 1']) {
    const { o, frames } = await drawn(width, renderWithRests, tabFile([...rest(6, name), play('x 0 2 2 1 0'), ...rest(4, name)]));
    const rests = longs(o);
    expect(frames).toHaveLength(2);
    frames.forEach((f, i) => {
      expect(f.top, `${name} at ${width}`).toBeGreaterThanOrEqual(1);
      // The count stands about two lines over the staff, in the middle of the bar.
      const staff = (rests[i] as unknown as { getVFStave: () => { getYForLine: (n: number) => number } }).getVFStave().getYForLine(0);
      expect(f.bottom, `${name} at ${width}`).toBeLessThanOrEqual(staff - 23);
    });
  }
});
it('the name of a one-bar rest at the end of a line stays on the page', async () => {
  const split = (n: number, name: string) => tabFile([...Array.from({ length: n }, () => play('x 0 2 2 1 0', 'x 0 2 2 1 0')), ...rest(4, 'Verse 1'), ...rest(1, name), play('x 0 2 2 1 0'), ...rest(4, 'Outro')]);
  for (let width = 330; width <= 800; width += 30) for (const n of [0, 1, 2]) {
    const { frames } = await drawn(width, renderWithRests, split(n, 'The Long Bridge'));
    frames.forEach((f, i) => {
      expect(f.right, `${width}, ${n}`).toBeLessThanOrEqual(width);
      frames.slice(i + 1).forEach((g) => expect(f.right <= g.left || g.right <= f.left || f.bottom <= g.top || g.bottom <= f.top, `${width}, ${n}: names apart`).toBe(true));
    });
  }
}, 30_000);

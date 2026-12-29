/**
 * A rest of several bars as wide as the name over it. The engraver gives every long rest the same few units, so on a
 * part that waits through half the song the sections' names met, and each was pushed over the one before, like stairs.
 */
type Osmd = import('opensheetmusicdisplay').OpenSheetMusicDisplay;
type Rules = Osmd['EngravingRules'];

/** The width it gives them all, in its units. */
const PLAIN = 4;
/** Air between a name and the next bar's. */
const AIR = 1.2;
/** What stands before a section's name in its bar. */
const BEFORE = 1;
/** Pixels to the engraver's unit. */
const PX = 10;

const widthOf = (rules: Rules, text: string) =>
  Math.max(...text.split('\n').map((line) => rules.TextMeasurer.computeTextWidthToHeightRatio(line, 0, 0)));

let pen: CanvasRenderingContext2D | null | undefined;
/** A section's name in its frame, in the letters it is drawn with: the engraver's own measure is of narrower ones. */
function frameOf(rules: Rules, name: string): number {
  pen ??= document.createElement('canvas').getContext('2d');
  if (!pen) return widthOf(rules, name) * (4 / 3) + 0.6;
  pen.font = `bold ${rules.RehearsalMarkFontSize}pt ${rules.VexFlowTextFontFamily || 'sans-serif'}`;
  return Math.max(18, pen.measureText(name).width + 6) / PX;
}

/** How wide each long rest is asked to be, by its measure: only the ones with something over them. */
export function restWidths(osmd: Osmd): Map<number, number> {
  const rules = osmd.EngravingRules;
  const out = new Map<number, number>();
  osmd.Sheet.SourceMeasures.forEach((m, i) => {
    if (!((m.multipleRestMeasures ?? 0) > 1)) return;
    const name = m.rehearsalExpression?.label;
    const words = m.StaffLinkedExpressions.flatMap((staff) => staff.flatMap((e) => e.UnknownList.map((u) => u.Label)));
    const need = Math.max(
      name ? frameOf(rules, name) + BEFORE : 0,
      ...words.map((w) => widthOf(rules, w) * rules.UnknownTextHeight),
    );
    if (need) out.set(i, need + AIR);
  });
  return out;
}

type Mark = { getCategory: () => string; section: string; x: number; minBottomY?: number; shift_y: number; font: { size: number } };
type Stave = { x: number; getYForTopText: (line: number) => number; getYForLine: (line: number) => number; getModifiers: () => Mark[]; getModifierXShift: (i: number) => number };
type Measure = NonNullable<Osmd['GraphicSheet']['MeasureList'][number][number]>;
type Line = Measure['ParentStaffLine'];
/** A name's frame: how high it is, the air over what is there, and how far over the staff a rest's stands, clear of the count. */
const FRAME = { height: 1.7, air: 0.5, rest: -1.665 };
/** Where the engraver draws a name with nothing under it (its StaveSection.draw): over a tab, whose lines are wider apart, higher than over notes. */
const plainBottom = (stave: Stave, { font, shift_y }: Mark) => (stave.getYForTopText(3) + 19 + 0.135 * font.size + shift_y - stave.getYForLine(0)) / PX;
/** A name on its line, in units: where it stands, and the lowest its frame may come. */
interface Name { mark: Mark; by: number; left: number; right: number; kind: 'long' | 'rest' | 'notes'; plain: number; bottom: number }

const touch = (a: Name, b: Name, air: number) => a.left < b.right + air && b.left < a.right + air && Math.abs(a.bottom - b.bottom) < FRAME.height + air;

const isLong = (m: Measure) => (m.parentSourceMeasure?.multipleRestMeasures ?? 0) > 1;
const isRest = (m: Measure) => m.staffEntries.every((e) => e.graphicalVoiceEntries.every((v) => v.notes.every((n) => n.sourceNote.isRest())));

/**
 * The names of a line, one over a rest among them: inside the line, clear of the bars' counts, the long rests' on one level,
 * none over another, and with room kept for them over the staff. The engraver guesses how wide a name is, and keeps no
 * room for one it thinks meets nothing. `before`: what stands over each line, the names aside.
 */
function level(osmd: Osmd, before: Map<Line, number[]>): void {
  const rules = osmd.EngravingRules;
  const lines = new Map<Line, Name[]>();
  for (const m of osmd.GraphicSheet.MeasureList.flat()) {
    const line = m?.ParentStaffLine;
    const stave = (m as unknown as { getVFStave?: () => Stave } | undefined)?.getVFStave?.();
    const mark = stave?.getModifiers().find((x) => x.getCategory() === 'stavesection');
    if (!line || !stave || !mark) continue;
    const kind = isLong(m) ? 'long' : isRest(m) ? 'rest' : 'notes';
    const start = m.PositionAndShape.AbsolutePosition.x;
    const from = line.PositionAndShape.AbsolutePosition.x;
    const wide = frameOf(rules, mark.section);
    const at = start + (stave.getModifierXShift(0) + mark.x - stave.x) / PX;
    const left = Math.max(Math.min(at, from), Math.min(at, from + line.PositionAndShape.Size.width - wide));
    const right = left + wide;
    // What it stands over: what is under the frame, and a long rest's count, wherever it is.
    const [a, z] = kind === 'long' ? [Math.min(left, start), Math.max(right, start + m.PositionAndShape.Size.width)] : [left, right];
    const sky = Math.min(0, ...(before.get(line) ?? []).slice(Math.max(0, Math.floor(a * rules.SamplingUnit)), Math.ceil(z * rules.SamplingUnit) + 1));
    // Moved back, it may stand over the clef and the key, which the engraver doesn't count: as high as a rest's.
    const plain = plainBottom(stave, mark);
    const bottom = Math.min(plain, kind === 'notes' && left === at ? 0 : FRAME.rest, sky < 0 ? sky - FRAME.air : 0);
    lines.set(line, [...(lines.get(line) ?? []), { mark, by: left - at, left, right, kind, plain, bottom }]);
  }
  const first = osmd.GraphicSheet.MeasureList.flat().find((m) => m?.ParentStaffLine)?.ParentStaffLine;
  lines.forEach((names, line) => {
    const sky = line.SkyBottomLineCalculator;
    const keep = (n: Name) => sky.updateSkyLineInRange(n.left, n.right, n.bottom - FRAME.height);
    // Over bars of notes alone the engraver's own places stay, unless a name leaves the page, or lies on another or on what is under it.
    const placed = names.map((n) => ({ ...n, bottom: Math.min(n.plain, (n.mark.minBottomY ?? 0) / PX) }));
    if (names.every((n, i) => n.kind === 'notes' && !n.by && n.bottom + FRAME.air > placed[i].bottom - 0.01) && !placed.some((n, i) => placed.slice(i + 1).some((o) => touch(n, o, 0)))) {
      // The first line's are cut at the top of the page when nothing else there is as high.
      if (line === first) placed.forEach(keep);
      return;
    }
    const longs = names.filter((n) => n.kind === 'long');
    const others = names.filter((n) => n.kind !== 'long');
    const top = Math.min(...longs.map((n) => n.bottom));
    const put: Name[] = [];
    // One at a time, the long rests' first: each as low as it may stand, over every name it would touch. It only goes up, so it ends.
    for (const n of [...longs, ...others]) {
      if (n.kind === 'long') n.bottom = top;
      const under = () => put.find((o) => touch(n, o, 0.1));
      for (let o = under(); o; o = under()) n.bottom = o.bottom - FRAME.height - FRAME.air;
      put.push(n);
    }
    // The room the engraver kept for where it had them goes.
    before.get(line)?.forEach((y, i) => { sky.SkyLine[i] = y; });
    for (const n of put) {
      n.mark.x += n.by * PX;
      n.mark.minBottomY = n.bottom * PX;
      keep(n);
    }
  });
}

/** Draws with each long rest as wide as its name. The engraver asks for one width for all: it is told the one of the bar in hand. */
export function renderWithRests(osmd: Osmd): void {
  const rules = osmd.EngravingRules;
  const widths = restWidths(osmd);
  let now = PLAIN;
  osmd.GraphicSheet.MeasureList.forEach((staves, i) => {
    for (const m of staves) {
      if (!m || !isLong(m)) continue;
      // Asked of every bar right before its width.
      const { resetLayout } = Object.getPrototypeOf(m) as { resetLayout: () => void };
      m.resetLayout = () => {
        now = Math.max(PLAIN, widths.get(i) ?? 0);
        resetLayout.call(m);
      };
    }
  });
  Object.defineProperty(rules, 'MultipleRestMeasureDefaultWidth', { configurable: true, enumerable: true, get: () => now, set: () => {} });
  // Between placing the names and placing the lines.
  const maker = osmd.GraphicSheet.GetCalculator as unknown as { calculateRehearsalMarks: () => void };
  const { calculateRehearsalMarks } = maker;
  maker.calculateRehearsalMarks = () => {
    const before = new Map<Line, number[]>();
    for (const m of osmd.GraphicSheet.MeasureList.flat()) if (m?.ParentStaffLine && !before.has(m.ParentStaffLine)) before.set(m.ParentStaffLine, [...m.ParentStaffLine.SkyBottomLineCalculator.SkyLine]);
    calculateRehearsalMarks.call(maker);
    level(osmd, before);
  };
  try {
    osmd.render();
  } finally {
    delete (maker as Partial<typeof maker>).calculateRehearsalMarks;
    Object.defineProperty(rules, 'MultipleRestMeasureDefaultWidth', { configurable: true, enumerable: true, writable: true, value: PLAIN });
  }
}

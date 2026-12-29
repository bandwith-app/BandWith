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

type Mark = { getCategory: () => string; section: string; x: number; minBottomY?: number };
type Stave = { x: number; getModifiers: () => Mark[]; getModifierXShift: (i: number) => number };
type Measure = NonNullable<Osmd['GraphicSheet']['MeasureList'][number][number]>;
type Line = Measure['ParentStaffLine'];
/** A name's frame: how high it is, how far over the staff it stands with nothing under it, and the air over what is there. */
const FRAME = { height: 1.7, free: -1.665, air: 0.5 };
/** A name over a rest: where it stands on its line, in units, and the lowest its frame may come. */
interface Name { m: Measure; mark: Mark; left: number; right: number; long: boolean; bottom: number }

const isLong = (m: Measure) => (m.parentSourceMeasure?.multipleRestMeasures ?? 0) > 1;
const isRest = (m: Measure) => m.staffEntries.every((e) => e.graphicalVoiceEntries.every((v) => v.notes.every((n) => n.sourceNote.isRest())));

/**
 * The names over a line's rests: inside the line, clear of the bars' counts, the long ones on one level, and with room
 * kept for them over the staff. The engraver guesses how wide a name is, and keeps no room for one it thinks meets nothing.
 */
function level(osmd: Osmd, before: Map<Line, number[]>): void {
  const rules = osmd.EngravingRules;
  const lines = new Map<Line, Name[]>();
  for (const staves of osmd.GraphicSheet.MeasureList) {
    for (const m of staves) {
      const line = m?.ParentStaffLine;
      const stave = (m as unknown as { getVFStave?: () => Stave } | undefined)?.getVFStave?.();
      const mark = stave?.getModifiers().find((x) => x.getCategory() === 'stavesection');
      if (!line || !stave || !mark || !(isLong(m) || isRest(m))) continue;
      const start = m.PositionAndShape.AbsolutePosition.x;
      const wide = frameOf(rules, mark.section);
      let left = start + (stave.getModifierXShift(0) + mark.x - stave.x) / PX;
      const end = line.PositionAndShape.AbsolutePosition.x + line.PositionAndShape.Size.width;
      const over = Math.min(left + wide - end, left - line.PositionAndShape.AbsolutePosition.x);
      if (over > 0) {
        mark.x -= over * PX;
        left -= over;
      }
      const long = isLong(m);
      // What it stands over, the names aside: under the frame, and a long rest's count, wherever it is.
      const from = long ? Math.min(left, start) : left;
      const to = long ? Math.max(left + wide, start + m.PositionAndShape.Size.width) : left + wide;
      const sky = (before.get(line) ?? []).slice(Math.max(0, Math.floor(from * rules.SamplingUnit)), Math.ceil(to * rules.SamplingUnit) + 1);
      const bottom = Math.min(FRAME.free, Math.min(0, ...sky) - FRAME.air);
      lines.set(line, [...(lines.get(line) ?? []), { m, mark, left, right: left + wide, long, bottom }]);
    }
  }
  lines.forEach((names, line) => {
    const top = Math.min(...names.filter((n) => n.long).map((n) => n.bottom));
    for (const n of names) if (n.long) n.bottom = top;
    // One bar's name moved into the line may meet the name before it: over it.
    for (const n of names) if (!n.long) for (const o of names) if (o !== n && o.left < n.right && n.left < o.right && Math.abs(o.bottom - n.bottom) < FRAME.height) n.bottom = o.bottom - FRAME.height - FRAME.air;
    for (const n of names) {
      n.mark.minBottomY = n.bottom * PX;
      line.SkyBottomLineCalculator.updateSkyLineInRange(n.left, n.right, n.bottom - FRAME.height);
    }
  });
}

/** Draws with each long rest as wide as its name. The engraver asks for one width for all: it is told the one of the bar in hand. */
export function renderWithRests(osmd: Osmd): void {
  const rules = osmd.EngravingRules;
  const widths = restWidths(osmd);
  if (!widths.size) return osmd.render();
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

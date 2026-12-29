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
/** A section's name in its frame, 10 pt bold: the size of a letter in units, and what stands before and inside it. */
const FRAMED = { letter: 4 / 3, before: 1, inside: 0.6 };

const widthOf = (rules: Rules, text: string, bold: boolean) =>
  // 0: the family is the page's own (defaultFontFamily). 1: bold.
  Math.max(...text.split('\n').map((line) => rules.TextMeasurer.computeTextWidthToHeightRatio(line, 0, bold ? 1 : 0)));

/** How wide each long rest is asked to be, by its measure: only the ones with something over them. */
export function restWidths(osmd: Osmd): Map<number, number> {
  const rules = osmd.EngravingRules;
  const out = new Map<number, number>();
  osmd.Sheet.SourceMeasures.forEach((m, i) => {
    if (!((m.multipleRestMeasures ?? 0) > 1)) return;
    const name = m.rehearsalExpression?.label;
    const words = m.StaffLinkedExpressions.flatMap((staff) => staff.flatMap((e) => e.UnknownList.map((u) => u.Label)));
    const need = Math.max(
      name ? widthOf(rules, name, true) * FRAMED.letter + FRAMED.before + FRAMED.inside : 0,
      ...words.map((w) => widthOf(rules, w, false) * rules.UnknownTextHeight),
    );
    if (need) out.set(i, need + AIR);
  });
  return out;
}

type Mark = { getCategory: () => string; minBottomY?: number };
type Measure = NonNullable<Osmd['GraphicSheet']['MeasureList'][number][number]>;
const markOf = (m: Measure) => (m as unknown as { getVFStave?: () => { getModifiers: () => Mark[] } }).getVFStave?.().getModifiers().find((x) => x.getCategory() === 'stavesection');
/** Pixels to the engraver's unit, and the room a name takes over the staff. */
const PX = 10;

/** The names over the long rests of a line, on the level of the highest: each was put just over what it met, its count or not. */
function level(osmd: Osmd): void {
  const lines = new Map<unknown, { m: Measure; mark: Mark }[]>();
  for (const staves of osmd.GraphicSheet.MeasureList) {
    for (const m of staves) {
      if (!m || !((m.parentSourceMeasure?.multipleRestMeasures ?? 0) > 1)) continue;
      const mark = markOf(m);
      if (mark && m.ParentStaffLine) lines.set(m.ParentStaffLine, [...(lines.get(m.ParentStaffLine) ?? []), { m, mark }]);
    }
  }
  lines.forEach((names) => {
    const top = Math.min(...names.map((n) => n.mark.minBottomY ?? 0));
    for (const { m, mark } of names) {
      const by = (mark.minBottomY ?? 0) - top;
      if (!by) continue;
      mark.minBottomY = top;
      // The line above keeps clear of where it is now.
      const from = m.PositionAndShape.AbsolutePosition.x;
      const sky = m.ParentStaffLine.SkyBottomLineCalculator;
      const to = from + m.PositionAndShape.Size.width;
      sky.updateSkyLineInRange(from, to, sky.getSkyLineMinInRange(from, to) - by / PX);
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
      if (!m || !((m.parentSourceMeasure?.multipleRestMeasures ?? 0) > 1)) continue;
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
    calculateRehearsalMarks.call(maker);
    level(osmd);
  };
  try {
    osmd.render();
  } finally {
    delete (maker as Partial<typeof maker>).calculateRehearsalMarks;
    Object.defineProperty(rules, 'MultipleRestMeasureDefaultWidth', { configurable: true, enumerable: true, writable: true, value: PLAIN });
  }
}

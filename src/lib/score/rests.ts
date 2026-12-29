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
  try {
    osmd.render();
  } finally {
    Object.defineProperty(rules, 'MultipleRestMeasureDefaultWidth', { configurable: true, enumerable: true, writable: true, value: PLAIN });
  }
}

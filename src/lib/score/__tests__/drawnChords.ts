import { namedChords, teachChords } from '../labels';

/** The chords a score's engraver writes over the notes, as text: its own reading of the file, nothing drawn. */
export async function drawnChords(xml: string, ready = namedChords): Promise<string[]> {
  // Words under the notes are measured on a canvas, which the test page has not.
  HTMLCanvasElement.prototype.getContext = (() => ({ font: '', measureText: (t: string) => ({ width: t.length * 8 }) })) as never;
  const lib = await import('opensheetmusicdisplay');
  const o = new lib.OpenSheetMusicDisplay(document.createElement('div'), { backend: 'svg', autoResize: false, defaultFontFamily: 'Geist' });
  const text = ready(xml);
  teachChords(lib, o.EngravingRules);
  await o.load(text);
  return o.Sheet.SourceMeasures.flatMap((m) =>
    m.VerticalSourceStaffEntryContainers.flatMap((c) =>
      c.StaffEntries.flatMap((e) => (e?.ChordContainers ?? []).map((ch) => lib.ChordSymbolContainer.calculateChordText(ch, 0, 0 as never))),
    ),
  );
}

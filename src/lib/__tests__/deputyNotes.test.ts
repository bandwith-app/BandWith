// b8 12-20 #280: new notes for a gig ("Wear all black") reach a sub without an
// account on their link. 298's bw_deputy_request_extras gives the notes to a
// sub who said yes or "not sure yet"; /deputy.html shows them in a card.
import { describe, it, expect } from 'vitest';
import { accidentalNodes } from '../accidentalNodes';
import { DEPUTY_STRINGS } from '../../deputy/strings';
import page from '../../deputy.ts?raw';
import html from '../../../deputy.html?raw';

describe("the sub's reply page shows the band's notes", () => {
  it('has a title for them in every language of the page', () => {
    expect(DEPUTY_STRINGS.en.notesTitle).toBe('Notes from the band');
    for (const lang of ['it', 'es', 'fr', 'de', 'pt'] as const) {
      expect(DEPUTY_STRINGS[lang].notesTitle, lang).toBeTruthy();
      expect(DEPUTY_STRINGS[lang].notesTitle, lang).not.toBe(DEPUTY_STRINGS.en.notesTitle);
    }
  });

  it('shows them to a sub who said yes or maybe, as text, with their line breaks', () => {
    expect(page).toMatch(/if \(v\.status === 'available' \|\| v\.status === 'maybe'\) \{\s+const rows = subForBandRows\(v\.for_band, bandWords\(lang\), hhmm\);\s+const notes = v\.notes\?\.trim\(\) \?\? '';\s+if \(rows\.length > 0 \|\| notes\) app\.append\(notesCard\(rows, notes\)\);/);
    // Text, never HTML: accidentalNodes gives text nodes, and the app's own drawing for ♭ and ♯.
    expect(page).toMatch(/notes \? h\('p', \{ class: rows\.length > 0 \? 'notes after' : 'notes' \}, \.\.\.accidentalNodes\(notes\)\) : null/);
    expect(accidentalNodes('<b>Black</b> shirts').map((n) => n.nodeType)).toEqual([Node.TEXT_NODE]);
    expect(page).not.toMatch(/innerHTML\s*=\s*[^;]*notes/);
    expect(html).toMatch(/\.notes \{ white-space: pre-line;/);
  });
});

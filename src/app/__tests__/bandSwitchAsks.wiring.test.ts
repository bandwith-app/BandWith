/**
 * Changing band closes the gig open beside Home (two columns), with what was typed in it: every way
 * the person changes band asks first. AuthenticatedApp is too big to mount here; the switch itself
 * is tested in the browser (e2e/specs/switch-band-unsaved.spec.ts).
 */
import { describe, expect, it } from 'vitest';
import app from '@/app/AuthenticatedApp.tsx?raw';

describe('a band switch over something typed', () => {
  it('the band list, a new band, something of another band and an invitation accepted all ask first', () => {
    expect(app).toMatch(/onSelectBand=\{\(band\) => runGuarded\(\(\) => setSelectedBand\(band\)\)\}/);
    expect(app).toMatch(/runGuarded\(\(\) => \{ selectBand\(switchTo\); create\(\); \}\)/);
    expect(app).toMatch(/refreshBands\(\)\s*(?:\/\/[^\n]*\s*)?\.then\(\(\) => toBand\(bandId, \(\) => \{ void selectBand\(bandId\); \}\)\)/);
    expect(app).toMatch(/onBandCreated=\{\(id\) => toBand\(id, \(\) => \{ selectBand\(id\); \}\)\}/);
    expect(app).toMatch(/toBand\(band\.id, \(\) => \{ selectBand\(band\.id\); resolve\(choice\); \}, \(\) => resolve\('cancel'\)\)/);
  });

  it('only when it closes the open gig: not over that band\'s own gig, nor over a personal gig being typed', () => {
    expect(app).toMatch(/if \(openGigBandRef\.current && openGigBandRef\.current !== bandId\) runGuarded\(go, stay\);\s*else go\(\);/);
    expect(app).toMatch(/openGigBandRef\.current = openEventLayer\?\.band_id \?\? null;/);
  });
});

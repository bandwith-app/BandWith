// Dec 26, the owner's rule: no section weaker than the best ones. Small parts of Quotes & Money.
import { describe, expect, it } from 'vitest';
import wizard from '../QuoteCreationWizard.tsx?raw';
import desk from '../../duo/modes/QuoteDeskMode.tsx?raw';
import detail from '../QuoteDetailModal.tsx?raw';
import contracts from '../../../views/ContractsView.tsx?raw';

describe('Quotes & Money as the best sections', () => {
  it('its lists are the shared one with our arrow, never drawn by hand', () => {
    expect(wizard).not.toMatch(/<select\b/);
    expect(wizard).toMatch(/<SelectPill/);
  });

  it('nothing to touch under 44 px on the quote desk', () => {
    expect(desk).not.toMatch(/\bh-(8|9|10) px/);
  });

  it('··· opens the Options sheet on a quote and on a contract, as on a gig', () => {
    for (const src of [detail, contracts]) {
      expect(src).not.toMatch(/AnchoredMenu/);
      expect(src).toMatch(/<OptionsSheet/);
    }
  });
});

// Dec 26, the owner's rule: no section weaker than the best ones. Small parts of Quotes & Money.
import { describe, expect, it } from 'vitest';
import wizard from '../QuoteCreationWizard.tsx?raw';
import desk from '../../duo/modes/QuoteDeskMode.tsx?raw';
import detail from '../QuoteDetailModal.tsx?raw';
import contracts from '../../../views/ContractsView.tsx?raw';

const files = import.meta.glob(['../*.tsx', '../../money/*.tsx', '../../event/StatementSheet.tsx', '../../../views/AnalyticsView.tsx', '../../contracts/ContractGigPicker.tsx'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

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

  it('no page and no sheet of its own black: the page decides, the content follows', () => {
    for (const [name, src] of Object.entries(files)) {
      // The one bar with the next step stays dark, as on the gig's page.
      const own = src.replace(/className="bw-ed-primary-bar[^"]*"/g, '');
      expect(own, name).not.toMatch(/className="(?:[^"]* )?dark[ "]/);
      expect(own, name).not.toMatch(/variant="white"/);
    }
  });

  it('what is loading stands in rows, never a word or a spinner on an empty page', () => {
    for (const [name, src] of Object.entries(files)) {
      expect(src, name).not.toMatch(/\{t\('Loading…'\)\}<\/p>/);
      expect(src, name).not.toMatch(/py-(16|20)">\s*<Loader2/);
    }
  });
});

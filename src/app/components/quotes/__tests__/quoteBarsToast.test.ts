import { describe, expect, it } from 'vitest';
import detail from '../QuoteDetailModal.tsx?raw';
import wizard from '../QuoteCreationWizard.tsx?raw';
import contracts from '../../../views/ContractsView.tsx?raw';

// Dec 26: on the Duo closed the green "Quote accepted" lay over the button under it. A page with
// its buttons at the bottom tells the app's messages how much room to leave (hooks/useToastClear).
describe('the app’s messages above the buttons at the bottom', () => {
  it('on a quote, in the quote’s form, in Contracts', () => {
    expect(detail).toMatch(/clearOfBar\(el\)/);
    expect(detail).toMatch(/ref=\{barRef\}/);
    expect(wizard.match(/ref=\{footRef\}/g)).toHaveLength(2);
    expect(contracts).toMatch(/ref=\{listBar\} className="bw-sticky-cta/);
    expect(contracts).toMatch(/ref=\{pageBar\} className="bw-sticky-cta/);
  });
});

/** A contract already sent is never told "before you send": the card's note says what to do with it. */
import { describe, expect, it } from 'vitest';
import { textStaleWords } from '../ContractGets';

describe('the words for a text that is behind', () => {
  const all = [['paid'], ['otherFee', '$900'], ['otherDate', 'Jan 5, 2099']] as const;
  it('never sent: change it before you send', () => {
    for (const [what, value] of all) expect(textStaleWords(what, value ?? '', false)).toContain('before you send');
  });
  it('sent: what the text says, and nothing about sending', () => {
    for (const [what, value] of all) {
      const words = textStaleWords(what, value ?? '', true);
      expect(words).not.toMatch(/before you send/);
      expect(words).toContain(what === 'paid' ? 'still says money is due' : value!);
    }
  });
});

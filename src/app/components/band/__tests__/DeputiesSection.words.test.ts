import { describe, expect, it } from 'vitest';
import source from '../DeputiesSection.tsx?raw';

// German, Members: "Wer vertritt wen" said GUITAR while the same people read Gitarre above.
describe('who covers what: the instruments in the words of the app', () => {
  it('never prints the stored English name', () => {
    expect(source).toContain('{instrumentText(row.label)}</span>');
    expect(source).toContain('instrument: instrumentText(row.label)');
    expect(source).not.toMatch(/>\{row\.label\}</);
  });
});

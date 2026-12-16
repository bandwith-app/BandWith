/** Audit 12-15 C-16: notification settings showed "Couldn't save push setting: TypeError: Failed to fetch". */
import { describe, it, expect } from 'vitest';
import { saveErrorText } from '../saveErrorText';

const t = (s: string) => s;

describe('a setting that did not save', () => {
  it('offline says so, in plain words', () => {
    expect(saveErrorText(false, t)).toBe('Couldn’t save: you’re offline. Try again when you’re back online.');
  });
  it('online asks to try again, without the raw error', () => {
    expect(saveErrorText(true, t)).toBe('Couldn’t save this setting. Try again.');
  });
});

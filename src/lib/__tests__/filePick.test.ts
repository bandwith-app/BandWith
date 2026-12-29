/**
 * Eleventh walk N1: on iPhone and iPad every recording was greyed out in the chat's and the click track's file
 * picker ("audio/*" offers only videos there). Android drops an extension it has no type for.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ platform: 'web' }));
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => h.platform, isNativePlatform: () => h.platform !== 'web' } }));

import { looksLikeText, onApple, pickerAccept } from '@/lib/filePick';
import { CHAT_FILE_ACCEPT } from '@/lib/chatFiles';

const MUSICXML = '.musicxml,.mxl,.xml';
const phones = ['ios', 'android'] as const;

describe('what a file picker offers', () => {
  beforeEach(() => {
    h.platform = 'web';
    vi.unstubAllGlobals();
  });

  it.each(phones)('%s: the chat and the click track name their recordings', (platform) => {
    h.platform = platform;
    for (const accept of [CHAT_FILE_ACCEPT, 'audio/*']) {
      const got = pickerAccept(accept)!.split(',');
      for (const e of ['.m4a', '.mp3', '.wav', '.aac', '.flac']) expect(got).toContain(e);
    }
  });

  it.each(phones)('%s: a type the phone may not know offers every file', (platform) => {
    h.platform = platform;
    for (const accept of [MUSICXML, '.mid,.midi,audio/midi', '.cho,.txt', '.csv,.tsv,.txt']) expect(pickerAccept(accept)).toBeUndefined();
  });

  it('an iPhone or iPad browser is a phone too', () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 });
    expect(onApple()).toBe(true);
    expect(pickerAccept(MUSICXML)).toBeUndefined();
  });

  it('a computer keeps the list', () => {
    expect(pickerAccept(MUSICXML)).toBe(MUSICXML);
    expect(pickerAccept('application/pdf,image/*')).toBe('application/pdf,image/*');
  });

  it('what is inside says whether a file is words, whatever its name', () => {
    expect(looksLikeText('Superstition - Stevie Wonder\r\nSeptember\t A\n')).toBe(true);
    for (const other of ['%PDF-1.4 ...', 'PK\x03\x04word', '\x89PNG\r\n\x1a\n\x00\x00', 'ID3\x03\x00']) expect(looksLikeText(other)).toBe(false);
  });

  it('every file input of the app asks the one helper', () => {
    const files = import.meta.glob(['../../**/*.tsx', '!../../**/__tests__/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    expect(Object.keys(files).length).toBeGreaterThan(100);
    const own = Object.entries(files).flatMap(([f, text]) =>
      text
        .split('\n')
        .filter((line) => /(\saccept=|\.accept = )/.test(line) && !/pickerAccept\(|songFileAccept\(\)/.test(line))
        .map((line) => `${f}: ${line.trim().slice(0, 90)}`),
    );
    expect(own).toEqual([]);
  });
});

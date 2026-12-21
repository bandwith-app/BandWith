/**
 * Dec 20 feedback 316: the app shell never shows a server's own text
 * ("new row violates row-level security policy…") in a toast or an error
 * page; errors go through userMessage, in words and in the user's language.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(resolve(__dirname, '../AuthenticatedApp.tsx'), 'utf8');

describe('AuthenticatedApp: no raw server text on screen (316)', () => {
  it('no toast or error page is given error.message', () => {
    const raw = source
      .split('\n')
      .map((line, i) => ({ line: line.trim(), n: i + 1 }))
      .filter(({ line }) => /(setSaveToast|setEventLoadError)\(/.test(line) && /\b(error|err|quoteErr|taskErr|moved\.error)\??\.message\b/.test(line));
    expect(raw).toEqual([]);
  });

  it('no "Save failed: {error}" / "Create failed: {error}" with the server text', () => {
    expect(source).not.toMatch(/t\('(Save|Create) failed: \{error\}'/);
    expect(source).not.toMatch(/Could not load the quote: \{error\}/);
  });
});

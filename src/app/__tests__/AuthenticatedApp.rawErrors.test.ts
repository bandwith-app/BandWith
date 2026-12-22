/**
 * Dec 20 feedback 316: the app shell never shows a server's own text
 * ("new row violates row-level security policy…") in a toast or an error
 * page; errors go through userMessage, in words and in the user's language.
 */
import { describe, it, expect } from 'vitest';
import source from '../AuthenticatedApp.tsx?raw';

describe('AuthenticatedApp: no raw server text on screen (316)', () => {
  it('no toast or error page is given error.message', () => {
    const raw = source
      .split('\n')
      .map((line: string, i: number) => ({ line: line.trim(), n: i + 1 }))
      .filter(({ line }: { line: string }) => /(setSaveToast|setEventLoadError)\(/.test(line) && /\b(error|err|quoteErr|taskErr|moved\.error)\??\.message\b/.test(line));
    expect(raw).toEqual([]);
  });

  it('no "Save failed: {error}" / "Create failed: {error}" with the server text', () => {
    expect(source).not.toMatch(/t\('(Save|Create) failed: \{error\}'/);
    expect(source).not.toMatch(/Could not load the quote: \{error\}/);
  });

  // Review: a toast's text may sit a line below its call, or pass the server
  // text as {error}; neither is allowed.
  it('no {error} placeholder is filled with a server message, on any line', () => {
    expect(source).not.toMatch(/\{\s*error:\s*[\w?.]*\.message/);
  });

  // Hub review of 271: error toasts stay until closed, so an error toast with
  // an action (Try again, Open) must still have its X.
  it('an error toast with an action still shows its close X', () => {
    expect(source).toMatch(/\(!saveToast\.action \|\| saveToast\.type === 'error'\) && \(\s*<button/);
  });
});

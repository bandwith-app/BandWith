import { describe, it, expect } from 'vitest';

/**
 * Part U (U1.7): no screen asks with the browser's confirm() any more. It is
 * blocked or unstyled in some WebViews and its buttons aren't translated; the
 * ConfirmSheet / useConfirm (bw/Sheets) ask instead.
 */
const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/__tests__/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

describe('no window.confirm', () => {
  it('no source file calls window.confirm', () => {
    const hits = Object.entries(SOURCES)
      .filter(([, text]) => /\bwindow\.confirm\s*\(/.test(text))
      .map(([file]) => file);
    expect(hits).toEqual([]);
  });
});

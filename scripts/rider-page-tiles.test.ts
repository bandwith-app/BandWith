import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { describe, expect, it } from 'vitest';

// The venue's page (/rider.html) on a phone broke words mid-word in its Version /
// Date / Venue cells ("SATURDA Y", "GLENWOO D"): three columns of ~90 px can't hold a
// monospace word. On a phone the cells stack; a word never breaks while it fits.
const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'rider.html'), 'utf8');

describe('venue rider page header cells', () => {
  it('stack in one column on a phone', () => {
    const phone = [...html.matchAll(/@media \(max-width: (\d+)px\) \{([^\n]*)\}/g)]
      .filter(([, w]) => Number(w) >= 480)
      .map(([, , body]) => body)
      .join(' ');
    expect(phone).toMatch(/\.tiles \{ grid-template-columns: 1fr; \}/);
  });

  it('never break a word that fits on its line', () => {
    const tileValue = html.match(/\.tile b \{([^}]*)\}/)?.[1] ?? '';
    expect(tileValue).not.toMatch(/break-all|anywhere/);
  });
});

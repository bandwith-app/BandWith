import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';

/**
 * The home hero's push lands on the top of the gig screen (styles/hero.css). It
 * was 78% opaque, so the gig's address showed through it: two lines of text on
 * top of each other (audit 11-30). A notification is solid, like on a phone.
 */
const CSS = readFileSync(path.resolve(__dirname, '../src/styles/hero.css'), 'utf8');
const rule = (sel: string) => {
  const m = CSS.match(new RegExp(`(?:^|\\n)${sel.replace('.', '\\.')}\\s*\\{([^}]*)\\}`));
  expect(m, sel).not.toBeNull();
  return m![1];
};

describe('home hero push', () => {
  it('is solid: nothing on the screen under it shows through', () => {
    const bg = rule('.toast').match(/background:\s*([^;]+);/)![1].trim();
    const rgba = bg.match(/rgba?\(([^)]+)\)/);
    if (rgba) {
      const parts = rgba[1].split(',').map((x) => x.trim());
      expect(parts.length === 3 || Number(parts[3]) === 1, bg).toBe(true);
    } else {
      expect(bg, 'a solid colour').toMatch(/^#[0-9a-f]{3,6}$|^var\(--[\w-]+\)$/i);
    }
  });
});

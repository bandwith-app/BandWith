import { describe, expect, it } from 'vitest';
import { rehearsalSongsTitle } from '../rehearsalSongsTitle';

const t = (key: string, vars: Record<string, string | number> = {}) => key.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k]));
const now = new Date(2026, 10, 24, 9, 0); // Tue Nov 24

describe("the title over a rehearsal's songs", () => {
  it.each([
    ['2026-11-24', '19:00', 'SONGS FOR TONIGHT'],
    ['2026-11-24', '11:00', 'SONGS FOR TODAY'],
    ['2026-11-24', null, 'SONGS FOR TODAY'],
    ['2026-11-25', '19:00', 'SONGS FOR TOMORROW'],
    ['2026-11-28', '19:00', 'SONGS FOR SATURDAY'],
    ['2026-12-12', '19:00', 'SONGS FOR DEC 12'],
    ['2026-11-20', '19:00', 'SONGS'],
    [null, null, 'SONGS'],
  ])('%s at %s: %s', (date, time, title) => expect(rehearsalSongsTitle(date, time, t, now)).toBe(title));
});

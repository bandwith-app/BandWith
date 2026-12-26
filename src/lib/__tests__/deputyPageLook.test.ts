// The last look before 2.0 (12-26): the sub's page speaks like the client's and the
// contract's. Black card, lime only for the answer, hours as the app says them.
import { describe, it, expect } from 'vitest';
import page from '../../deputy.ts?raw';

describe("the sub's reply page", () => {
  it('says the hours in the clock of its language, never 19:00 in English', () => {
    expect(page).toMatch(/const hhmm = [^\n]*formatClock\(v\?\.slice\(0, 5\), lang === 'en'\)/);
  });

  it('has one lime button for the answer, on cards that are not lime', () => {
    expect(page).not.toContain("class: 'card lime'");
    expect(page.match(/a === primary \? 'lime' : 'light'/g)).toHaveLength(2);
    expect(page).toMatch(/class: 'btn light', href: `\$\{APP_URL\}\?deputy=/);
  });
});

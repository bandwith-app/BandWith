/**
 * Release 12-18: #677 renamed Home's labels in the app and in the Academy
 * (Quick Actions → Band tools, Gear list → Gear & inventory, UPCOMING PAY →
 * PAY COMING UP, MARK ALL AS PAID → Mark all as sent …), but the handbook PDF
 * kept the old names in both editions. The handbook names buttons with the
 * English label the app shows (`<b class="ui">…</b>`), so a retired label
 * must not come back in either edition.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const LANGS = ['en', 'it'] as const;
const chapters = (lang: string) =>
  readdirSync(`docs/handbook/${lang}`)
    .filter((f) => f.endsWith('.html'))
    .map((f) => ({ file: `${lang}/${f}`, html: readFileSync(`docs/handbook/${lang}/${f}`, 'utf8') }));

/** Labels the app no longer shows, with the one it shows now. */
const RETIRED: Record<string, string> = {
  'Quick Actions': 'Band tools',
  'Band assets &amp; workflows': 'Band tools',
  'Gear list': 'Gear & inventory',
  'UPCOMING PAY': 'PAY COMING UP',
  'TOTAL EARNED': 'PLAYED · {year}',
  'MARK ALL AS PAID': 'Mark all as sent',
  'Log personal gig': 'New personal gig',
  'Add personal gig': 'New personal gig',
  DUE: 'OWED',
  'Quote: no reply': 'Sent, not opened yet',
  'Quote accepted – create the gig': 'Accepted, no gig yet',
};

/** Places where a label that still exists elsewhere was the wrong one. */
const WRONG_HERE: Array<[RegExp, string]> = [
  [/<b class="ui">Contracts<\/b> (?:under|sotto|in) <b class="ui">/, 'the Home tile is Contracts & docs'],
  [/Switch band<\/b>[^.]*?<b class="ui">Create band<\/b>/, 'Switch band offers New band'],
  [/No upcoming dates<\/b>[^.]*?<b class="ui">Date on hold<\/b>/, 'the empty Next up offers New gig and New quote'],
];

describe('handbook: Home labels are the ones the app shows', () => {
  it('no retired label is left in either edition', () => {
    const left: string[] = [];
    for (const lang of LANGS)
      for (const { file, html } of chapters(lang))
        for (const [old, now] of Object.entries(RETIRED))
          if (html.includes(`<b class="ui">${old}</b>`)) left.push(`${file}: ${old} → ${now}`);
    expect(left).toEqual([]);
  });

  it('no label in the wrong place', () => {
    const left: string[] = [];
    for (const lang of LANGS)
      for (const { file, html } of chapters(lang))
        for (const [re, why] of WRONG_HERE) if (re.test(html)) left.push(`${file}: ${why}`);
    expect(left).toEqual([]);
  });

  it('the app really retired them (no t() of the old label in the screens)', () => {
    for (const old of Object.keys(RETIRED)) {
      if (old === 'DUE') continue; // still printed in the statement and invoice PDFs, not on a screen
      const label = old.replace('&amp;', '&');
      const hits = execSync(`git grep -n -F "t('${label}'" -- src/app ':!**/__tests__/**' ':!*.test.*' || true`, { encoding: 'utf8' }).trim();
      expect(hits, old).toBe('');
    }
  });
});

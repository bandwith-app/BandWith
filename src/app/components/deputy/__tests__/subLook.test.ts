/** The sub's pages: 44 px to tap, and one look for the buttons of one row (walk 12-30, C5, C7). */
import { expect, it } from 'vitest';
import list from '../DeputyGigsList.tsx?raw';
import page from '../DeputyGigsScreen.tsx?raw';

it('no text button is lower than 44 px', () => {
  expect(list + page).not.toMatch(/min-h-\[32px\]/);
});

it('the calendar buttons are outlined, as Directions is', () => {
  const row = list.slice(list.indexOf('{oneOff && ('), list.indexOf('const cancel = editing'));
  expect(row).not.toContain('variant="ghost"');
  expect(row.match(/variant="outline"/g)).toHaveLength(3);
});

// Walk 12-30: "Vocals" stayed English for an Italian or German sub. A name the app's list has is said in
// their language; what the band typed stays.
it('the instrument is said as the app says instruments', () => {
  expect(list).toContain("label={t('You play')} value={instrumentText(gig.role)}");
});

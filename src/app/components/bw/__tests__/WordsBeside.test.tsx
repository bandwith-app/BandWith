import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { WordsBeside } from '../WordsBeside';
import { DateRow, BandFact } from '@/app/components/calendar/DateRow';
import calendar from '@/app/views/EventsView.tsx?raw';
import dateRow from '@/app/components/calendar/DateRow.tsx?raw';
import pollRow from '@/app/components/calendar/PollRow.tsx?raw';
import nextUp from '@/app/components/home/NextUpCard.tsx?raw';

/** jsdom draws nothing: the names take `lines` lines while the button stands beside them (`wrapped`: it fell under by itself). */
let lines = 1;
let wrapped = false;
const had = Range.prototype.getClientRects;
const draw = () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(142);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return (this.tagName === 'BUTTON' && wrapped ? { top: 130, bottom: 174, width: 100 } : { top: 0, bottom: 120, width: 142 }) as DOMRect;
  });
  Range.prototype.getClientRects = () => Array.from({ length: lines }, (_, i) => ({ width: 100, top: i * 21, bottom: i * 21 + 21 })) as unknown as DOMRectList;
};
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Range.prototype.getClientRects = had;
  wrapped = false;
});
const row = (name: string) => render(
  <div className="flex flex-wrap">
    <WordsBeside on lead={52} data-testid="words"><h3 data-name="">{name}</h3></WordsBeside>
    <button>Answer</button>
  </div>,
);
const under = () => screen.getByTestId('words').hasAttribute('data-under');

describe('a name, and the button beside it', () => {
  it('two lines: beside it', () => {
    lines = 2;
    draw();
    row('Elm Street Block Party');
    expect(under()).toBe(false);
  });
  it('three lines: the button goes under, and the name has the whole width', () => {
    lines = 3;
    draw();
    row('Greenpoint Neighborhood Collective Brunch');
    expect(under()).toBe(true);
  });
  it('a word with no room beside it: under as well', () => {
    lines = 1;
    wrapped = true;
    draw();
    row('Constantinople');
    expect(under()).toBe(true);
  });
});

describe('names are never cut in the Calendar', () => {
  it('a date still to answer: its title, its place and its band are asked for whole', () => {
    lines = 3;
    draw();
    render(<DateRow domId="d1" kind="quote" typeLabel="Possible gig" title="Greenpoint Neighborhood Collective Brunch" date="2026-11-25" meta={['7 PM', 'Harborside Conference Hotel']} answer="ask" onAnswer={() => {}} facts={<BandFact name="The Hudson Valley Collective" />} onOpen={() => {}} />);
    expect([...document.querySelectorAll('[data-name]')].map((e) => e.textContent)).toEqual(['Greenpoint Neighborhood Collective Brunch', '7\u00a0PM', 'Harborside Conference Hotel', 'The Hudson Valley Collective']);
    expect(document.getElementById('d1-name')!.hasAttribute('data-under')).toBe(true);
  });
  it('no "…" in any of its rows', () => {
    expect(dateRow).not.toMatch(/truncate|line-clamp|LIST_TITLE/);
    expect(pollRow).not.toMatch(/truncate|line-clamp/);
    expect(nextUp).not.toMatch(/(?:truncate|line-clamp-2)">\{band\.name\}/);
    // The search's own title ("RECHERCHER DES ÉVÉ…" at 360).
    expect(calendar).toContain("<BarTitle>{t('Search events')}</BarTitle>");
    // The search, a day of the month and the dates said no to.
    const all = calendar.split('\n');
    for (const name of ['{ev.title}</', 'bandMarkOf(ev)!.name}</', 'text={meta} />}', '`${bandMarkOf(ev)!.name} · ${over}`', "ev.time ? clockRange(ev.time, ev.endTime || '')"]) {
      const at = all.map((l, i) => (l.includes(name) ? i : -1)).filter((i) => i >= 0);
      expect(at.length, name).toBeGreaterThan(0);
      for (const i of at) expect(all.slice(i - 1, i + 1).join(' '), name).not.toMatch(/truncate|line-clamp/);
    }
  });
});

// @vitest-environment jsdom
/** A gig's field changed on both sides: two versions that read alike are not "the same". */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { ClashVersions } from '../ChangedMeanwhileSheet';
import { compareRow } from '@/lib/eventRowChange';

afterEach(cleanup);

const at = new Date(Date.now() - 5 * 60_000).toISOString();
const text = (unit: string, mine: object, theirs: object) => render(<ClashVersions clash={{ unit, mine, theirs, at } as never} />).container.textContent ?? '';

describe('a gig clash that reads alike', () => {
  it('a city inside the address: each city is said', () => {
    const place = { venue_name: 'Pier 9', venue_address: '1 Dock St, Hoboken Heights' };
    const out = text('place', { ...place, venue_city: 'Hoboken' }, { ...place, venue_city: 'Heights' });
    expect(out).toContain('City: Hoboken');
    expect(out).toContain('City: Heights');
    expect(out).not.toMatch(/either one|look the same|not shown/i);
  });

  it('what can’t be said: not shown here, and when theirs was saved', () => {
    expect(text('notes', { notes: 'Bring cables ' }, { notes: 'Bring cables' })).toContain('They differ in ways not shown here. Theirs was saved 5m ago.');
  });

  it('the clash carries when theirs was saved', () => {
    const { clashes } = compareRow({ updates: { notes: 'mine' }, opened: { notes: 'was' } }, { notes: 'theirs', updated_at: at });
    expect(clashes[0]).toMatchObject({ unit: 'notes', at });
  });
});

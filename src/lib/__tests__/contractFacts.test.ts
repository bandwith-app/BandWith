/** Dec 22: what a contract's text says, and what changed on its gig since. */
import { describe, it, expect } from 'vitest';
import { PLACE_LINE, factsOfDocument, gigChanges, placeNamed, sameMoney, saysAmount, saysSomeAmount, termsAt, updateDraft } from '../contractFacts';

const TERMS = { fee: '$3,600', deposit: '30% · $1,080', whenWhere: 'Dec 13 · 7:00 – 10:00 PM · Pier 17 Loft', cancellation: 'Moderate', notes: 'When and where: Dec 13 · 7:00 – 10:00 PM · Pier 17 Loft.\n\nFee & payment: the fee is $3,600.\n\nVenue: safe access.' };

const LOCALES = import.meta.glob(['/src/lib/i18n/locales/{it,es,de,fr,pt}.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('contractFacts', () => {
  it('knows the app’s line in every language', () => {
    expect(Object.keys(LOCALES)).toHaveLength(5);
    for (const [l, source] of Object.entries(LOCALES)) {
      const line = /"When and where: \{details\}\.": "(.*)\{details\}\."/.exec(source)![1];
      expect(PLACE_LINE, l).toContain(line.replace(/[\u00a0\u202f]/g, ' '));
    }
  });
  it('reads the place from it, never the time', () => {
    expect(placeNamed(TERMS.notes)).toBe('Pier 17 Loft');
    expect(placeNamed('When and where: Dec 13 · 54 Below.')).toBe('54 Below');
    expect(placeNamed('When and where: Dec 13 · 7:00 – 10:00 PM.')).toBe('');
    expect(placeNamed('Wann und wo: 13. Dez. · 19:00–22:00.')).toBe('');
    expect(placeNamed('Our own words.')).toBe('');
  });
  it('finds an amount however it is grouped, and not inside another number', () => {
    for (const text of ['the fee is $3,600, due', 'Gage 3.600 €', 'le cachet est de 3\u202f600 $', 'Dec 13 3600']) expect(saysAmount(text, '$3,600'), text).toBe(true);
    for (const text of ['the fee is $13,600', 'the fee is $36,000', 'no money']) expect(saysAmount(text, '$3,600'), text).toBe(false);
    expect(saysAmount('the fee is $3,600.50', '$3,600')).toBe(false);
    expect(saysSomeAmount('We ask €500')).toBe(true);
    expect(saysSomeAmount('Two sets of 45 minutes')).toBe(false);
  });
  it('the same money in two languages is no change', () => {
    expect(sameMoney({ fee: '$3,600', deposit: '30% · $1,080' }, { fee: '$3.600', deposit: '30 % · $1.080' })).toBe(true);
    expect(sameMoney({ fee: '$3,600', deposit: '30% · $1,080' }, { fee: '$4,000', deposit: '30% · $1,200' })).toBe(false);
  });
  it('says only what changed and is known', () => {
    const now = { date: '2026-12-20', venue: 'Bell House', client: '', email: 'new@example.com' };
    expect(gigChanges({ date: '2026-12-13', client: 'Emma', email: 'new@example.com' }, now).map((c) => c.what)).toEqual(['date']);
    expect(gigChanges({ venue: 'Bell House, Brooklyn' }, now)).toEqual([]);
    expect(gigChanges({ venue: 'Pier 17 Loft' }, now)).toEqual([{ what: 'venue', was: 'Pier 17 Loft', now: 'Bell House' }]);
    expect(gigChanges(null, now)).toEqual([]);
  });
  it('a draft without the app’s line claims nothing about the venue', () => {
    expect(factsOfDocument({ date: '2026-12-13', client: 'Emma', email: '', text: 'Our own words.' }, null)).not.toHaveProperty('venue');
  });
  it('updates the date and the place where the text says them, and leaves the rest', () => {
    const out = updateDraft(
      { fill: { eventName: 'Afterparty', eventDate: '2026-12-13', clientName: 'Emma', clientEmail: '', title: 'Agreement' }, notes: `${TERMS.notes}\n\nOurs.` },
      [{ what: 'date', was: '2026-12-13', now: '2026-12-20' }, { what: 'venue', was: 'Pier 17 Loft', now: 'Bell House' }],
    );
    expect(out.notes).toBe('When and where: Dec 20 · 7:00 – 10:00 PM · Bell House.\n\nFee & payment: the fee is $3,600.\n\nVenue: safe access.\n\nOurs.');
    expect(out.fill).toMatchObject({ eventDate: '2026-12-20', title: 'Agreement', clientName: 'Emma' });
  });
  it('a quote’s terms take the gig’s date and place as they are now, and keep its money', () => {
    expect(termsAt(TERMS, { date: '2026-12-20', venue: 'Bell House' })).toMatchObject({ fee: '$3,600', whenWhere: 'Dec 20 · 7:00 – 10:00 PM · Bell House', notes: expect.stringContaining('Bell House.\n\nFee') });
    expect(termsAt(TERMS, { date: '2026-12-13', venue: 'Pier 17 Loft' })).toBe(TERMS);
  });
});

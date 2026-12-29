/** Dec 22: what a contract's text says, and what changed on its gig since. */
import { describe, it, expect } from 'vitest';
import { PLACE_LINE } from '../contractPlace';
import { contractClient, gigFill, gigWithClient } from '../contractForm';
import { factsOfDocument, factsOfGig, gigChanges, placeNamed, sameMoney, sameVenue, saysAmount, saysDeposit, saysPlace, saysSomeAmount, termsAt, updateDraft } from '../contractFacts';
import { contentInLanguage, standardTerms } from '../services/contracts';
import { loadLocale } from '../i18n';

const TERMS = { fee: '$3,600', deposit: '30% · $1,080', whenWhere: 'Dec 13 · 7:00 – 10:00 PM · Pier 17 Loft', cancellation: 'Moderate', notes: 'When and where: Dec 13 · 7:00 – 10:00 PM · Pier 17 Loft.\n\nFee & payment: the fee is $3,600.\n\nVenue: safe access.' };

const LOCALES = import.meta.glob(['/src/lib/i18n/locales/{it,es,de,fr,pt}.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('contractFacts', () => {
  it('knows the app’s line in every language', () => {
    expect(Object.keys(LOCALES)).toHaveLength(5);
    for (const [l, source] of Object.entries(LOCALES)) {
      const line = /"When and where: \{details\}\.": "(.*)\{details\}\."/.exec(source)![1];
      expect(Object.values(PLACE_LINE), l).toContain(line.replace(/[\u00a0\u202f]/g, ' '));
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
    for (const text of ['We ask €500', '3600 dollars', '900 euro', '900 dollari']) expect(saysSomeAmount(text), text).toBe(true);
    expect(saysDeposit('a deposit of 30% ($1,080)', '30% · $1,080')).toBe(true);
    expect(saysDeposit('a deposit of 50% ($1,800)', '30% · $1,080')).toBe(false);
    expect(saysDeposit('no money', 'No deposit')).toBe(true);
    expect(saysSomeAmount('Two sets of 45 minutes')).toBe(false);
  });
  it('the same money in two languages is no change', () => {
    expect(sameMoney({ fee: '$3,600', deposit: '30% · $1,080' }, { fee: '$3.600', deposit: '30 % · $1.080' })).toBe(true);
    expect(sameMoney({ fee: '$3,600', deposit: '30% · $1,080' }, { fee: '$4,000', deposit: '30% · $1,200' })).toBe(false);
  });
  it('says only what changed and is known', () => {
    const now = { date: '2026-12-20', venue: 'Bell House', client: '', email: 'new@example.com' };
    const here = { date: '2026-12-13', venue: 'Pier 17 Loft', client: 'Emma', email: 'new@example.com' };
    expect(gigChanges({ date: '2026-12-13', client: 'Emma', email: 'new@example.com' }, now, here).map((c) => c.what)).toEqual(['date']);
    expect(gigChanges({ venue: 'Bell House, Brooklyn' }, now, here)).toEqual([]);
    expect(gigChanges({ venue: 'Pier 17 Loft' }, now, here)).toEqual([{ what: 'venue', was: 'Pier 17 Loft', now: 'Bell House' }]);
    // The text names no place: not behind.
    expect(gigChanges({ venue: 'Pier 17 Loft' }, now, { ...here, venue: '' })).toEqual([]);
    expect(gigChanges(null, now, here)).toEqual([]);
  });
  it('a value the band chose is no change of the gig, until the gig itself changes', () => {
    const gig = { date: '2026-12-13', venue: 'Pier 17', client: 'Emma Parker', email: 'emma@example.com' };
    const here = { ...gig, client: 'Emma Parker (planner)', email: 'booker@example.com' };
    expect(gigChanges(gig, gig, here)).toEqual([]);
    expect(gigChanges(gig, { ...gig, email: 'olivia@example.com' }, here)).toEqual([{ what: 'email', was: 'booker@example.com', now: 'olivia@example.com' }]);
  });
  it('the gig had no email when the text was written: a typed address is never offered for replacing', () => {
    const was = { date: '2026-12-13', venue: 'Pier 17', client: 'Emma Parker', email: '' };
    const now = { ...was, email: 'emma@example.com' };
    expect(gigChanges(was, now, { ...was, email: 'manager@example.com' })).toEqual([]);
    // Nothing typed yet: it is news.
    expect(gigChanges(was, now, was).map((c) => c.what)).toEqual(['email']);
  });
  describe('a client with a company', () => {
    const gig = { title: 'Year-end gala', event_date: '2026-12-13', venue_name: 'Pier 17', client_name: 'Dana Lee', client_company: 'Acme Corp', client_email: 'dana@example.com' };
    const here = (client: string) => ({ date: '2026-12-13', venue: 'Pier 17', client, email: 'dana@example.com' });
    const quoted = { client: { client_name: 'Dana Lee', client_company: 'Acme Corp' } };
    const held = { ...gig, client_company: null };

    it('the contract is with the company, else the person, else the venue', () => {
      expect(contractClient(gig)).toBe('Acme Corp');
      expect(contractClient({ client_name: ' Dana Lee ', client_company: ' ' })).toBe('Dana Lee');
      expect(gigFill(gig, 'Agreement').clientName).toBe('Acme Corp');
      expect(gigFill({ ...gig, client_name: null, client_company: null }, 'Agreement').clientName).toBe('Pier 17');
    });
    it('a gig held from its quote has only the person: the company is the quote’s, while it is the same person', () => {
      expect(gigFill(gigWithClient(held, quoted), 'Agreement').clientName).toBe('Acme Corp');
      expect(gigFill(gigWithClient({ ...held, client_name: 'Olivia Stone' }, quoted), 'Agreement').clientName).toBe('Olivia Stone');
      expect(gigFill(gigWithClient({ ...gig, client_company: 'Acme Events' }, quoted), 'Agreement').clientName).toBe('Acme Events');
      expect(gigFill(gigWithClient(held, null), 'Agreement').clientName).toBe('Dana Lee');
    });
    it('naming the company or the person is naming the client', () => {
      for (const [g, terms] of [[gig, null], [held, quoted]] as const) {
        const now = factsOfGig(g, terms);
        for (const was of ['Acme Corp', 'Dana Lee']) for (const says of ['Acme Corp', 'dana lee']) expect(gigChanges({ client: was }, now, here(says)), `${was} / ${says}`).toEqual([]);
      }
    });
    it('a client that really changed is said, with the name the contract takes', () => {
      const now = factsOfGig({ ...gig, client_name: 'Olivia Stone', client_company: 'Hudson Events' }, null);
      for (const says of ['Acme Corp', 'Dana Lee']) expect(gigChanges({ client: says }, now, here(says))).toEqual([{ what: 'client', was: says, now: 'Hudson Events' }]);
      // The company stays, the person named in the document doesn't.
      const other = factsOfGig({ ...gig, client_name: 'Olivia Stone' }, null);
      expect(gigChanges({ client: 'Acme Corp', contact: 'Dana Lee' }, other, here('Dana Lee'))).toEqual([{ what: 'client', was: 'Dana Lee', now: 'Acme Corp' }]);
      expect(gigChanges({ client: 'Acme Corp', contact: 'Dana Lee' }, other, here('Acme Corp'))).toEqual([]);
    });
    it('another person typed on a gig made from its quote: the quote’s company is not theirs', () => {
      // The gig's page writes only the person; the company copied from the quote stayed behind.
      const bob = { ...gig, client_name: 'Bob Stone' };
      expect(gigFill(gigWithClient(bob, quoted), 'Agreement').clientName).toBe('Bob Stone');
      for (const says of ['Acme Corp', 'Dana Lee'])
        expect(gigChanges({ client: says }, factsOfGig(bob, quoted), here(says))).toEqual([{ what: 'client', was: says, now: 'Bob Stone' }]);
      expect(gigFill(gigWithClient({ ...bob, client_name: null }, quoted), 'Agreement').clientName).toBe('Acme Corp');
    });
    it('its quote not read: nothing is claimed about the client', () => {
      expect(gigChanges({ client: 'Acme Corp' }, factsOfGig(held, undefined), here('Acme Corp'))).toEqual([]);
      expect(factsOfGig(gig, undefined).client).toBeUndefined();
    });
  });
  it('a place is found as words of its own, and another room is another place', () => {
    const terms = standardTerms('contract');
    for (const place of ['Stage', 'The Stage', 'Hall', 'Vent']) expect(saysPlace(`${terms} We shall, at the event.`, place), place).toBe(false);
    expect(saysPlace('We play at Pier 17 (NYC).', 'Pier 17')).toBe(true);
    for (const place of ['Ritz-Carlton', 'Winston-Salem', 'St. Mary’s [Hall] (A+B) / C|D \\ $1 ^ {2}?*']) expect(saysPlace(`We play at ${place}.`, place), place).toBe(true);
    expect(sameVenue('Pier 17 Loft', 'Pier 17')).toBe(false);
    expect(sameVenue('Pier 17 Loft, Manhattan', 'Pier 17 Loft')).toBe(true);
    expect(factsOfDocument({ date: '', client: '', email: '', text: 'Our own words.' }).venue).toBe('');
    expect(factsOfDocument({ date: '', client: '', email: '', text: 'We play at Pier 17.' }, { venue: 'Pier 17' }).venue).toBe('Pier 17');
  });
  it('the standard terms under the app’s place line still go out in the client’s language', async () => {
    await loadLocale('it');
    const out = contentInLanguage(`When and where: Jan 16, 2027 · Pier 17.\n\n${standardTerms('contract')}`, 'contract', 'it', '2027-01-16');
    expect(out).toBe(`Quando e dove: 16 gen 2027 · Pier 17.\n\n${standardTerms('contract', 'it')}`);
    const own = 'When and where: Jan 16, 2027 · Pier 17.\n\nOur own words.';
    expect(contentInLanguage(own, 'contract', 'it', '2027-01-16')).toBe(own);
  });
  it('updates the date and the place where the text says them, and leaves the rest', () => {
    const out = updateDraft(
      { fill: { eventName: 'Afterparty', eventDate: '2026-12-13', clientName: 'Emma', clientEmail: '', title: 'Agreement' }, notes: `${TERMS.notes}\n\nOurs.` },
      [{ what: 'date', was: '2026-12-13', now: '2026-12-20' }, { what: 'venue', was: 'Pier 17 Loft', now: 'Bell House' }],
    );
    expect(out.notes).toBe('When and where: Dec 20 · 7:00 – 10:00 PM · Bell House.\n\nFee & payment: the fee is $3,600.\n\nVenue: safe access.\n\nOurs.');
    expect(out.fill).toMatchObject({ eventDate: '2026-12-20', title: 'Agreement', clientName: 'Emma' });
  });
  it('a quote’s terms take the gig’s date and place as they are now, in full, and keep its money', () => {
    expect(termsAt(TERMS, { date: '2026-12-20', venue: 'Bell House' })).toMatchObject({ fee: '$3,600', whenWhere: 'Dec 20, 2026 · 7:00 – 10:00 PM · Bell House', notes: expect.stringContaining('Bell House.\n\nFee') });
    const now = { ...TERMS, whenWhere: TERMS.whenWhere.replace('Dec 13', 'Dec 13, 2026') };
    expect(termsAt(now, { date: '2026-12-13', venue: 'Pier 17 Loft' })).toBe(now);
  });
});

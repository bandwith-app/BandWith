/**
 * 2.0: the client accepted a version behind the quote. For each line that can be behind: it is
 * found, "Keep what the client accepted" writes exactly it back, and the contract/PDF carry it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ links: [] as any[], yeses: [] as any[], fail: null as null | Error, update: vi.fn(), quotes: vi.fn() }));
const query = (rows: () => any[]) => {
  const q: any = { select: () => q, in: () => q, eq: () => q, order: () => q, maybeSingle: async () => ({ data: h.fail ? null : rows()[0] ?? null, error: h.fail }), then: (ok: any, no: any) => Promise.resolve({ data: h.fail ? null : rows(), error: h.fail }).then(ok, no) };
  return q;
};
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: (t: string) => query(() => (t === 'quote_links' ? h.links : h.yeses)) } }));
vi.mock('@/lib/services/quotes', async (orig) => ({ ...(await orig<typeof import('@/lib/services/quotes')>()), updateQuote: h.update, getQuotes: h.quotes }));
vi.mock('@/lib/services/eventPrivate', async (orig) => ({ ...(await orig<typeof import('@/lib/services/eventPrivate')>()), getEventPrivate: vi.fn(async () => ({ data: [], error: null })) }));

import { acceptedDifferences, acceptedFields, acceptedPatch, acceptedView, canAskClient, canKeep, keepAccepted, readAcceptedVersion } from '../acceptedVersion';
import { acceptedTerms, quoteTermsByGig } from '../contractStart';
import { buildClientQuoteSnapshot } from '../quoteLinks';
import { acceptedWords, apartText, askAboutChange, differenceText } from '../quoteVersion';
import { apartIn } from '@/lib/contractFacts';
import { loadLocale } from '@/lib/i18n';
import { quoteUpdateRecord } from '../quotes';

const was = {
  id: 'q1', status: 'ACCEPTED', updatedAt: '2026-11-16T15:00:00Z', clientName: 'Nora Patel', eventName: 'Winter Party', eventDate: '2027-01-16', eventTimeStart: '20:00',
  venueName: 'Old Mill', venueCity: 'Beacon, NY', venueAddress: '1 Mill Rd', musicianCount: 4, numberOfSets: 2, setDuration: 45, clientNotes: 'Load in from the back.',
  specialTerms: 'Two parking spots.', cancellationPolicy: 'moderate', validUntil: '2026-12-10', total: 2400, subtotal: 2400, baseFee: 2400, vatRate: 0, currency: 'USD', depositRequired: false, musicians: [], customItems: [],
} as any;
/** The quote after an edit is saved, as it comes back from the database (which keeps an object's keys in its own order). */
const saved = (from: any, change: any): any => {
  const { presentation } = quoteUpdateRecord({ ...from, ...change }, '', from) as { presentation?: Record<string, unknown> | null };
  const turned = (v: any): any => (Array.isArray(v) ? v.map(turned) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, turned(x)])) : v);
  return { ...from, ...change, ...(presentation === undefined ? {} : { acceptedAs: turned(presentation?.acceptedAs) }) };
};
const version = (lang = 'en', q = was) => ({ snapshot: buildClientQuoteSnapshot(q, lang as never), lang });

/** Each line that can be behind: what the admin changed, the fact it is, the columns "Keep" writes. */
const LINES: [string, any, string, Record<string, unknown>][] = [
  ['place', { venueName: 'Harbor Hall', venueAddress: '5 Water St' }, 'place', { venue_name: 'Old Mill', venue_address: null }],
  ['city', { venueCity: 'Hudson, NY' }, 'city', { venue_city: 'Beacon, NY' }],
  ['lineup', { musicianCount: 6 }, 'lineup', { presentation: expect.objectContaining({ musicianCount: 4 }) }],
  ['sets', { numberOfSets: 3, setDuration: 40 }, 'sets', { number_of_sets: 2, set_duration_minutes: 45 }],
  ['notes', { clientNotes: 'Load in from the front.' }, 'notes', { client_notes: 'Load in from the back.' }],
  ['terms', { specialTerms: 'One parking spot.' }, 'terms', { special_terms: 'Two parking spots.' }],
  ['valid until', { validUntil: '2026-12-20' }, 'validUntil', { valid_until: '2026-12-10' }],
];

beforeEach(() => {
  h.fail = null;
  h.links = [{ quote_id: 'q1', lang: 'en', accepted_snapshot: version().snapshot }];
  h.yeses = [{ quote_id: 'q1', actor_id: null }];
  h.update.mockReset().mockResolvedValue({ data: {}, error: null });
});

describe.each(LINES)('an earlier %s accepted', (_name, change, fact, columns) => {
  const now = { ...was, ...change };
  it('is found, and only it', async () => {
    expect((await acceptedDifferences(now, version())).map((d) => d.fact)).toEqual([fact]);
  });
  it('Keep writes it back, and nothing else', async () => {
    const differences = await acceptedDifferences(now, version());
    expect(canKeep(now, version(), differences)).toBe(true);
    await keepAccepted(now, version(), differences);
    const [id, sent] = h.update.mock.calls[0];
    const { edit_base_at, ...rest } = sent;
    expect(id).toBe('q1');
    expect(edit_base_at).toBe(was.updatedAt);
    expect(rest).toEqual(columns);
  });
  it('the PDF and the contract of the quote carry it', async () => {
    expect(await acceptedDifferences({ ...now, ...(await acceptedPatch(now)) }, version())).toEqual([]);
  });
  it.each(['it', 'es', 'fr', 'de', 'pt'])('also when the client reads %s', async (lang) => {
    await loadLocale(lang as never);
    const theirs = version(lang);
    const patch = await acceptedPatch(now, theirs);
    expect(await acceptedDifferences({ ...now, ...patch }, theirs)).toEqual([]);
  });
});

describe('who said yes, and to what', () => {
  it('a yes the admin recorded is a yes to the quote as it is', async () => {
    h.yeses = [{ quote_id: 'q1', actor_id: 'admin' }];
    expect(await readAcceptedVersion('q1')).toBeNull();
    expect(await acceptedPatch({ ...was, venueName: 'Harbor Hall' })).toEqual({});
  });
  it('the same quote: nothing to lay over it', async () => {
    expect(await acceptedPatch(was)).toEqual({});
  });
  it('not read: it throws, never the changed quote passed as accepted', async () => {
    h.fail = new Error('offline');
    await expect(acceptedView({ ...was, venueName: 'Harbor Hall' })).rejects.toThrow('offline');
  });
  it('a price is the band’s sum: never written back', async () => {
    const now = { ...was, total: 2600, subtotal: 2600, baseFee: 2600, venueName: 'Harbor Hall' };
    const differences = await acceptedDifferences(now, version());
    expect(differences.map((d) => d.fact)).toContain('price');
    expect(canKeep(now, version(), differences)).toBe(false);
  });
  // Dec 26: a price changed after their yes went into the contract and the PDF without a word.
  it('a price or a deposit changed after their yes: the contract says the quote’s, and which was accepted', async () => {
    const words = (d: any, doc: 'contract' | 'pdf') => apartText(d, (s, v = {}) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k])), doc);
    const now = { ...was, total: 2700, subtotal: 2700, baseFee: 2700, venueName: 'Harbor Hall' };
    const { patch, apart } = await acceptedView(now, version());
    // The place goes back, the price never.
    expect(patch.venueName).toBe('Old Mill');
    expect('total' in patch).toBe(false);
    expect(apart.map((d) => words(d, 'pdf'))).toContain('The client accepted $2,400. This PDF says $2,700.');
    const terms = await acceptedTerms(now, null, version());
    expect(terms.fee).toBe('$2,700');
    expect(apartIn(terms.notes, terms).map((d) => words(d, 'contract'))).toEqual(['The client accepted $2,400. This contract says $2,700.']);
    // Put right in the text by the admin: nothing to say.
    expect(apartIn(terms.notes.replace(/\$2,700/g, '$2,400'), terms)).toEqual([]);

    const own = { ...was, depositRequired: true, depositPercentage: 25, depositAmount: 600 };
    const other = { ...own, depositPercentage: 50, depositAmount: 1200 };
    const asks = await acceptedTerms(other, null, version('en', own));
    expect(asks.apart!.lines.map((d) => words(d, 'contract'))).toEqual(['The client accepted a deposit of $600. This contract says $1,200.']);
    // Some of it received: the term is still the one agreed, and still said.
    expect((await acceptedTerms(other, { deposit_paid: true, deposit_amount: 600 }, version('en', own))).apart!.lines).toHaveLength(1);
    expect((await acceptedTerms(was, null, version())).apart).toBeUndefined();
  });
  it('another cancellation policy: the one they accepted', async () => {
    const now = { ...was, cancellationPolicy: 'strict' };
    expect((await acceptedPatch(now)).cancellationPolicy).toBe('moderate');
    const own = { ...was, cancellationPolicy: 'custom', cancellationTerms: 'Call us.' };
    expect(await acceptedPatch({ ...own, cancellationTerms: 'Write to us.' }, version('en', own))).toMatchObject({ cancellationPolicy: 'custom', cancellationTerms: 'Call us.' });
  });
});

describe('the contract of the gig', () => {
  it('says the place the client accepted', async () => {
    h.quotes.mockResolvedValue({ data: [{ id: 'q1', band_id: 'b1', converted_to_event_id: 'g1', status: 'accepted', total: 2400, currency: 'USD', event_date: '2027-01-16', venue_name: 'Harbor Hall', venue_city: 'Beacon, NY', deposit_required: false }], error: null });
    const terms = (await quoteTermsByGig('b1')).g1;
    expect(terms.whenWhere).toContain('Old Mill');
    expect(terms.notes).not.toContain('Harbor Hall');
  });
});

describe('the question to the client', () => {
  it('says each line in their language, and asks', async () => {
    await loadLocale('it');
    const now = { ...was, venueName: 'Harbor Hall', clientNotes: 'New note.' };
    expect(askAboutChange(await acceptedDifferences(now, version()), 'en')).toBe(
      'Something changed after you accepted the quote.\nYou accepted: Old Mill. It would be: Harbor Hall.\nThe notes changed.\nIs that OK for you?',
    );
    expect(askAboutChange(await acceptedDifferences(now, version('it')), 'it')).toContain('Hai accettato: Old Mill. Sarebbe: Harbor Hall.');
  });
});

describe('a quote saved over the client’s yes: can they be asked?', () => {
  it('a place or a price they accepted changes: yes', async () => {
    expect(await canAskClient({ ...was, venueName: 'Harbor Hall' }, was)).toBe('ask');
    expect(await canAskClient({ ...was, total: 2600, subtotal: 2600, baseFee: 2600 }, was)).toBe('ask');
  });
  it.each([
    ['the band’s own notes', { internalNotes: 'Bring the spare amp.' }],
    ['indoor or outdoor', { indoorOutdoor: 'outdoor' }],
    ['a corrected phone', { clientPhone: '212 555 0142' }],
    ['a corrected email', { clientEmail: 'nora.patel@example.com' }],
  ])('only %s, no term of the agreement: nothing to ask', async (_what, change) => {
    expect(await canAskClient({ ...was, ...change } as never, was)).toBe('same');
  });
  it.each([
    ['the client’s name', { clientName: 'Nora Patel-Shah' }],
    ['the guests', { guestCount: 90 }],
    ['the address', { venueAddress: '9 Mill Rd' }],
    ['the sets taken off', { numberOfSets: 0 }],
    ['the tax reversed at the same total', { reverseCharge: true }],
    ['a player for another', { musicians: [{ id: 'm', name: 'Ann Lee', instrument: 'Bass', fee: 0 }] }],
    ['when the balance is due', { balanceDueDate: '2027-01-02' }],
  ])('%s: asked too, by its name', async (_what, change) => {
    expect(await canAskClient({ ...was, ...change } as never, was)).toBe('ask');
  });
  it('put back to what they accepted: nothing to ask', async () => {
    const strict = saved(was, { cancellationPolicy: 'strict' });
    expect(await canAskClient({ ...strict, cancellationPolicy: 'moderate' }, strict)).toBe('same');
  });
  it('what a player gets is the band’s own: another player isn’t', async () => {
    const band = { ...was, musicians: [{ id: 'm', name: 'Ann Lee', instrument: 'Bass', fee: 100 }] };
    expect(await canAskClient({ ...band, musicians: [{ ...band.musicians[0], fee: 150 }] }, band)).toBe('same');
    expect(await canAskClient({ ...band, musicians: [{ ...band.musicians[0], name: 'Ed Cole' }] }, band)).toBe('ask');
  });
  it('a yes recorded by the band, no page at all, a page turned off: no way to ask', async () => {
    const moved = { ...was, venueName: 'Harbor Hall' };
    h.links[0].revoked_at = '2026-12-01T10:00:00Z';
    expect(await canAskClient(moved, was)).toBe('linkOff');
    h.links[0].revoked_at = null;
    h.yeses = [{ quote_id: 'q1', actor_id: 'u1' }];
    expect(await canAskClient(moved, was)).toBe('byBand');
    h.links = [];
    expect(await canAskClient(moved, was)).toBe('byBand');
  });
  it('not read: an error, never "nothing to ask"', async () => {
    h.fail = new Error('offline');
    await expect(canAskClient({ ...was, venueName: 'Harbor Hall' }, was)).rejects.toThrow();
  });
});

// Dec 26: with an option picked, or on a column the client's page doesn't have, the message named the notes only,
// "Keep" left the other change where it was, and the contract carried it under their yes.
describe('all that is not as they accepted it', () => {
  const say = (s: string, v: Record<string, unknown> = {}) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k]));
  const options = [{ id: 'o1', name: 'Trio', lineupLabel: 'Trio', grossFee: 2400, discountPercent: 0, vatRate: 0, totalWithVat: 2400, musiciansCount: 3, setsCount: 3, setDuration: 45 }];
  const picked = { ...was, cancellationPolicy: 'flexible', paymentMethods: ['bank_transfer'], accommodationMode: 'included', includeProposalSummary: true, quoteOptions: options, acceptedOptionId: 'o1' };
  const chose = (lang = 'en', q = picked) => ({ snapshot: { ...version(lang, q).snapshot, chosenOption: { id: 'o1', label: 'Trio', of: 1 } } as any, lang });
  const facts = async (q: any, v: any) => (await acceptedDifferences(q, v)).map((d) => d.fact);

  it('an option picked, then the notes and the cancellation: both are asked, both go back, and the documents say theirs', async () => {
    const now = saved(picked, { clientNotes: 'Load in from the front.', cancellationPolicy: 'strict' });
    const d = await acceptedDifferences(now, chose());
    expect(d.map((x) => x.fact)).toEqual(['cancellation', 'notes']);
    expect(askAboutChange(d, 'en')).toBe('Something changed after you accepted the quote.\nChanged: Cancellation. It would be: Strict: 50% refund up to 60 days before the event, no refund after that.\nThe notes changed.\nIs that OK for you?');
    expect(d.map((x) => differenceText(x, say, true))[0]).toBe('Not as the client accepted: Cancellation.');
    expect(canKeep(now, chose(), d)).toBe(true);
    await keepAccepted(now, chose(), d);
    expect(h.update.mock.calls[0][1]).toMatchObject({ client_notes: 'Load in from the back.', cancellation_policy: 'flexible' });
    expect(h.update.mock.calls[0][1].presentation?.acceptedAs).toBeUndefined();
    const { patch, apart } = await acceptedView(now, chose());
    expect(patch).toMatchObject({ cancellationPolicy: 'flexible', clientNotes: 'Load in from the back.' });
    expect(apart).toEqual([]);
    expect((await acceptedTerms(now, null, chose())).cancellation).toBe((await acceptedTerms(picked, null, chose())).cancellation);
  });

  it('also when the change was made by an app that keeps no trace of it, or before their yes', async () => {
    const now = { ...picked, cancellationPolicy: 'strict' };
    const d = await acceptedDifferences(now, chose());
    expect(d.map((x) => x.fact)).toEqual(['cancellation']);
    expect(canKeep(now, chose(), d)).toBe(true);
    // How to pay is on their page: it goes back to it. The band's hotel is a sum: said, never put back.
    const paid = { ...picked, venueName: 'Harbor Hall', paymentMethods: ['cash'] };
    const p = await acceptedDifferences(paid, chose());
    expect(p.map((x) => x.fact)).toEqual(['place', 'payment']);
    expect(canKeep(paid, chose(), p)).toBe(true);
    expect((await acceptedView(paid, chose())).patch).toMatchObject({ venueName: 'Old Mill', paymentMethods: ['bank_transfer'] });
    const slept = { ...picked, accommodationMode: 'client_provided' };
    const { apart } = await acceptedView(slept, chose());
    expect(apart.map((x) => apartText(x, say, 'pdf'))).toEqual(['Not as the client accepted: Hotel.']);
    const terms = await acceptedTerms(slept, null, chose());
    expect(apartIn(terms.notes, terms).map((x) => x.fact)).toEqual(['hotel']);
    expect(canKeep(slept, chose(), await acceptedDifferences(slept, chose()))).toBe(false);
  });

  it('the place and how to pay: named, and both go back', async () => {
    const now = saved(picked, { venueName: 'Harbor Hall', venueAddress: '5 Water St', paymentMethods: ['cash'] });
    const d = await acceptedDifferences(now, chose());
    expect(d.map((x) => x.fact)).toEqual(['place', 'payment']);
    expect(canKeep(now, chose(), d)).toBe(true);
    await keepAccepted(now, chose(), d);
    // Its street too: it is known now.
    expect(h.update.mock.calls[0][1]).toMatchObject({ venue_name: 'Old Mill', venue_address: '1 Mill Rd', payment_methods: ['bank_transfer'] });
  });

  it.each([
    ['the hotel', { accommodationMode: 'client_provided' }, 'hotel', false],
    ['the length of the breaks', { breakDuration: 40 }, 'sets', true],
    ['the kind of event', { eventType: 'birthday' }, 'event', true],
    ['when the balance is due', { balanceDueDate: '2027-01-02' }, 'payment', false],
    ['the address', { venueAddress: '9 Mill Rd' }, 'address', true],
    ['the tax', { reverseCharge: true }, 'tax', false],
    ['the client', { clientName: 'Nora Patel-Shah' }, 'client', true],
    ['the guests', { guestCount: 90 }, 'guests', true],
    ['a player', { musicians: [{ id: 'm', name: 'Ann Lee', instrument: 'Bass', fee: 0 }] }, 'lineup', false],
    ['what an option has', { quoteOptions: [{ ...options[0], setsCount: 1 }] }, 'included', false],
    ['the music', { genres: ['Jazz'] }, 'other', true],
  ])('%s, once saved on an accepted quote: a line of its own', async (_what, change, fact, keeps) => {
    const now = saved(picked, change);
    const d = await acceptedDifferences(now, chose());
    expect(d.map((x) => x.fact)).toEqual([fact]);
    expect(askAboutChange(d, 'en')).not.toMatch(/none|TBD|undefined/);
    expect(canKeep(now, chose(), d)).toBe(keeps);
    if (!keeps) expect((await acceptedView(now, chose())).apart.map((x) => x.fact)).toEqual([fact]);
    // A later edit of something else keeps it; put back by hand, it goes.
    const later = saved(now, { internalNotes: 'Bring the spare amp.' });
    expect(await facts(later, chose())).toEqual([fact]);
    const back = saved(later, Object.fromEntries(Object.keys(change).map((k) => [k, (picked as any)[k]])));
    expect(await facts(back, chose())).toEqual([]);
  });

  it.each(['it', 'es', 'fr', 'de', 'pt'])('in the client’s own words (%s)', async (lang) => {
    await loadLocale(lang as never);
    const now = saved(picked, { cancellationPolicy: 'strict', paymentMethods: ['cash'], accommodationMode: 'client_provided', venueAddress: '9 Mill Rd', reverseCharge: true, breakDuration: 40, genres: ['Jazz'] });
    const d = await acceptedDifferences(now, chose(lang));
    expect(d.map((x) => x.fact)).toEqual(['cancellation', 'payment', 'hotel', 'address', 'sets', 'tax', 'other']);
    expect(askAboutChange(d, lang as never)).not.toMatch(/Changed|Cancellation|How to pay|Address|Tax\b|Other details/);
  });

  it('the trace belongs to one yes: after another yes it says nothing', async () => {
    const first = { ...picked, respondedAt: '2026-11-20T15:00:00Z' };
    const now = saved(first, { venueAddress: '9 Mill Rd' });
    expect(await facts(now, chose())).toEqual(['address']);
    expect(await facts({ ...now, respondedAt: '2026-11-28T15:00:00+00:00' }, chose())).toEqual([]);
    expect(await facts({ ...now, respondedAt: '2026-11-20T15:00:00+00:00' }, chose())).toEqual(['address']);
  });

  // Dec 27: the trace says what the quote said before the first save here. That isn't always what they read.
  describe.each([
    ['changed before their yes and never published', (q: any, unread: any) => ({ ...q, ...unread })],
    ['changed by an app that keeps no trace', (q: any, unread: any) => ({ ...saved(q, { venueAddress: '9 Mill Rd' }), ...unread, acceptedAs: undefined, venueAddress: '1 Mill Rd' })],
  ])('%s, then again after it: the page they accepted wins', (_when, change) => {
    const read = { ...picked, paymentMethods: ['paypal', 'cash'] };
    const page = (lang = 'en') => chose(lang, read as any);

    it.each([
      ['cancellation', { cancellationPolicy: 'strict' }, { cancellationPolicy: 'moderate' }],
      ['payment', { paymentMethods: ['bank_transfer'] }, { paymentMethods: ['cash'] }],
      ['notes', { clientNotes: 'Load in at 3.' }, { clientNotes: 'Load in at 4.' }],
    ])('%s', async (fact, unread, later) => {
      const theirs = Object.fromEntries(Object.keys(later).map((k) => [k, (read as any)[k]]));
      for (const lang of ['en', 'it', 'es', 'fr', 'de', 'pt']) {
        await loadLocale(lang as never);
        const now = saved(change(read, unread), later);
        const d = await acceptedDifferences(now, page(lang));
        expect(d.map((x) => x.fact)).toEqual([fact]);
        const { patch, apart } = await acceptedView(now, page(lang));
        expect(patch).toEqual(theirs);
        expect(apart).toEqual([]);
        expect((await acceptedTerms(now, null, page(lang))).notes).toBe((await acceptedTerms(read, null, page(lang))).notes);
        expect(canKeep(now, page(lang), d)).toBe(true);
        h.update.mockClear();
        await keepAccepted(now, page(lang), d);
        const written = h.update.mock.calls[0][1];
        expect(JSON.stringify(written)).not.toContain(Object.values(unread).flat()[0]);
        expect(written.presentation?.acceptedAs).toBeUndefined();
        // Put right by hand: nothing to say.
        expect(await facts(saved(now, theirs), page(lang))).toEqual([]);
      }
    });

    it('deposit: put back to what they read, nothing to say', async () => {
      const had = { ...read, depositRequired: true, depositPercentage: 25, depositAmount: 600 };
      const now = saved(change(had, { depositPercentage: 50, depositAmount: 1200 }), { depositPercentage: 40, depositAmount: 960 });
      expect(await facts(now, chose('en', had as any))).toEqual(['deposit']);
      expect(await facts(saved(now, { depositPercentage: 25, depositAmount: 600 }), chose('en', had as any))).toEqual([]);
    });

    it('hotel: never written back, said with what it would be', async () => {
      const now = saved(change(read, { accommodationMode: 'client_provided' }), { accommodationMode: 'separate', accommodationRooms: 2, accommodationNights: 1 });
      const d = await acceptedDifferences(now, page());
      expect(askAboutChange(d, 'en')).toContain('Changed: Hotel. It would be: 2 rooms, 1 night, paid by the client.');
      expect(canKeep(now, page(), d)).toBe(false);
      const { patch, apart } = await acceptedView(now, page());
      expect(patch).toEqual({});
      expect(apart.map((x) => x.fact)).toEqual(['hotel']);
      expect(await facts(saved(now, { accommodationMode: 'included' }), page())).toEqual([]);
    });

    it('place: the street of a place they never read is not put beside theirs', async () => {
      const now = saved(change(read, { venueName: 'Harbor Hall', venueAddress: '5 Water St' }), { venueName: 'Pier 60', venueAddress: '60 Pier Ave' });
      const d = await acceptedDifferences(now, page());
      expect((await acceptedView(now, page())).patch).toEqual({ venueName: 'Old Mill', venueCity: 'Beacon, NY', venueAddress: undefined });
      await keepAccepted(now, page(), d);
      expect(h.update.mock.calls[0][1]).toMatchObject({ venue_name: 'Old Mill', venue_address: null });
      // Back to their place by hand, with its street: nothing to say.
      expect(await facts(saved(now, { venueName: 'Old Mill', venueAddress: '1 Mill Rd' }), page())).toEqual([]);
    });

    it.each([
      ['title', { eventName: 'Spring Party' }, { eventName: 'Summer Party' }],
      ['guests', { guestCount: 70 }, { guestCount: 90 }],
      ['event', { eventType: 'wedding' }, { eventType: 'birthday' }],
    ])('%s: Keep never writes what they never read', async (fact, unread, later) => {
      const had = { ...read, guestCount: 50, eventType: 'corporate' };
      const v = chose('en', had as any);
      const now = saved(change(had, unread), later);
      const d = await acceptedDifferences(now, v);
      expect(d.map((x) => x.fact)).toEqual([fact]);
      const fields = acceptedFields(now, v, d);
      expect(Object.values(fields)).not.toContain(Object.values(unread)[0]);
      if (canKeep(now, v, d)) expect(fields).toEqual(Object.fromEntries(Object.keys(later).map((k) => [k, (had as any)[k]])));
    });
  });

  it('a page with no word of how to pay: what the quote said before is not put in their mouth', async () => {
    const read = { ...picked, paymentMethods: [] };
    const now = saved({ ...read, paymentMethods: ['cash'] }, { paymentMethods: ['bank_transfer', 'paypal'] });
    const d = await acceptedDifferences(now, chose('en', read as any));
    expect(d.map((x) => x.fact)).toEqual(['payment']);
    expect(acceptedFields(now, chose('en', read as any), d)).not.toHaveProperty('paymentMethods', ['cash']);
  });

  it('the question says what a condition becomes, in their language', async () => {
    await loadLocale('it');
    const now = saved(picked, { cancellationPolicy: 'strict', paymentMethods: ['cash'], accommodationMode: 'none' });
    expect(askAboutChange(await acceptedDifferences(now, chose()), 'en').split('\n').slice(1, 4)).toEqual([
      'Changed: Cancellation. It would be: Strict: 50% refund up to 60 days before the event, no refund after that.',
      'Changed: How to pay. It would be: Cash.',
      'Changed: Hotel. It would be: none.',
    ]);
    const it = askAboutChange(await acceptedDifferences(now, chose('it')), 'it');
    expect(it).toContain('Sarebbe: Contanti.');
    expect(it).not.toMatch(/It would be|Strict|none/);
  });

  it('over the button that keeps it: what the page has no words for by its name, never "none"', async () => {
    const now = saved(picked, { venueName: 'Harbor Hall', cancellationPolicy: 'strict', genres: ['Jazz'] });
    expect(acceptedWords(await acceptedDifferences(now, chose()), say)).toBe('Accepted: Old Mill, Cancellation +1');
    expect(acceptedWords(await acceptedDifferences(saved(picked, { venueAddress: '9 Mill Rd', genres: ['Jazz'] }), chose()), say)).toBe('Accepted: Address, Other details');
  });

  it('put right by hand to what they accepted: not called a change', async () => {
    // Three sets before their yes, never published: they accepted two.
    const behind = { ...was, numberOfSets: 3 };
    expect(await facts(behind, version())).toEqual(['sets']);
    expect(await facts(saved(behind, { numberOfSets: 2 }), version())).toEqual([]);
  });

  it('an old summary with no conditions, a quote with none written: calm', async () => {
    const { conditions: _none, ...old } = version().snapshot;
    expect(await facts({ ...was, venueName: 'Harbor Hall' }, { snapshot: old, lang: 'en' })).toEqual(['place']);
    const bare = { ...picked, cancellationPolicy: undefined, paymentMethods: [], accommodationMode: undefined };
    expect(await facts({ ...bare, cancellationPolicy: 'moderate', paymentMethods: ['bank_transfer'], accommodationMode: 'included' }, chose('en', bare as any))).toEqual([]);
  });

  it('a quote not accepted keeps no trace', () => {
    expect(quoteUpdateRecord({ ...was, venueAddress: '9 Mill Rd' }, '', { ...was, status: 'SENT' })).not.toHaveProperty('presentation');
  });
});

// Dec 27, the last read before the first build: what Keep and the documents took away without a word.
describe('the street, the cut texts and the name', () => {
  const keep = async (now: any, v: any) => {
    const d = await acceptedDifferences(now, v);
    h.update.mockClear();
    await keepAccepted(now, v, d);
    return { d, keeps: canKeep(now, v, d), written: h.update.mock.calls[0]?.[1] ?? {}, view: await acceptedView(now, v) };
  };
  // A save by the app before 2.0 keeps nothing beside the quote.
  const before20 = (from: any, change: any) => ({ ...from, ...change });

  it.each([['2.0', saved], ['an app before 2.0', before20]])('only the city changed by %s: the street stays', async (_who, save) => {
    const now = save(was, { venueCity: 'Hudson, NY' });
    const { keeps, written, view } = await keep(now, version());
    expect(keeps).toBe(true);
    expect(written.venue_city).toBe('Beacon, NY');
    expect(written).not.toHaveProperty('venue_address');
    expect({ ...now, ...view.patch }).toMatchObject({ venueCity: 'Beacon, NY', venueAddress: '1 Mill Rd' });
    expect(view.apart).toEqual([]);
  });

  it('the city and the street changed: both go back', async () => {
    const now = saved(was, { venueCity: 'Hudson, NY', venueAddress: '9 Grand St' });
    const { keeps, written, view } = await keep(now, version());
    expect(keeps).toBe(true);
    expect(written).toMatchObject({ venue_city: 'Beacon, NY', venue_address: '1 Mill Rd' });
    expect(written.presentation?.acceptedAs).toBeUndefined();
    expect({ ...now, ...view.patch }).toMatchObject({ venueCity: 'Beacon, NY', venueAddress: '1 Mill Rd' });
    expect(view.apart).toEqual([]);
  });

  it('the country goes back with its city', async () => {
    const now = saved({ ...was, venueCountry: 'US' }, { venueCity: 'Toronto', venueCountry: 'CA' });
    const { keeps, written } = await keep(now, version());
    expect(keeps).toBe(true);
    expect(written).toMatchObject({ venue_city: 'Beacon, NY', venue_country: 'US' });
    expect(written.presentation?.acceptedAs).toBeUndefined();
    expect(written).not.toHaveProperty('venue_address');
  });

  it('the street changed after a city that was never published: the one the quote had for that venue', async () => {
    const now = saved(before20(was, { venueCity: 'Hudson, NY' }), { venueAddress: '9 Grand St' });
    const { keeps, written, view } = await keep(now, version());
    expect(keeps).toBe(true);
    expect(written).toMatchObject({ venue_city: 'Beacon, NY', venue_address: '1 Mill Rd' });
    expect(view.patch).toMatchObject({ venueCity: 'Beacon, NY', venueAddress: '1 Mill Rd' });
  });

  it('another venue, its street not known: never the other place’s beside theirs', async () => {
    const { written, view } = await keep(before20(was, { venueName: 'Harbor Hall', venueAddress: '5 Water St' }), version());
    expect(written).toMatchObject({ venue_name: 'Old Mill', venue_address: null });
    expect(view.patch).toHaveProperty('venueAddress', undefined);
  });

  const long = (n: number) => `${'Load in at the back. '.repeat(200).slice(0, n)}5pm, ask for Sam.`;

  it('a custom cancellation longer than the page: changed to another policy, the whole text goes back', async () => {
    const terms = long(590);
    const had = { ...was, cancellationPolicy: 'custom', cancellationTerms: terms };
    const v = version('en', had);
    for (const save of [saved, before20]) {
      const now = save(had, { cancellationPolicy: 'strict' });
      const { keeps, written, view } = await keep(now, v);
      expect(keeps).toBe(true);
      expect(written.cancellation_policy).toBe('custom');
      expect('cancellation_terms' in written ? written.cancellation_terms : terms).toBe(terms);
      expect({ ...now, ...view.patch }).toMatchObject({ cancellationPolicy: 'custom', cancellationTerms: terms });
    }
  });

  it('terms longer than the page, written as the cancellation text: whole', async () => {
    const terms = long(1990);
    const had = { ...was, specialTerms: undefined, cancellationPolicy: 'moderate', cancellationTerms: terms };
    const { view } = await keep(before20(had, { specialTerms: 'One parking spot.' }), version('en', had));
    expect(view.patch.specialTerms).toBe(terms);
  });

  it.each([['notes', 'clientNotes', 'client_notes', 1490], ['terms', 'specialTerms', 'special_terms', 1990]])('%s longer than the page: the whole ones, with another change too', async (_f, field, column, n) => {
    const words = long(n);
    const had = { ...was, [field]: words };
    const v = version('en', had);
    // Only the end changed: the page can't tell, nothing shorter is written.
    const tail = saved(had, { [field]: words.replace('Sam', 'Alexandra'), venueName: 'Harbor Hall' });
    const one = await keep(tail, v);
    expect(one.written).not.toHaveProperty(column);
    expect(one.view.patch).not.toHaveProperty(field);
    const start = await keep(saved(had, { [field]: `Hi. ${words}` }), v);
    expect(start.written[column]).toBe(words);
    expect((start.view.patch as any)[field]).toBe(words);
  });

  it.each(['en', 'it', 'es', 'fr', 'de', 'pt'])('a quote with no name reads its date there: never saved as its name (%s)', async (lang) => {
    await loadLocale(lang as never);
    const had = { ...was, eventName: was.clientName, respondedAt: '2026-11-20T15:00:00Z' };
    const v = version(lang, had);
    expect(v.snapshot.title).toContain('2027');
    // Named before their yes and never published, then again after it.
    const now = saved({ ...had, eventName: 'Early name' }, { eventName: 'Rooftop' });
    const { d, keeps, written } = await keep(now, v);
    expect(d.map((x) => x.fact)).toEqual(['title']);
    expect(keeps).toBe(true);
    expect(written).toMatchObject({ event_name: null });
    expect(written.presentation?.acceptedAs).toBeUndefined();
    // Named only after it: back under the client's name.
    expect((await keep(saved(had, { eventName: 'Rooftop' }), v)).written).toMatchObject({ event_name: 'Nora Patel' });
  });
});

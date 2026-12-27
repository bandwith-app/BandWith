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

import { acceptedDifferences, acceptedPatch, acceptedView, canAskClient, canKeep, keepAccepted, readAcceptedVersion } from '../acceptedVersion';
import { acceptedTerms, quoteTermsByGig } from '../contractStart';
import { buildClientQuoteSnapshot } from '../quoteLinks';
import { apartText, askAboutChange } from '../quoteVersion';
import { apartIn } from '@/lib/contractFacts';
import { loadLocale } from '@/lib/i18n';

const was = {
  id: 'q1', status: 'ACCEPTED', updatedAt: '2026-11-16T15:00:00Z', clientName: 'Nora Patel', eventName: 'Winter Party', eventDate: '2027-01-16', eventTimeStart: '20:00',
  venueName: 'Old Mill', venueCity: 'Beacon, NY', venueAddress: '1 Mill Rd', musicianCount: 4, numberOfSets: 2, setDuration: 45, clientNotes: 'Load in from the back.',
  specialTerms: 'Two parking spots.', cancellationPolicy: 'moderate', validUntil: '2026-12-10', total: 2400, subtotal: 2400, baseFee: 2400, vatRate: 0, currency: 'USD', depositRequired: false, musicians: [], customItems: [],
} as any;
const version = (lang = 'en', q = was) => ({ snapshot: buildClientQuoteSnapshot(q, lang as never), lang });

/** Each line that can be behind: what the admin changed, the fact it is, the columns "Keep" writes. */
const LINES: [string, any, string, Record<string, unknown>][] = [
  ['place', { venueName: 'Harbor Hall', venueAddress: '5 Water St' }, 'place', { venue_name: 'Old Mill', venue_address: null }],
  ['city', { venueCity: 'Hudson, NY' }, 'city', { venue_city: 'Beacon, NY', venue_address: null }],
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
    // Already received: a fact, no longer a term.
    expect((await acceptedTerms(other, 600, version('en', own))).apart).toBeUndefined();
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
    expect(askAboutChange(await acceptedDifferences(now, version('it')), 'it')).toContain('Ha accettato: Old Mill. Sarebbe: Harbor Hall.');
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
  ])('%s: the question can’t name it, so it is said', async (_what, change) => {
    expect(await canAskClient({ ...was, ...change } as never, was)).toBe('unlisted');
  });
  it('an option they picked, and then the cancellation, the payment, a hotel or the sets change: never saved in silence', async () => {
    const options = [{ id: 'o1', name: 'Trio', lineupLabel: 'Trio', grossFee: 2400, discountPercent: 0, vatRate: 0, totalWithVat: 2400, musiciansCount: 3, setsCount: 3, setDuration: 45 }];
    const picked = { ...was, includeProposalSummary: true, quoteOptions: options, acceptedOptionId: 'o1' };
    h.links[0].accepted_snapshot = { ...version('en', picked).snapshot, chosenOption: 'o1' } as never;
    for (const change of [{ cancellationPolicy: 'strict' }, { paymentMethods: ['cash'] }, { accommodationMode: 'client_provided', accommodationRooms: 2 }, { quoteOptions: [{ ...options[0], setsCount: 1 }] }]) {
      expect(await canAskClient({ ...picked, ...change } as never, picked), JSON.stringify(change)).not.toBe('same');
    }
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

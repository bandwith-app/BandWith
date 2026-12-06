/**
 * What a gig shows in public (226): the fields of its share card, of the text
 * that goes with it and of its public page. A shared card cannot be taken
 * back, so the private fields must never get there.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({
  result: { data: null as unknown, error: null as unknown },
  calls: [] as Array<{ op: string; args: unknown[] }>,
}));
vi.mock('@/lib/supabase', () => {
  const chain = () => {
    const b: Record<string, unknown> = {};
    for (const op of ['select', 'eq', 'upsert']) b[op] = (...args: unknown[]) => (db.calls.push({ op, args }), b);
    b.maybeSingle = async () => db.result;
    b.single = async () => db.result;
    return b;
  };
  return { supabase: { from: (table: string) => (db.calls.push({ op: 'from', args: [table] }), chain()) } };
});

import {
  canShareGig,
  defaultShowVenue,
  isShareableGig,
  publicGigFields,
  publicGigShortUrl,
  publicGigSource,
  publicGigUrl,
  readPublicGig,
  savePublicGig,
} from '../publicGig';

const CODE = '0123456789abcdef';
const EVT = '11111111-2222-4333-8444-555555555555';

/** A gig as the app holds it, private fields included. */
const gig = {
  id: 1,
  eventId: EVT,
  band_id: 'band-1',
  band_name: 'Velvet Static',
  title: 'Rooftop Session',
  status: 'CONFIRMED',
  eventType: 'gig',
  date: '2099-12-12',
  time: '21:00',
  location: 'Aurora Rooftop',
  venueName: 'Aurora Rooftop',
  venueCity: 'Brooklyn',
  venueAddress: '212 Water St',
  price: '1800',
  members: ['Leo Marino', 'Maya Chen'],
  color: '#000',
  notes: 'Parking in the back',
  internalNotes: 'Fee agreed by phone',
  clientName: 'Aurora Events',
  clientEmail: 'events@aurora.example',
  clientPhone: '+1 718 555 0142',
  clientCompany: 'Aurora Hospitality LLC',
  dressCode: 'All black',
  loadInTime: '17:15',
  soundcheckTime: '18:45',
  depositAmount: 450,
  memberFeeMap: { 'u-1': '275' },
};
const PRIVATE = ['1800', 'Parking', 'Fee agreed', 'Aurora Events', 'events@aurora', '555 0142', 'Hospitality', 'All black', '212 Water', '17:15', '18:45', '5:15', '6:45', '450', '275', 'Leo Marino', 'Maya Chen'];

beforeEach(() => {
  db.calls.length = 0;
  db.result = { data: null, error: null };
});

describe('the public fields of a gig', () => {
  it('reads only band, title, date, start time, venue and town', () => {
    expect(publicGigSource(gig)).toEqual({ band: 'Velvet Static', title: 'Rooftop Session', date: '2099-12-12', start: '21:00', venue: 'Aurora Rooftop', city: 'Brooklyn' });
  });

  it('nothing private reaches the card or the text that goes with it', () => {
    const { card, caption } = publicGigFields(publicGigSource(gig), { showVenue: true, code: CODE, locale: 'en-US' });
    const all = JSON.stringify(card) + caption;
    for (const secret of PRIVATE) expect(all, secret).not.toContain(secret);
  });

  it('a gig without a start time shows the day only; "TBD" is not a venue', () => {
    const source = publicGigSource({ ...gig, timeSet: false, time: '19:00', venueName: 'TBD' });
    expect(source.start).toBeNull();
    expect(source.venue).toBeNull();
    expect(publicGigFields(source, { showVenue: true, locale: 'en-US' }).card.when).toBe('Sat, Dec 12');
  });

  it("the band's current name wins over the one on the event", () => {
    expect(publicGigSource(gig, 'Velvet Static NYC').band).toBe('Velvet Static NYC');
  });
});

describe('the card and its text', () => {
  const source = publicGigSource(gig);

  it('the date fills the spot, the day and time are written for the reader', () => {
    const { card } = publicGigFields(source, { showVenue: true, code: CODE, locale: 'en-US' });
    expect(card).toMatchObject({ band: 'Velvet Static', city: 'Brooklyn', title: 'Rooftop Session', venue: 'Aurora Rooftop', month: 'DEC', day: '12' });
    expect(card.when.replace(/ /g, ' ')).toBe('Sat, Dec 12 · 9:00 PM');
    expect(card.cta).toBe('Save the date');
    expect(card.url).toBe(`bandwith.fun/g/${CODE}`);
  });

  it('in Italian: 24-hour time and the Italian month', () => {
    const { card } = publicGigFields(source, { showVenue: true, locale: 'it-IT' });
    expect(card.month).toBe('DIC');
    expect(card.when).toMatch(/12 dic · 21:00$/);
  });

  it('Show venue off: the town only, on the card and in the text', () => {
    const { card, caption } = publicGigFields(source, { showVenue: false, code: CODE, locale: 'en-US' });
    expect(card.venue).toBe('');
    expect(card.city).toBe('Brooklyn');
    expect(caption).not.toContain('Aurora Rooftop');
    expect(caption).toContain('Brooklyn');
  });

  it('the public title replaces the gig title; an empty one falls back to it', () => {
    expect(publicGigFields(source, { showVenue: true, title: '  Velvet Static on the roof ', locale: 'en-US' }).card.title).toBe('Velvet Static on the roof');
    expect(publicGigFields(source, { showVenue: true, title: '   ', locale: 'en-US' }).card.title).toBe('Rooftop Session');
    expect(publicGigFields(source, { showVenue: true, title: 'x'.repeat(120), locale: 'en-US' }).card.title).toHaveLength(80);
  });

  it('with a public page the text ends with its link; without one there is no link at all', () => {
    const open = publicGigFields(source, { showVenue: true, code: CODE, locale: 'en-US' });
    expect(open.caption.split('\n')).toEqual(['Rooftop Session · Velvet Static', expect.stringMatching(/^Sat, Dec 12 · 9:00\sPM · Aurora Rooftop, Brooklyn$/), publicGigUrl(CODE)]);
    const closed = publicGigFields(source, { showVenue: true, locale: 'en-US' });
    expect(closed.caption).not.toContain('http');
    expect(closed.card.url).toBe('bandwith.fun');
  });

  it('the shared link says where the visit came from, and nothing about who shared', () => {
    expect(publicGigUrl(CODE)).toBe(`https://bandwith.fun/g/${CODE}?utm_source=share&utm_campaign=gig`);
    expect(publicGigShortUrl(CODE)).toBe(`bandwith.fun/g/${CODE}`);
  });
});

describe('which gigs can be shared, and by whom', () => {
  const base = { status: 'CONFIRMED', eventType: 'gig', bandId: 'band-1', eventId: EVT, isPast: false };

  it("a band's confirmed gig still to come", () => {
    expect(isShareableGig(base)).toBe(true);
    expect(isShareableGig({ ...base, eventType: 'wedding' })).toBe(true);
  });

  it.each([
    ['a past gig', { isPast: true }],
    ['a quote', { status: 'QUOTE' }],
    ['a draft', { status: 'DRAFT' }],
    ['a tentative gig', { status: 'TENTATIVE' }],
    ['a completed gig', { status: 'COMPLETED' }],
    ['a rehearsal', { status: 'REHEARSAL', eventType: 'rehearsal' }],
    ['a confirmed rehearsal row', { eventType: 'rehearsal' }],
    ['a personal gig', { bandId: undefined }],
    ['a gig not saved yet', { eventId: 'draft-1' }],
  ])('never %s', (_name, change) => {
    expect(isShareableGig({ ...base, ...change })).toBe(false);
  });

  it('admins always; members once an admin made the gig public', () => {
    const link = { eventId: EVT, code: CODE, isPublic: false, title: null, showVenue: true };
    expect(canShareGig({ isAdmin: true }, null)).toBe(true);
    expect(canShareGig({ isAdmin: false }, null)).toBe(false);
    expect(canShareGig({ isAdmin: false }, link)).toBe(false);
    expect(canShareGig({ isAdmin: false }, { ...link, isPublic: true })).toBe(true);
  });

  it('a wedding, a private or a corporate gig starts with the venue off', () => {
    expect(defaultShowVenue('gig')).toBe(true);
    expect(defaultShowVenue('festival')).toBe(true);
    expect(defaultShowVenue(undefined)).toBe(true);
    for (const type of ['wedding', 'private', 'corporate']) expect(defaultShowVenue(type)).toBe(false);
  });
});

describe('the link behind the card (public_gigs)', () => {
  const row = { event_id: EVT, code: CODE, is_public: true, title: null, show_venue: false };

  it('reads the gig link', async () => {
    db.result = { data: row, error: null };
    expect(await readPublicGig(EVT)).toEqual({ state: 'ready', link: { eventId: EVT, code: CODE, isPublic: true, title: null, showVenue: false } });
    expect(db.calls[0]).toEqual({ op: 'from', args: ['public_gigs'] });
  });

  it('no link yet', async () => {
    expect(await readPublicGig(EVT)).toEqual({ state: 'ready', link: null });
  });

  it.each([{ code: '42P01', message: 'relation "public.public_gigs" does not exist' }, { code: 'PGRST205', message: "Could not find the table 'public.public_gigs' in the schema cache" }])(
    'a database without the table ($code): the card works, the public page does not',
    async (error) => {
      db.result = { data: null, error };
      expect(await readPublicGig(EVT)).toEqual({ state: 'unavailable' });
    },
  );

  it('saving never sends a code: the database makes it', async () => {
    db.result = { data: row, error: null };
    const saved = await savePublicGig(EVT, { isPublic: true, title: '  On the roof  ', showVenue: false });
    const upsert = db.calls.find((c) => c.op === 'upsert');
    expect(upsert?.args).toEqual([{ event_id: EVT, is_public: true, title: 'On the roof', show_venue: false }, { onConflict: 'event_id' }]);
    expect(saved.code).toBe(CODE);
  });

  it('an empty public title is saved as none', async () => {
    db.result = { data: row, error: null };
    await savePublicGig(EVT, { title: '   ' });
    expect(db.calls.find((c) => c.op === 'upsert')?.args[0]).toEqual({ event_id: EVT, title: null });
  });
});

// @vitest-environment jsdom
/**
 * Re-review of #734, the answer on the open gig page and the invite pop-up:
 * medium 1: a waiting answer the server would not take left a green "Going" on the open page.
 * medium 3: an inbox answer whose reply is lost was kept without its note.
 * 298 (M5): the pop-up never asks again for an answer waiting on this phone.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  answerOwnInvite: vi.fn(),
  readOwnAnswerRow: vi.fn(),
  maybeSingle: vi.fn(),
}));
vi.mock('@/lib/services/events', () => ({
  answerOwnInvite: mocks.answerOwnInvite,
  readOwnAnswerRow: mocks.readOwnAnswerRow,
  respondToEventInvite: vi.fn(),
  saveOwnAnswerNote: vi.fn(async () => ({ error: null })),
}));
vi.mock('@/lib/supabase', () => {
  const chain: any = { select: () => chain, eq: () => chain, maybeSingle: () => mocks.maybeSingle() };
  return { supabase: { from: () => chain, auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } } };
});

let q: typeof import('../syncQueue');
let r: typeof import('../rsvpQueue');
let inv: typeof import('@/lib/services/inviteResponse');

beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.readOwnAnswerRow.mockResolvedValue({ data: { id: 'm1', responded_at: null, created_at: null }, error: null });
  q = await import('../syncQueue');
  r = await import('../rsvpQueue');
  inv = await import('@/lib/services/inviteResponse');
  q.setOfflineQueueUser('marta');
});

const dropped = (eventId: string, previousStatus?: string, status = 'confirmed') =>
  ({ reason: 'refused', error: 'BW_RSVP_DATE_MOVED', mutation: { type: 'rsvp', payload: { eventId, status, previousStatus } } }) as never;

describe('medium 1: the open gig page after a sync', () => {
  it('a dropped answer of the open event: the answer before it shows again', () => {
    expect(r.pageAnswerAfterDropped([dropped('jazz', 'pending')], 'jazz')).toBe('pending');
    // Kept from the inbox with no row read: never answered.
    expect(r.pageAnswerAfterDropped([dropped('jazz')], 'jazz')).toBe('pending');
  });
  it('whatever the number dropped, and only for the open event', () => {
    expect(r.pageAnswerAfterDropped([dropped('other', 'declined'), dropped('jazz', 'pending')], 'jazz')).toBe('pending');
    expect(r.pageAnswerAfterDropped([dropped('other', 'pending')], 'jazz')).toBeNull();
    expect(r.pageAnswerAfterDropped([dropped('jazz', 'pending')], undefined)).toBeNull();
  });
  it('the server\'s row is shown when no answer of mine still waits for the event', () => {
    const rows = [{ eventId: 'jazz', status: 'declined' }];
    expect(r.pageAnswerFromServer(rows, 'jazz', [])).toBe('declined');
    expect(r.pageAnswerFromServer(rows, 'jazz', ['jazz'])).toBeNull();
    expect(r.pageAnswerFromServer(rows, 'other', [])).toBeNull();
  });
});

describe('medium 3: an inbox answer whose reply is lost', () => {
  it('is kept with its note', async () => {
    mocks.answerOwnInvite.mockResolvedValue({ data: null, error: new TypeError('Failed to fetch') });
    const answer = await inv.respondToOwnInvite('jazz', 'marta', 'declined', { source: 'event', date: '2027-01-23', time: '21:00' }, { title: 'Jazz', note: 'Out of town, ask Lena' });
    expect(answer).toEqual({ kind: 'queued' });
    expect(await r.pendingRsvps()).toEqual([expect.objectContaining({ eventId: 'jazz', status: 'declined', note: 'Out of town, ask Lena' })]);
  });
});

describe('298 (M5): whether the pop-up asks', () => {
  it('not while the answer waits on this phone: the server is not asked', async () => {
    await r.queueOwnInviteAnswer({ owner: 'marta', status: 'confirmed', meta: { eventId: 'jazz', startTime: null, seenAt: null } });
    mocks.maybeSingle.mockResolvedValue({ data: { status: 'pending' }, error: null });
    expect(await inv.invitePrompt('jazz', 'marta')).toBe('waiting');
    expect(mocks.maybeSingle).not.toHaveBeenCalled();
  });
  it('not for one answered on the server; asked for a pending one, and when it can\'t be read', async () => {
    mocks.maybeSingle.mockResolvedValue({ data: { status: 'confirmed' }, error: null });
    expect(await inv.invitePrompt('jazz', 'marta')).toBe('settled');
    mocks.maybeSingle.mockResolvedValue({ data: { status: 'pending' }, error: null });
    expect(await inv.invitePrompt('jazz', 'marta')).toBe('ask');
    mocks.maybeSingle.mockResolvedValue({ data: null, error: new Error('offline') });
    expect(await inv.invitePrompt('jazz', 'marta')).toBe('ask');
  });
});

// Walk 11, L1: the pop-up asked "Can you make it?" for a gig already played.
describe('an invitation whose night is over', () => {
  const says = (event: Record<string, unknown> | null) => mocks.maybeSingle.mockImplementation(async () => (event ? { data: { status: 'pending', ...event }, error: null } : { data: null, error: new Error('offline') }));
  const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const notice = (event_date: string, more = {}) => ({ data: { event_id: 'jazz', event_date, ...more } });
  it('closed, by the day of the event as it is now, whatever the notice says', async () => {
    says({ event_date: day(-3) });
    expect(await inv.invitePrompt('jazz', 'marta', notice(day(3)))).toBe('settled');
    says({ event_date: day(3) });
    expect(await inv.invitePrompt('jazz', 'marta', notice(day(-3)))).toBe('ask');
  });
  // Review of walk 11: at the start the check can run before the bands are loaded, so before their zones are known.
  it('its day gone on this phone, the band not loaded yet: neither asked nor closed; loaded, by the band’s clock', async () => {
    const { setBandZones } = await import('@/lib/gigTiming');
    says({ event_date: day(-1), band_id: 'b1' });
    expect(await inv.invitePrompt('jazz', 'marta', notice(day(-1)))).toBe('waiting');
    setBandZones([{ id: 'b1', time_zone: null }]);
    expect(await inv.invitePrompt('jazz', 'marta', notice(day(-1)))).toBe('settled');
    setBandZones([]);
  });
  it('a repeating rehearsal and a residency are asked as before', async () => {
    says({ event_date: day(-30), is_recurring: true });
    expect(await inv.invitePrompt('jazz', 'marta', notice(day(-30)))).toBe('ask');
    says({ event_date: day(-3) });
    expect(await inv.invitePrompt('jazz', 'marta', notice(day(-3), { residency: true, event_ids: ['jazz', 'b'] }))).toBe('ask');
  });
  it('no signal: not asked when the notice itself says a day gone by, and not closed either', async () => {
    says(null);
    expect(await inv.invitePrompt('jazz', 'marta', notice(day(-3)))).toBe('waiting');
    expect(await inv.invitePrompt('jazz', 'marta', notice(day(3)))).toBe('ask');
  });
});

describe('re-review of #734, low 3: the same answer given again', () => {
  const kept = async () => (await r.pendingRsvps()).map((p) => [p.status, p.note ?? null]);
  const answer = (status: string, note?: string) => q.enqueueMutation('rsvp', { eventId: 'jazz', membershipId: 'm1', status, ...(note ? { note } : {}) });
  it('keeps the note written with it; another answer or a new note replaces it', async () => {
    await answer('confirmed', 'I arrive at 8');
    await answer('confirmed');
    expect(await kept()).toEqual([['confirmed', 'I arrive at 8']]);
    await answer('confirmed', 'At 9, sorry');
    expect(await kept()).toEqual([['confirmed', 'At 9, sorry']]);
    await answer('declined');
    expect(await kept()).toEqual([['declined', null]]);
  });
});

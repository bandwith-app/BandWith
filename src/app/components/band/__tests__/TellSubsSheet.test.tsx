import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

// Dec 20 feedback, case 194: the gig moved, and Sam (booked, no account) was
// never told: subs on BandWith hear it in the app, Sam only by the admin's
// message. After a new date, time or place is saved, the booked subs with no
// account are listed with the message ready. Made-up band and people.

const list = vi.fn();
const results = vi.fn();
const serverSavedAt = vi.fn();
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  listDeputies: (...a: unknown[]) => list(...a),
  latestSubEmails: (...a: unknown[]) => results(...a),
  gigSavedAt: (...a: unknown[]) => serverSavedAt(...a),
}));
const opened = vi.hoisted(() => ({ urls: [] as string[] }));
const rehearsalsOf = vi.fn();
vi.mock('@/lib/services/rehearsalSubs', () => ({ subRehearsalsOfGigs: (...a: unknown[]) => rehearsalsOf(...a) }));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: vi.fn(async (u: string) => { opened.urls.push(u); }) }));

import { TellSubsSheet, changeByEmail, gigChangeForSubs, subsToTell, peopleToldCount, savedAndEmailed, savedToldMessage, savedAfterChange, type SubToTell } from '../TellSubsSheet';
import { t } from '@/lib/i18n';
import type { DeputyRequest } from '@/lib/services/deputies';

const sam = { id: 'd1', band_id: 'b1', name: 'Sam Okafor', instrument: 'bass', phone: '+12015550123', email: null, notes: null, default_fee: 200, user_id: null };
const luca = { ...sam, id: 'd2', name: 'Luca T.', user_id: 'u-luca' };
const ivo = { ...sam, id: 'd3', name: 'Ivo M.', phone: null, email: 'ivo@example.com' };
const req = (over: Partial<DeputyRequest>): DeputyRequest => ({
  id: 'r1', event_id: 'e1', deputy_id: 'd1', deputy_name: 'Sam Okafor', replaces_user_id: 'm1', role: 'Bass', fee_offered: 300, currency: 'USD',
  token: 't'.repeat(64), status: 'available', reply_note: null, responded_at: null, created_at: '2027-01-02T09:00:00Z', ...over,
});
const ctx = { bandId: 'b1', bandName: 'The Hudson Line', eventId: 'e1', eventTitle: 'Rooftop Session', dateLabel: 'Sun, Jan 24, 2027', timeLabel: '9:00 PM', venue: 'Westlight, Brooklyn' };

beforeEach(() => {
  list.mockReset().mockResolvedValue({ data: [sam, luca, ivo], error: null });
  results.mockReset().mockResolvedValue(new Map());
  serverSavedAt.mockReset().mockResolvedValue(null);
  opened.urls.length = 0;
  rehearsalsOf.mockReset().mockResolvedValue(new Map());
});

describe('194: booked subs with no account are told of a change', () => {
  it('only a new date, time or place asks to tell them', () => {
    expect(gigChangeForSubs({ event_date: '2027-01-24' })).toBe(true);
    expect(gigChangeForSubs({ start_time: '21:00' })).toBe(true);
    expect(gigChangeForSubs({ venue_name: 'Westlight' })).toBe(true);
    expect(gigChangeForSubs({ title: 'Rooftop' })).toBe(false);
    expect(gigChangeForSubs(null)).toBe(false);
  });

  it('lists booked and asked subs without an account; on-BandWith subs are not listed (M3: a pending sub counts)', async () => {
    const { data, error } = await subsToTell('b1', [
      req({}),
      req({ id: 'r2', deputy_id: 'd2', deputy_name: 'Luca T.' }),
      req({ id: 'r3', deputy_id: 'd3', deputy_name: 'Ivo M.', status: 'pending' }),
    ]);
    expect(error).toBeNull();
    expect(data.map((s) => s.deputy.name)).toEqual(['Sam Okafor', 'Ivo M.']);
    // Called off: our email goes to an asked sub too (298), so they are listed only if it did not.
    const off = await subsToTell('b1', [req({ id: 'r3', deputy_id: 'd3', deputy_name: 'Ivo M.', status: 'pending' })], 'called_off');
    expect(off.data).toEqual([]);
    expect(off.byEmail!.map((s) => s.deputy.name)).toEqual(['Ivo M.']);
  });

  it('a subs list that cannot be read is an error, never "nobody to tell"', async () => {
    list.mockResolvedValue({ data: [], error: { message: 'Failed to fetch' } });
    const { error } = await subsToTell('b1', [req({})]);
    expect(error).toBeTruthy();
  });

  it('the sheet says Sam has no account and the message carries the new date', () => {
    render(<TellSubsSheet open onClose={() => {}} ctx={ctx} subs={[{ deputy: sam, request: req({}) }]} />);
    expect(screen.getByText('Sam Okafor has no account. Send them the change.')).toBeTruthy();
    const group = screen.getByRole('group', { name: 'Message Sam Okafor' });
    fireEvent.click(within(group).getByRole('button', { name: 'Text message' }));
    const body = decodeURIComponent(opened.urls[0]);
    expect(body).toMatch(/^sms:\+12015550123/);
    expect(body).toContain('"Rooftop Session" has changed');
    expect(body).toContain('Sun, Jan 24, 2027 · 9:00 PM');
    expect(body).toContain('$300');
  });
});

describe('194 / M2: "Saved. N people told", and a gig called off', () => {
  it('counts the subs on BandWith who hear of the change in the app', async () => {
    const { data, linked } = await subsToTell('b1', [
      req({}),
      req({ id: 'r2', deputy_id: 'd2', deputy_name: 'Luca T.' }),
      req({ id: 'r3', deputy_id: 'd3', deputy_name: 'Ivo M.', status: 'pending' }),
    ]);
    expect(data).toHaveLength(2);
    expect(linked).toBe(1);
  });

  it('the people told: the lineup but me, the ones who said no or left, plus those subs', () => {
    const members = [
      { userId: 'me', status: 'confirmed' as const },
      { userId: 'u-marta', status: 'confirmed' as const },
      { userId: 'u-leo', status: 'pending' as const },
      { userId: 'u-kai', status: 'maybe' as const },
      { userId: 'u-ana', status: 'declined' as const },
      { userId: 'u-jonah', status: 'declined' as const, leftBand: true },
    ];
    expect(peopleToldCount(members, 'me', 1)).toBe(4);
    expect(savedToldMessage(4, t)).toBe('Saved. 4 people told');
    expect(savedToldMessage(1, t)).toBe('Saved. 1 person told');
    expect(savedToldMessage(0, t)).toBe('Event updated!');
    // Re-review N3: the server sends one change notice per gig in 2 minutes; a save inside that window told nobody.
    expect(savedAfterChange(4, null, 1_000, t)).toBe('Saved. 4 people told');
    expect(savedAfterChange(4, 1_000, 1_000 + 119_000, t)).toBe('Saved');
    expect(savedAfterChange(4, 1_000, 1_000 + 121_000, t)).toBe('Saved. 4 people told');
  });

  it('called off: only the booked subs we cannot reach (no account, no email) are listed', async () => {
    const { data } = await subsToTell(
      'b1',
      [req({}), req({ id: 'r2', deputy_id: 'd2', deputy_name: 'Luca T.' }), req({ id: 'r3', deputy_id: 'd3', deputy_name: 'Ivo M.', status: 'maybe' })],
      'called_off',
    );
    expect(data.map((x) => x.deputy.name)).toEqual(['Sam Okafor']);
  });

  it('called off: the sheet says the gig is off, the message says so, and the next step is a button', () => {
    const onDelete = vi.fn();
    render(
      <TellSubsSheet
        open
        onClose={() => {}}
        ctx={ctx}
        subs={[{ deputy: sam, request: req({}) }]}
        reason="called_off"
        action={{ label: 'Delete gig', danger: true, onClick: onDelete }}
      />,
    );
    expect(screen.getByText('Sam Okafor has no account. Tell them the gig is off.')).toBeTruthy();
    const group = screen.getByRole('group', { name: 'Message Sam Okafor' });
    fireEvent.click(within(group).getByRole('button', { name: 'Text message' }));
    const body = decodeURIComponent(opened.urls[0]);
    expect(body).toContain('Rooftop Session');
    expect(body).not.toContain('has changed');
    fireEvent.click(screen.getByRole('button', { name: 'Delete gig' }));
    expect(onDelete).toHaveBeenCalled();
  });
});

describe('298: a changed gig, and the subs our email already tells', () => {
  const NOW = Date.parse('2027-01-10T20:00:00Z');
  const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();
  const samToTell: SubToTell = { deputy: sam, request: req({}) };
  const ivoToTell = (over: Partial<DeputyRequest> = {}): SubToTell => ({ deputy: ivo, request: req({ id: 'r3', deputy_id: 'd3', deputy_name: 'Ivo M.', ...over }) });
  const time = { start_time: '21:00' };

  it('lists the one with no address; the one we email is not listed', async () => {
    results.mockResolvedValue(new Map([['r3', { at: ago(0), emailed: true }]]));
    const { tell, emailed } = await changeByEmail([samToTell, ivoToTell()], time, NOW);
    expect(results).toHaveBeenCalledWith(['r3'], ['changed']);
    expect(tell.map((s) => s.deputy.name)).toEqual(['Sam Okafor']);
    expect(tell[0].notEmailed).toBeFalsy();
    expect(emailed.map((s) => s.deputy.name)).toEqual(['Ivo M.']);
  });

  it('a second change that joins an email still waiting counts as emailed', async () => {
    results.mockResolvedValue(new Map([['r3', { at: ago(2), emailed: true }]]));
    expect((await changeByEmail([ivoToTell()], time, NOW)).tell).toEqual([]);
  });

  it('refused (a limit, stopped): listed, as not emailed', async () => {
    results.mockResolvedValue(new Map([['r3', { at: ago(0), emailed: false }]]));
    const { tell, emailed } = await changeByEmail([ivoToTell()], time, NOW);
    expect(tell.map((s) => [s.deputy.name, s.notEmailed])).toEqual([['Ivo M.', true]]);
    expect(emailed).toEqual([]);
  });

  it('an email of an earlier change does not count for this one', async () => {
    results.mockResolvedValue(new Map([['r3', { at: ago(60), emailed: true }]]));
    expect((await changeByEmail([ivoToTell()], time, NOW)).tell.map((s) => s.notEmailed)).toEqual([true]);
  });

  it('the phone’s clock is wrong: the email is set against the server’s own time of the save', async () => {
    const saved = Date.parse(ago(0));
    serverSavedAt.mockResolvedValue(saved);
    for (const phone of [NOW + 3 * 3600_000, NOW - 3 * 3600_000]) {
      results.mockResolvedValue(new Map([['r3', { at: ago(0), emailed: true }]]));
      expect((await changeByEmail([ivoToTell()], time, phone)).tell, 'this save’s email').toEqual([]);
      results.mockResolvedValue(new Map([['r3', { at: ago(60), emailed: true }]]));
      expect((await changeByEmail([ivoToTell()], time, phone)).tell, 'an hour old: another change’s').toHaveLength(1);
    }
    expect(serverSavedAt).toHaveBeenCalledWith('e1');
  });

  it('only the address changed: the server emails a yes, not one still asked', async () => {
    results.mockResolvedValue(new Map([['r3', { at: ago(1), emailed: true }]]));
    const address = { venue_address: '12 Pier St' };
    expect((await changeByEmail([ivoToTell()], address, NOW)).tell).toEqual([]);
    expect((await changeByEmail([ivoToTell({ status: 'pending' })], address, NOW)).tell).toHaveLength(1);
  });

  it('the answer cannot be read: everyone is listed, and nothing is claimed about an email', async () => {
    results.mockResolvedValue(null);
    const { tell, emailed } = await changeByEmail([samToTell, ivoToTell()], time, NOW);
    expect(tell.map((s) => [s.deputy.name, !!s.notEmailed])).toEqual([['Sam Okafor', false], ['Ivo M.', false]]);
    expect(emailed).toEqual([]);
  });

  it('nobody with an address: the server is not asked', async () => {
    expect((await changeByEmail([samToTell], time, NOW)).tell).toEqual([samToTell]);
    expect(results).not.toHaveBeenCalled();
  });

  it('the sheet says who we are emailing, and who we did not', () => {
    const ada = { ...ivo, id: 'd4', name: 'Ada R.' };
    render(<TellSubsSheet open onClose={() => {}} ctx={ctx} subs={[samToTell, { ...ivoToTell(), notEmailed: true }]} emailed={[{ deputy: ada, request: req({ id: 'r4' }) }]} />);
    expect(screen.getByText('We’re emailing Ada R. about the change.')).toBeTruthy();
    expect(screen.getByText('Sam Okafor has no account. Send them the change.')).toBeTruthy();
    expect(screen.getByText('We didn’t email Ivo M. Send them the change.')).toBeTruthy();
  });

  it('the toast says it too; one sub asked for two parts is one person', () => {
    expect(savedAndEmailed('Saved. 4 people told', [], t)).toBe('Saved. 4 people told');
    expect(savedAndEmailed('Saved. 4 people told', [ivoToTell(), ivoToTell({ id: 'r9' })], t)).toBe('Saved. 4 people told. We’re emailing Ivo M. about the change.');
    expect(savedAndEmailed('Event updated!', [ivoToTell(), samToTell], t)).toBe('Event updated! We’re emailing 2 subs about the change.');
  });
});

describe('A rehearsal changed (review of train 1)', () => {
  it('says "We didn’t email" only when we know it', () => {
    const at = { ...ctx, rehearsal: true };
    const ada = { ...sam, id: 'd4', name: 'Ada Park', email: 'ada@example.com' };
    const show = (sub: SubToTell) => render(<TellSubsSheet open onClose={() => {}} ctx={at} subs={[sub]} />);
    // Our emails could not be read: one may be on its way.
    const { unmount } = show({ deputy: ada, request: req({ id: 'r4' }) });
    expect(screen.getByText(`${ada.name} has no account. Send them the change.`)).toBeTruthy();
    unmount();
    show({ deputy: ada, request: req({ id: 'r4' }), notEmailed: true });
    expect(screen.getByText(`We didn’t email ${ada.name}. Send them the change.`)).toBeTruthy();
  });
});

describe('audit of #743, M1: a gig called off takes the sub’s rehearsals along', () => {
  it('the ready message says so, when there were some', async () => {
    rehearsalsOf.mockImplementation(async (deputyId: string) => new Map(deputyId === 'd1' ? [['reh', 'e1']] : []));
    const off = await subsToTell('b1', [req({})], 'called_off');
    expect(rehearsalsOf).toHaveBeenCalledWith('d1', ['e1']);
    render(<TellSubsSheet open onClose={() => {}} ctx={ctx} subs={off.data} reason="called_off" />);
    fireEvent.click(within(screen.getByRole('group', { name: 'Message Sam Okafor' })).getByRole('button', { name: 'Text message' }));
    expect(decodeURIComponent(opened.urls[0])).toContain('Its rehearsals are off for you too.');
  });

  it('says nothing about them when there were none, or for a change', async () => {
    const off = await subsToTell('b1', [req({})], 'called_off');
    render(<TellSubsSheet open onClose={() => {}} ctx={ctx} subs={off.data} reason="called_off" />);
    fireEvent.click(within(screen.getByRole('group', { name: 'Message Sam Okafor' })).getByRole('button', { name: 'Text message' }));
    expect(decodeURIComponent(opened.urls[0])).not.toContain('rehearsals');
    rehearsalsOf.mockClear();
    await subsToTell('b1', [req({})]);
    expect(rehearsalsOf).not.toHaveBeenCalled();
  });
});

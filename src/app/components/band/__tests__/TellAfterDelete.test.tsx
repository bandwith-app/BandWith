import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';

// Review of #736, M3: after a gig is deleted, the booked subs our email did
// not reach are listed; the others are not. Made-up band (New York area).

const emailed = vi.fn();
const requests = vi.fn();
const list = vi.fn();
const results = vi.fn();
const oldOff = vi.fn();
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  emailedRequests: (...a: unknown[]) => emailed(...a),
  listDeputyRequests: (...a: unknown[]) => requests(...a),
  listDeputies: (...a: unknown[]) => list(...a),
  latestSubEmails: (...a: unknown[]) => results(...a),
  oldOffEmails: (...a: unknown[]) => oldOff(...a),
}));

const gig = vi.fn();
vi.mock('@/lib/services/events', async (orig) => ({ ...(await orig<typeof import('@/lib/services/events')>()), getEvent: (...a: unknown[]) => gig(...a) }));

import { TellAfterDeleteHost, armTellAfterDelete, fireTellAfterDelete, readSubsBeforeBackOn, readSubsBeforeBackOnById, readSubsBeforeCancel, subsOfNightsOff } from '../TellAfterDelete';
import { NavProvider, emitNavigate, useNavStore, type Nav } from '@/app/nav/useNav';
import { subsToTell, type SubToTell } from '../TellSubsSheet';

const ctx = { bandId: 'b1', bandName: 'The Hudson Line', eventId: 'e1', eventTitle: 'Rooftop Session', dateLabel: 'Sat, Jan 23' };
const sub = (id: string, name: string) =>
  ({ deputy: { id: `d-${id}`, name, email: `${id}@example.com`, phone: null }, request: { id, fee_offered: null, token: null, role: null } }) as unknown as SubToTell;

beforeEach(() => {
  emailed.mockReset();
  results.mockReset().mockResolvedValue(new Map());
  oldOff.mockReset().mockResolvedValue(new Map());
});

describe('M3: deleting a gig', () => {
  it('lists only the subs not emailed, after this gig is deleted', async () => {
    emailed.mockResolvedValue(new Set(['r2']));
    render(<TellAfterDeleteHost />);
    armTellAfterDelete({ eventId: 'e1', ctx, subs: [sub('r1', 'Sam Okafor'), sub('r2', 'Nina Alvarez')] });
    await act(() => fireTellAfterDelete('another-gig'));
    expect(emailed).not.toHaveBeenCalled();
    await act(() => fireTellAfterDelete('e1'));
    expect(emailed).toHaveBeenCalledWith(['r1', 'r2'], new Map());
    expect(await screen.findByText('We didn’t email Sam Okafor. Tell them the gig is off.')).toBeTruthy();
    expect(screen.queryByText(/Nina Alvarez/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByText(/Sam Okafor/)).toBeNull());
  });

  it('everyone emailed, or nobody to email: no sheet', async () => {
    emailed.mockResolvedValue(new Set(['r1']));
    render(<TellAfterDeleteHost />);
    armTellAfterDelete({ eventId: 'e1', ctx, subs: [sub('r1', 'Sam Okafor')] });
    await act(() => fireTellAfterDelete('e1'));
    armTellAfterDelete({ eventId: 'e1', ctx, subs: [] });
    await act(() => fireTellAfterDelete('e1'));
    expect(emailed).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

// #731 with #736: Cancel gig (75) keeps the gig; its booked subs still hear it is off (194).
describe('cancelling a gig', () => {
  const deputy = (id: string, name: string, extra: object = {}) => ({ id, name, email: null, phone: null, user_id: null, ...extra });
  const request = (id: string, deputy_id: string, status = 'available') => ({ id, deputy_id, status, closed_reason: null, fee_offered: null, token: null, role: null });
  const booked = () => {
    requests.mockResolvedValue({ data: [request('r1', 'd1'), request('r2', 'd2'), request('r3', 'd3'), request('r4', 'd4', 'declined')], error: null });
    list.mockResolvedValue({
      data: [
        deputy('d1', 'Sam Okafor'), // no address
        deputy('d2', 'Nina Alvarez', { email: 'nina@example.com' }), // our email
        deputy('d3', 'Leo Park', { user_id: 'u-leo' }), // an account: the app tells them
        deputy('d4', 'Ivy Chen'), // said no
      ],
      error: null,
    });
  };

  it('lists the subs our email did not reach once it is off, and says so (no toast over the sheet)', async () => {
    booked();
    emailed.mockResolvedValue(new Set(['r2']));
    render(<TellAfterDeleteHost />);
    const tell = await readSubsBeforeCancel(ctx);
    expect(emailed).not.toHaveBeenCalled(); // decided only once the gig is off
    let said = '';
    await act(async () => { said = await tell(); });
    expect(said).toBe('asked');
    expect(await screen.findByText('We didn’t email Sam Okafor. Tell them the gig is off.')).toBeTruthy();
    for (const n of [/Nina Alvarez/, /Leo Park/, /Ivy Chen/]) expect(screen.queryByText(n)).toBeNull();
  });

  // Second integration review, M1: off, back on (told by hand) and off again within 10 minutes: the
  // server sends no second "off", and the first one read as if it had gone now.
  it('off again right after: the email of the first time is not this one', async () => {
    booked();
    oldOff.mockResolvedValue(new Map([['r2', '1']]));
    emailed.mockResolvedValue(new Set(['r2']));
    await (await readSubsBeforeCancel(ctx))();
    expect(emailed).toHaveBeenCalledWith(['r2'], new Map([['r2', '1']]));
    // Unread (or 292 not there yet): the gig is still called off, its subs listed.
    oldOff.mockResolvedValue(null);
    expect(await (await readSubsBeforeCancel(ctx))()).toBe('asked');
  });

  it('everyone reached: no sheet, so the toast has its Undo; unread is never "nobody to tell"', async () => {
    booked();
    emailed.mockResolvedValue(new Set(['r1', 'r2']));
    list.mockResolvedValue({ data: [deputy('d2', 'Nina Alvarez', { email: 'nina@example.com' })], error: null });
    render(<TellAfterDeleteHost />);
    expect(await (await readSubsBeforeCancel(ctx))()).toBe('none');
    requests.mockResolvedValue({ data: [], error: { message: 'x' } });
    expect(await (await readSubsBeforeCancel(ctx))()).toBe('unread');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

// Integration review M2: "Put the gig back" and Undo said "The lineup is told" while a
// booked sub whose email was refused went on believing the gig is off.
describe('putting the gig back', () => {
  type Row = { at: string; emailed: boolean };
  const booked = (email: string | null = null) => {
    requests.mockResolvedValue({ data: [{ id: 'r1', deputy_id: 'd1', status: 'available', closed_reason: null, fee_offered: null, token: 'tok', role: 'Bass' }], error: null });
    list.mockResolvedValue({ data: [{ id: 'd1', name: 'Sam Okafor', email, phone: null, user_id: null }], error: null });
  };
  /** What the server has before and after the gig is on. */
  const mails = (before: { changed?: Row; cancelled?: Row }, after: { changed?: Row; cancelled?: Row }) => {
    let on = false;
    results.mockReset().mockImplementation(async (_ids: string[], kinds: string[]) => {
      const row = (on ? after : before)[kinds[0] as 'changed'];
      return new Map(row ? [['r1', row]] : []);
    });
    return () => { on = true; };
  };
  const putBack = async (turnOn: () => void) => {
    render(<TellAfterDeleteHost />);
    const tell = await readSubsBeforeBackOn(ctx);
    turnOn();
    let said = '';
    await act(async () => { said = await tell(); });
    return said;
  };
  const LINE = 'We didn’t email Sam Okafor. Tell them the gig is back on.';

  it('our email refused: listed, with the message ready', async () => {
    booked();
    expect(await putBack(mails({ cancelled: { at: '1', emailed: false } }, { cancelled: { at: '1', emailed: false }, changed: { at: '2', emailed: false } }))).toBe('asked');
    expect(await screen.findByText(LINE)).toBeTruthy();
  });

  // "Put the gig back" on the message of an Edit page whose gig was cancelled meanwhile: only its id is at hand.
  it('from a message, with only the gig’s id: listed too; the gig not read, said', async () => {
    booked();
    const turnOn = mails({ cancelled: { at: '1', emailed: false } }, { cancelled: { at: '1', emailed: false }, changed: { at: '2', emailed: false } });
    gig.mockResolvedValue({ data: { id: 'e1', band_id: 'b1', title: 'Rooftop Session', event_date: '2027-01-23', start_time: '20:00:00', venue_name: 'The Loft' }, error: null });
    render(<TellAfterDeleteHost />);
    const tell = await readSubsBeforeBackOnById('e1', () => 'The Hudson Line');
    turnOn();
    await act(async () => { expect(await tell()).toBe('asked'); });
    expect(await screen.findByText(LINE)).toBeTruthy();
    gig.mockResolvedValue({ data: null, error: new Error('no') });
    expect(await (await readSubsBeforeBackOnById('e1', () => undefined))()).toBe('unread');
  });

  it('refused again within 10 minutes of the same refusal (not written twice): listed all the same', async () => {
    booked();
    const old = { at: '0', emailed: false };
    expect(await putBack(mails({ changed: old, cancelled: { at: '1', emailed: false } }, { changed: old, cancelled: { at: '1', emailed: false } }))).toBe('asked');
  });

  it('a change refused, then "off" emailed all the same, then back on: listed (second review, L1)', async () => {
    booked('sam@example.com');
    const old = { at: '1', emailed: false };
    expect(await putBack(mails({ changed: old, cancelled: { at: '2', emailed: true } }, { changed: old, cancelled: { at: '2', emailed: true } }))).toBe('asked');
  });

  it('emailed, or the cancel stopped before anyone read it: nothing to do', async () => {
    booked('sam@example.com');
    expect(await putBack(mails({ cancelled: { at: '1', emailed: true } }, { changed: { at: '2', emailed: true } }))).toBe('none');
    expect(await putBack(mails({ changed: { at: '0', emailed: false } }, { changed: { at: '0', emailed: false } }))).toBe('none');
    expect(screen.queryByText(LINE)).toBeNull();
  });

  it('the subs or our emails could not be read: said', async () => {
    booked();
    results.mockReset().mockResolvedValue(null);
    expect(await (await readSubsBeforeBackOn(ctx))()).toBe('unread');
    requests.mockResolvedValue({ data: [], error: { message: 'x' } });
    results.mockResolvedValue(new Map());
    expect(await (await readSubsBeforeBackOn(ctx))()).toBe('unread');
  });
});

// Integration review M3: End early told nobody about the booked subs it could not email.
describe('ending a residency early', () => {
  it('each sub once, with only the nights that are off and not emailed', async () => {
    const req = (id: string, event_id: string) => ({ id, event_id, deputy_id: 'd1', status: 'available', closed_reason: null }) as never;
    list.mockResolvedValue({ data: [{ id: 'd1', name: 'Sam Okafor', email: 'sam@example.com', phone: null, user_id: null }], error: null });
    emailed.mockResolvedValue(new Set(['r2']));
    const off = new Map(['n1', 'n2', 'n3'].map((n) => [n, { title: 'Blue Lantern', dateLabel: n }]));
    const subs = await subsOfNightsOff(await subsToTell('b1', [req('r1', 'n1'), req('r2', 'n2'), req('r3', 'n3'), req('r4', 'kept')], 'called_off'), off);
    expect(emailed).toHaveBeenCalledWith(['r1', 'r2', 'r3'], new Map());
    expect(subs!.map((s) => [s.deputy.name, s.gigs!.map((g) => g.dateLabel)])).toEqual([['Sam Okafor', ['n1', 'n3']]]);
    expect(await subsOfNightsOff({ data: [], error: { message: 'x' } }, off)).toBeNull();
  });
});

// Review of train 2: the sheet lay over the gig a notification opened, which was read and could not be seen.
describe('a notification tapped over the sheet', () => {
  let nav: Nav;
  const App = ({ front = false }: { front?: boolean }) => {
    nav = useNavStore();
    return <NavProvider value={nav}><TellAfterDeleteHost front={front} /></NavProvider>;
  };
  const sheet = () => screen.queryByText('We didn’t email Sam Okafor. Tell them the gig is off.');
  const start = async () => {
    emailed.mockResolvedValue(new Set());
    const view = render(<App />);
    armTellAfterDelete({ eventId: 'e1', ctx, subs: [sub('r1', 'Sam Okafor')] });
    await act(() => fireTellAfterDelete('e1'));
    await waitFor(() => expect(sheet()).toBeTruthy());
    return view;
  };

  it('its gig is in front; Back brings the message to send back', async () => {
    await start();
    act(() => { emitNavigate('Home'); nav.inFront(() => nav.openDetail('event', 'gig')); });
    expect(sheet()).toBeNull();
    act(() => void nav.back());
    expect(sheet()).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(sheet()).toBeNull());
  });

  it('left through the menu instead, the message is there in the new section', async () => {
    await start();
    act(() => { emitNavigate('Home'); nav.inFront(() => nav.openDetail('event', 'gig')); });
    act(() => nav.go('Events', { force: true }));
    expect(sheet()).toBeTruthy();
  });

  it('another tab, or a form or poll outside the pages, comes in front too', async () => {
    const view = await start();
    act(() => { emitNavigate('Home'); nav.openTab('Events'); });
    expect(sheet()).toBeNull();
    act(() => void nav.back());
    expect(sheet()).toBeTruthy();
    view.rerender(<App front />);
    expect(sheet()).toBeNull();
    view.rerender(<App />);
    expect(sheet()).toBeTruthy();
  });

  it('opened from a gig already on screen, it shows', async () => {
    render(<App />);
    act(() => nav.openDetail('event', 'gig'));
    emailed.mockResolvedValue(new Set());
    armTellAfterDelete({ eventId: 'e1', ctx, subs: [sub('r1', 'Sam Okafor')] });
    await act(() => fireTellAfterDelete('e1'));
    await waitFor(() => expect(sheet()).toBeTruthy());
  });
});

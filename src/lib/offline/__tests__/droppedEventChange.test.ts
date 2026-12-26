/**
 * Audit 12-15 C-17: an offline gig edit the server kept refusing was thrown
 * away with a toast ("Couldn't save 1 offline change") that named nothing.
 * Now it's kept in the "Not saved" list, by gig and fields, to do again.
 * Made-up New York area gigs.
 */
import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { t } from '@/lib/i18n';
import { changedMeanwhile, notSavedOnGig, setlistNotSavedOnGig, refusedEventChange, refusedReason, eventChangeText } from '../droppedEventChange';
import { keepRefused, readRefusedLiveOps } from '@/lib/liveOutbox';
import { RefusedLiveChanges, refusedText } from '@/app/components/settings/RefusedLiveChanges';
import { WaitingChangesTag } from '@/app/components/event/WaitingChangesTag';
import type { DroppedMutation } from '../syncQueue';
import app from '@/app/AuthenticatedApp.tsx?raw';

const dropped = (type: 'create_event' | 'update_event' | 'delete_event', payload: Record<string, unknown>): DroppedMutation => ({
  mutation: { id: 'm1', type, timestamp: 1, retryCount: 5, payload },
  error: 'permission denied',
  reason: 'max_retries',
});

beforeEach(() => localStorage.clear());

describe('a refused offline gig change, kept (C-17)', () => {
  it('names the gig from the loaded list and says what changed', () => {
    const op = refusedEventChange(dropped('update_event', { eventId: 'e1', updates: { start_time: '21:00', venue_name: 'The Loft' } }), t, (id) =>
      id === 'e1' ? 'Friday at The Loft' : undefined,
    );
    expect(op).toMatchObject({ kind: 'eventChange', action: 'update', eventId: 'e1', title: 'Friday at The Loft' });
    expect(eventChangeText(op, t)).toBe('Friday at The Loft · start time: 9 PM · venue: The Loft');
  });

  it('a new gig, a deleted one, and a lineup-only change', () => {
    expect(eventChangeText(refusedEventChange(dropped('create_event', { eventData: { title: 'Hoboken wedding', event_date: '2027-06-12' } }), t, () => undefined), t)).toBe(
      'New: Hoboken wedding · date: 2027-06-12',
    );
    expect(eventChangeText(refusedEventChange(dropped('delete_event', { eventId: 'e9' }), t, () => 'Brooklyn bar night'), t)).toBe('Deleting Brooklyn bar night');
    expect(
      eventChangeText(refusedEventChange(dropped('update_event', { eventId: 'e3', updates: {}, extrasOnly: true, extras: { members: [] } }), t, () => undefined), t),
    ).toBe('A gig or rehearsal · lineup, setlist or to-dos');
  });

  it('to-dos: the ones added or renamed are there to copy, whole', () => {
    const text = (extras: object) => eventChangeText(refusedEventChange(dropped('update_event', { eventId: 'e1', updates: {}, extras }), t, () => 'Friday at The Loft'), t);
    const drafts = [{ id: 't1', title: 'Rent the PA and two monitors', was: { title: 'Rent PA' } }, { id: 't2', title: 'Book van', was: { title: 'Book van' } }, { title: 'Print setlists ' }, { title: ' ' }];
    expect(text({ tasks: { drafts, originalIds: ['t1', 't2'] } })).toBe('Friday at The Loft · to-dos: Rent the PA and two monitors, Print setlists');
    expect(text({ tasks: { drafts, originalIds: [] }, setlist: {} })).toBe('Friday at The Loft · to-dos: Rent the PA and two monitors, Print setlists · lineup, setlist or to-dos');
    expect(text({ tasks: { drafts: [{ title: 'Print setlists' }], originalIds: ['t1'] } })).toBe('Friday at The Loft · to-dos: Print setlists · lineup, setlist or to-dos');
    expect(text({ tasks: { drafts: [{ id: 't2', title: 'Book van', assigneeIds: ['leo'], was: { title: 'Book van', assigneeIds: ['ann'] } }, { title: 'Print setlists' }], originalIds: ['t2'] } })).toBe('Friday at The Loft · to-dos: Print setlists · lineup, setlist or to-dos');
    expect(text({ tasks: { drafts: [], originalIds: ['t1'] } })).toBe('Friday at The Loft · lineup, setlist or to-dos');
  });

  it('goes in the same "Not saved" list as Live, with its words to copy', () => {
    const op = refusedEventChange(dropped('update_event', { eventId: 'e1', updates: { title: 'Friday at The Loft', fee: 1200 } }), t, () => undefined);
    expect(keepRefused('u1', op, 'refused')).toBe(true);
    const [kept] = readRefusedLiveOps('u1');
    expect(kept.kind).toBe('eventChange');
    expect(refusedText(kept, t)).toBe('Friday at The Loft · title: Friday at The Loft · fee: 1200');
  });
});

describe('gap b: an offline fee edit refused because someone else changed the fees', () => {
  const long = 'The client paid part of it in cash on the day, so we agreed on a round number';
  const refused = (payload: Record<string, unknown>): DroppedMutation => ({
    mutation: { id: 'm1', type: 'update_event', timestamp: 1, retryCount: 0, payload: { eventId: 'e1', ...payload } },
    error: 'Changed elsewhere. Reload to see the latest.', reason: 'refused', changed: 'fee',
  });
  const text = (d: DroppedMutation) => eventChangeText(refusedEventChange(d, t, () => 'Friday at The Loft'), t);

  it('keeps every fee typed, by name, and the whole reason', () => {
    expect(text(refused({
      updates: { fee: 1050, internal_notes: `Load in at the back\nFee vs quote: ${long}` },
      feeSave: { requestId: 'r', expectedFee: 1000, symbol: '$', members: [{ user_id: 'a', expected: 300, fee: 300, name: 'Marta Ruiz' }, { user_id: 'b', expected: 200, fee: 250, name: 'Leo Park' }] },
    }))).toBe(`Friday at The Loft · fee: $1050 · Leo Park: $250 · why it differs from the quote: ${long}`);
  });

  it('a fee to be discussed, and a lineup set in the same sheet', () => {
    expect(text(refused({ updates: { fee: 0, payment_status: 'tbd' }, feeSave: { requestId: 'r', expectedFee: 1000, members: [] } }))).toBe('Friday at The Loft · fee: TBD');
    expect(text(refused({
      updates: {}, extrasOnly: true, extras: { lineup: [], lineupBase: [], lineupOnlyNew: true },
      feeSave: { requestId: 'r', symbol: '$', members: [{ user_id: 'b', expected: 200, fee: 250, name: 'Leo Park' }], lineup: [{ user_id: 'b', name: 'Leo Park' }, { user_id: 'c', name: 'Sam Ortiz' }] },
    }))).toBe('Friday at The Loft · Leo Park: $250 · lineup: Leo Park, Sam Ortiz');
  });

  it('review M5: the fee typed for someone added in the same sheet is kept too', () => {
    expect(text(refused({
      updates: {}, extrasOnly: true,
      extras: { lineup: [{ user_id: 'b', fee: 250 }, { user_id: 'c', fee: 180 }], lineupBase: ['b'], lineupOnlyNew: true },
      feeSave: { requestId: 'r', symbol: '$', members: [{ user_id: 'b', expected: 200, fee: 250, name: 'Leo Park' }], lineup: [{ user_id: 'b', name: 'Leo Park' }, { user_id: 'c', name: 'Sam Ortiz' }] },
    }))).toBe('Friday at The Loft · Leo Park: $250 · Sam Ortiz: $180 · lineup: Leo Park, Sam Ortiz');
  });

  it('review M1: the same save refused twice (the app closed in between) is kept once, with the gig named by the save', () => {
    const d = refused({ updates: { fee: 1050 }, feeSave: { requestId: 'r1', title: 'Friday at The Loft', expectedFee: 1000, members: [] } });
    const op = refusedEventChange(d, t, () => undefined);
    expect(op.title).toBe('Friday at The Loft');
    expect(keepRefused('u1', op, 'refused', 'changed')).toBe(true);
    expect(keepRefused('u1', op, 'refused', 'changed')).toBe(true);
    expect(readRefusedLiveOps('u1')).toHaveLength(1);
  });

  it('review L3: two fee changes of the same gig refused: the toast still says why; anything else in it, it does not', () => {
    const one = refused({ updates: { fee: 1050 }, feeSave: { requestId: 'r1', members: [] } });
    const two = refused({ updates: { fee: 1070 }, feeSave: { requestId: 'r2', members: [] } });
    const title = (id: string) => (id === 'e1' ? 'Friday at The Loft' : undefined);
    expect(changedMeanwhile('fee', [one, two], t, title)).toBe('Friday at The Loft');
    expect(changedMeanwhile('fee', [one, dropped('delete_event', { eventId: 'e1' })], t, title)).toBeNull();
    expect(changedMeanwhile('fee', [], t, title)).toBeNull();
    // Cancelled meanwhile: its own words, never the fees'.
    const off = { ...refused({ updates: { title: 'Friday at The Loft' } }), changed: 'cancelled' as const };
    expect(changedMeanwhile('cancelled', [off], t, title)).toBe('Friday at The Loft');
    expect(changedMeanwhile('fee', [off], t, title)).toBeNull();
    expect(changedMeanwhile('cancelled', [off, one], t, title)).toBeNull();
    expect([refusedReason(off), refusedReason(one)]).toEqual(['cancelled', 'changed']);
  });

  it('review 2: one gig renamed and its fee, refused together, is one gig; two gigs with the same title are two', () => {
    const off = (payload: Record<string, unknown>) => ({ ...refused(payload), changed: 'cancelled' as const });
    const fees = off({ updates: { fee: 1050 }, feeSave: { requestId: 'r1', title: 'Friday late set', members: [] } });
    const row = off({ updates: { title: 'Friday late set' } });
    const title = (id: string) => (id === 'e1' || id === 'e2' ? 'Friday at The Loft' : undefined);
    expect(changedMeanwhile('cancelled', [fees, row], t, title)).toBe('Friday at The Loft');
    const other = { ...dropped('update_event', { eventId: 'e2', updates: { notes: 'x' } }), changed: 'cancelled' as const };
    const mine = off({ updates: { notes: 'y' } });
    expect(changedMeanwhile('cancelled', [mine, other], t, title)).toBeNull();
  });

  it('Settings and the gig’s tag both say why', () => {
    const op = refusedEventChange(refused({ updates: { fee: 1050 }, feeSave: { requestId: 'r', expectedFee: 1000, members: [] } }), t, () => 'Friday at The Loft');
    expect(keepRefused('u1', op, 'refused', 'changed')).toBe(true);
    const why = 'Someone else changed the fees of this gig meanwhile, so yours weren’t saved.';
    const settings = render(React.createElement(RefusedLiveChanges, { userId: 'u1' }));
    expect(settings.getByText(why)).toBeTruthy();
    settings.unmount();
    const tag = render(React.createElement(WaitingChangesTag, { userId: 'u1' }));
    fireEvent.click(tag.getByText('1 change wasn’t saved'));
    expect(tag.getByText(why)).toBeTruthy();
    expect(tag.queryByText('The server didn’t accept it.')).toBeNull();
  });
});

describe('a refused lineup names only what was refused', () => {
  it('its invite and its notice are not a setlist or to-dos (review 4)', () => {
    const op = refusedEventChange(dropped('update_event', { eventId: 'e1', updates: {}, extras: {
      lineup: [{ user_id: 'cy', fee: 150 }], lineupBase: [], lineupOnlyNew: true,
      lineupSheet: { title: 'Friday at The Loft', symbol: '$', names: [{ user_id: 'cy', name: 'Cy' }] },
      invite: { bandId: 'b1' }, removal: { bandId: 'b1', ids: [] },
    } }), t, () => 'Friday at The Loft');
    expect(op.fields).toEqual(['Cy: $150', 'lineup: Cy']);
  });
  it('only the notices left: says it was they that were not sent (review 5)', () => {
    const op = refusedEventChange(dropped('update_event', { eventId: 'e1', updates: {}, extrasOnly: true, extras: { removal: { bandId: 'b1', ids: ['sam'] } } }), t, () => 'Friday at The Loft');
    expect(op.fields).toEqual(['the notice to who was taken off the lineup was not sent']);
  });
});

describe('only gig and rehearsal changes go to "Not saved"', () => {
  it('an invite answer in the same queue is not an event change', async () => {
    const { isEventMutation } = await import('../droppedEventChange');
    expect(['create_event', 'update_event', 'delete_event'].every(isEventMutation)).toBe(true);
    expect(isEventMutation('rsvp')).toBe(false);
  });
});

describe('where a failed change is picked up', () => {
  const tt = (key: string, vars: Record<string, string | number> = {}) => key.replace(/\{(\w+)\}/g, (_, k) => String(vars[k]));
  const titleOf = (id: string) => (id === 'e1' || id === 'e2' ? 'Friday at The Loft' : undefined);
  const d = (type: string, eventId: string | undefined, kept = true) => ({ kept, mutation: { id: 'm', type, payload: { eventId } } }) as never;

  it('one gig: its own page’s button, not a path through Settings', () => {
    expect(notSavedOnGig([d('cancel_gig', 'e1')], 1, tt, titleOf)).toBe('“1 change wasn’t saved” on its page');
    expect(notSavedOnGig([d('update_event', 'e1')], 3, tt, titleOf)).toBe('“3 changes weren’t saved” on its page');
  });

  it('two gigs, a new one, one no longer here or nothing kept: the list in Settings', () => {
    expect(notSavedOnGig([d('update_event', 'e1'), d('update_event', 'e2')], 2, tt, titleOf)).toBeNull();
    expect(notSavedOnGig([d('create_event', 'e1')], 1, tt, titleOf)).toBeNull();
    expect(notSavedOnGig([d('update_event', 'gone')], 1, tt, titleOf)).toBeNull();
    expect(notSavedOnGig([d('update_event', 'e1', false)], 1, tt, titleOf)).toBeNull();
  });

  it('a refused gig setlist: that gig’s button too', () => {
    const op = (eventId?: string, kind = 'gigSetlist') => ({ kind, eventId });
    expect(setlistNotSavedOnGig([op('e1')], tt, titleOf)).toBe('“1 change wasn’t saved” on its page');
    expect(setlistNotSavedOnGig([op('gone'), op('e2'), op(undefined, 'note')], tt, titleOf)).toBe('“3 changes weren’t saved” on its page');
    expect(setlistNotSavedOnGig([op('gone')], tt, titleOf)).toBeNull();
    expect(setlistNotSavedOnGig([], tt, titleOf)).toBeNull();
  });
});

describe('the toasts of a change that could not be saved', () => {
  it('the setlist one names the gig’s button, and a full list opens with one tap', () => {
    const listener = app.slice(app.indexOf('const onRefused = '), app.indexOf('window.addEventListener(LIVE_REFUSED_EVENT, onRefused)'));
    expect(listener).toContain('setlistNotSavedOnGig(readRefusedLiveOps(user?.id)');
    // The gig's setlist, its fees, and something deleted that somebody else changed meanwhile.
    expect(listener.match(/action: review/g)).toHaveLength(3);
    expect(listener).toContain("openSettingsRef.current('offline')");
  });
});

/**
 * Audit 12-15 C-18: "You're offline · 3 changes waiting for signal" couldn't
 * be tapped, so nobody could check whether their edit was among them. The
 * words open "Waiting on this device": each change by name, chat messages,
 * and Send now. Made-up New York area gigs.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { t } from '@/lib/i18n';

const pending = vi.fn();
const unread = vi.fn(async () => 0);
vi.mock('@/lib/offline/syncQueue', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/offline/syncQueue')>()),
  getPendingMutations: () => pending(),
  unreadableWaiting: () => unread(),
  subscribeToSyncQueue: () => () => undefined,
}));
vi.mock('@/lib/offline/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/offline/storage')>()),
  readChatOutboxCount: async () => 2,
}));
vi.mock('@/lib/liveOutbox', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/liveOutbox')>()),
  readLiveOutbox: () => [{ kind: 'note', id: 'n1', songId: 's1', anchor: { type: 'song' }, body: 'capo 2', isNew: true }],
}));

import { waitingItems, WaitingOnPhoneSheet } from '../WaitingOnPhoneSheet';
import { setEventTitles } from '@/lib/offline/droppedEventChange';
import { OfflineBanner, AppOfflineBanner } from '../OfflineBanner';

const MUTATIONS = [
  { id: 'm1', type: 'create_event', timestamp: 1, retryCount: 0, payload: { eventData: { title: 'Friday at The Loft' } } },
  { id: 'm2', type: 'update_event', timestamp: 2, retryCount: 0, payload: { eventId: 'e2', updates: { title: 'Hoboken wedding' } } },
  { id: 'm3', type: 'update_event', timestamp: 3, retryCount: 0, payload: { eventId: 'e3', updates: {}, extrasOnly: true } },
  { id: 'm4', type: 'delete_event', timestamp: 4, retryCount: 0, payload: { eventId: 'e4' } },
] as never[];

describe('what waits on this phone (C-18)', () => {
  it('names each change', () => {
    const items = waitingItems(MUTATIONS, [{ kind: 'order', setlistId: 'l1', rows: [], before: [] }, { kind: 'setKey', rowId: 'r1', title: 'Ferry Lights', own: 'C', was: null, key: 'D' }] as never[], t);
    expect(items.map((i) => i.text)).toEqual([
      'New: Friday at The Loft',
      'Changed: Hoboken wedding',
      'Changes to a gig or rehearsal',
      'A gig or rehearsal deleted',
      'A new setlist order',
      'Key in this setlist: D, Ferry Lights',
    ]);
  });

  it('a change of a newer version is said as that, not as a setlist (Dec 27)', () => {
    const items = waitingItems([{ id: 'n', type: 'swap_rooms', timestamp: 1, retryCount: 0, payload: { eventId: 'e' } }] as never[], [], t);
    expect(items.map((i) => i.text)).toEqual(['A change from a newer version of the app. Update the app to send it.']);
  });

  it('songs, setlists and answers by name, never as a gig deleted (Dec 23)', () => {
    const m = (type: string, payload: object) => ({ id: type, type, timestamp: 1, retryCount: 0, payload });
    const items = waitingItems([
      m('edit_song', { songId: 's', title: 'Ferry Lights' }),
      m('create_song', { clientId: 'c', row: { title: 'Brooklyn Bridge Blues' } }),
      m('create_setlist', { setlistId: 'l', name: 'Asbury Park Friday' }),
      m('save_setlist', { setlistId: 'l2', name: 'Rooftop Set' }),
      m('edit_song', { songId: 's2' }),
      m('rsvp', { eventId: 'e' }),
    ] as never[], [], t);
    expect(items.map((i) => [i.group, i.text])).toEqual([
      ['repertoire', 'Changed: Ferry Lights'],
      ['repertoire', 'New: Brooklyn Bridge Blues'],
      ['repertoire', 'New: Asbury Park Friday'],
      ['repertoire', 'Changed: Rooftop Set'],
      ['repertoire', 'Song changes'],
      ['event', 'Your answer to an invite'],
    ]);
  });

  it('says which gig or rehearsal, with its day; several changes of one are one line that counts them', () => {
    const title: Record<string, string> = { e1: 'Rooftop Session', e2: 'Rooftop Session' };
    setEventTitles((id) => title[id], (id) => ({ e1: '2026-12-26', e2: '2027-01-02' })[id]);
    const m = (type: string, payload: object, id = type) => ({ id, type, timestamp: 1, retryCount: 0, payload });
    const items = waitingItems([
      m('update_event', { eventId: 'e1', updates: { notes: 'Load in from the alley' } }, 'a'),
      m('update_event', { eventId: 'e2', updates: {} }, 'b'),
      m('update_event', { eventId: 'e1', updates: { title: 'Rooftop Session at sunset' } }, 'c'),
      m('delete_event', { eventId: 'e2' }),
      m('rsvp', { eventId: 'e2' }),
      m('pack_gear', { gigId: 'e2', itemId: 'amp' }),
    ] as never[], [{ kind: 'order', setlistId: 'l1', eventId: 'e1', rows: [], before: [] }, { kind: 'order', setlistId: 'l2', rows: [], before: [] }] as never[], t);
    setEventTitles(() => undefined);
    expect(items.map((i) => i.text)).toEqual([
      'Changed: Rooftop Session at sunset · Sat, Dec 26 · 2 changes',
      'Changed: Rooftop Session · Sat, Jan 2',
      'Deleted: Rooftop Session · Sat, Jan 2',
      'Your answer to Rooftop Session · Sat, Jan 2',
      '1 tick on a gig’s gear: Rooftop Session · Sat, Jan 2',
      'A new setlist order: Rooftop Session · Sat, Dec 26',
      'A new setlist order',
    ]);
  });

  it('ticks on a gig’s gear (310): one line, however many', () => {
    const tick = (id: string) => ({ id, type: 'pack_gear', timestamp: 1, retryCount: 0, payload: { gigId: 'e1', itemId: id, packed: true, at: 1 } });
    expect(waitingItems([tick('a')] as never[], [], t).map((i) => i.text)).toEqual(['1 tick on a gig’s gear']);
    expect(waitingItems([tick('a'), tick('b'), MUTATIONS[3]] as never[], [], t).map((i) => i.text)).toEqual(['A gig or rehearsal deleted', '2 ticks on a gig’s gear']);
  });

  it('the bar alone, with nothing to open: plain words, no button', () => {
    render(<OfflineBanner isOnline={false} wasOffline={false} pendingCount={2} />);
    expect(screen.queryByRole('button', { name: /waiting for signal/ })).toBeNull();
  });

  it("the app's bar: a tap on the words lists the changes, the chat messages and Send now", async () => {
    pending.mockResolvedValue(MUTATIONS.slice(0, 2));
    const sync = vi.fn();
    render(<AppOfflineBanner userId="u1" isOnline={false} wasOffline={false} pendingCount={2} onSyncNow={sync} />);
    fireEvent.click(screen.getByRole('button', { name: /changes waiting for signal/ }));
    expect(await screen.findByText('Waiting on this device')).toBeTruthy();
    expect(await screen.findByText('New: Friday at The Loft')).toBeTruthy();
    expect(screen.getByText('Changed: Hoboken wedding')).toBeTruthy();
    expect(screen.getByText('A note on a song')).toBeTruthy();
    expect(await screen.findByText('2 messages, sent from their chat')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Send now' }));
    expect(sync).toHaveBeenCalled();
  });
});

it('this device can’t read them: said, with what to do, never "Nothing is waiting any more"', async () => {
  pending.mockResolvedValue([]);
  unread.mockResolvedValue(2);
  render(<WaitingOnPhoneSheet open onClose={() => {}} userId="nobody" online onSendNow={() => {}} />);
  expect(await screen.findByText(/^This device can’t read some of your changes right now/)).toBeTruthy();
  expect(screen.queryByText('Nothing is waiting any more')).toBeNull();
});

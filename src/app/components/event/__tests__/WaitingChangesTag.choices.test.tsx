/**
 * Case 256 (12-20 feedback, L-C2): in "N changes weren't saved", Copy and
 * Remove said nothing, and Remove deleted the only copy at once. Now Copy
 * says "Copied", Remove gives "Removed · Undo", and Try again is there.
 * Case 244 (L-C5): a new song order refused because someone changed the
 * setlist offers "Use my order" or "Keep theirs".
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({
  note: vi.fn(async () => ({ error: null as unknown })),
  noteDelete: vi.fn(async () => ({ error: null as unknown })),
  suggestion: vi.fn(async () => ({ error: null as unknown })),
  order: vi.fn(async () => ({ error: null as unknown })),
  setKey: vi.fn(async (_op: unknown, _user: string) => ({ error: null as unknown })),
  applyMyOrder: vi.fn(async (_u: string, _op: unknown, onQueued?: () => void) => {
    onQueued?.();
    return { error: null as unknown };
  }),
}));
vi.mock('@/lib/services/liveOutboxApi', () => ({
  liveOutboxApi: { note: api.note, noteDelete: api.noteDelete, suggestion: api.suggestion, order: api.order, setKey: api.setKey },
  applyMyOrder: api.applyMyOrder,
  keyAgain: (o: { theirs?: string | null }) => ({ kind: 'setKey', rowId: 'r1', was: o.theirs ?? null, key: 'D' }),
}));

import { WaitingChangesTag } from '../WaitingChangesTag';
import { keepRefused, readRefusedLiveOps } from '@/lib/liveOutbox';

const note = (id: string, body: string) => ({ kind: 'note' as const, id, songId: 's1', anchor: { type: 'song' as const }, body, isNew: true });
const order = {
  kind: 'order' as const,
  setlistId: 'list-1',
  eventId: 'gig-1',
  rows: [
    { id: 'row-2', setlist_id: 'list-1', song_id: 'song-2', position: 1, set_number: 1 },
    { id: 'row-1', setlist_id: 'list-1', song_id: 'song-1', position: 2, set_number: 1 },
  ],
  before: [
    { id: 'row-1', songId: 'song-1', setNumber: 1 },
    { id: 'row-2', songId: 'song-2', setNumber: 1 },
  ],
};

beforeEach(() => {
  localStorage.clear();
  Object.values(api).forEach((f) => f.mockClear());
  Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn(async () => undefined) } });
});
afterEach(cleanup);

const openSheet = () => {
  render(<WaitingChangesTag userId="u-1" />);
  fireEvent.click(screen.getByRole('button', { name: /wasn’t saved|weren’t saved/ }));
  return screen.getByRole('dialog');
};

describe('a setlist’s key somebody else changed meanwhile (330)', () => {
  it('says the one it has now; Use mine goes over it', async () => {
    keepRefused('u-1', { kind: 'setKey', rowId: 'r1', title: 'Ferry Lights', set: 'Rooftop set', own: 'C', was: null, key: 'D' }, 'refused', 'changed', 'A');
    const sheet = openSheet();
    expect(within(sheet).getByText('This was changed elsewhere too, so yours wasn’t saved. Now it’s: Ferry Lights · A')).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: 'Keep theirs' })).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Use mine' }));
    await waitFor(() => expect(api.setKey).toHaveBeenCalledTimes(1));
    expect(api.setKey.mock.calls[0][0]).toMatchObject({ was: 'A', key: 'D' });
    expect(readRefusedLiveOps('u-1')).toEqual([]);
  });
});

describe('"1 change wasn’t saved": each button says what it did (case 256)', () => {
  it('Copy: "Copied"', async () => {
    keepRefused('u-1', note('n1', 'Start on the bass'), 'refused');
    const sheet = openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(within(sheet).getByText('Copied')).toBeTruthy());
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('Start on the bass');
  });

  it('Remove: "Removed · Undo"; Undo puts it back', async () => {
    keepRefused('u-1', note('n1', 'Start on the bass'), 'refused');
    keepRefused('u-1', note('n2', 'Slower outro'), 'refused');
    const sheet = openSheet();
    const first = within(sheet).getByText('Start on the bass').closest('[data-refused]') as HTMLElement;
    fireEvent.click(within(first).getByRole('button', { name: 'Remove' }));
    expect(readRefusedLiveOps('u-1')).toHaveLength(1);
    const status = within(sheet).getByRole('status');
    expect(status).toHaveTextContent('Removed');
    fireEvent.click(within(status).getByRole('button', { name: 'Undo' }));
    expect(readRefusedLiveOps('u-1').map((o) => (o as { id?: string }).id)).toEqual(['n1', 'n2']);
  });

  it('Try again: sent again; it leaves the list when the server takes it', async () => {
    keepRefused('u-1', note('n1', 'Start on the bass'), 'stuck');
    const sheet = openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(api.note).toHaveBeenCalled());
    await waitFor(() => expect(readRefusedLiveOps('u-1')).toEqual([]));
  });
});

describe('A new song order someone else changed meanwhile (case 244)', () => {
  it('says so, with Use my order and Keep theirs', () => {
    keepRefused('u-1', order, 'refused', 'changed');
    const sheet = openSheet();
    expect(sheet).toHaveTextContent('Your new song order wasn’t saved. Someone changed the setlist.');
    expect(within(sheet).getByRole('button', { name: 'Use my order' })).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: 'Keep theirs' })).toBeTruthy();
  });

  it('Use my order: saved again over theirs, and it leaves the list', async () => {
    keepRefused('u-1', order, 'refused', 'changed');
    const sheet = openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Use my order' }));
    await waitFor(() => expect(api.applyMyOrder).toHaveBeenCalledWith('u-1', expect.objectContaining({ kind: 'order', setlistId: 'list-1' }), expect.any(Function)));
    await waitFor(() => expect(readRefusedLiveOps('u-1')).toEqual([]));
  });

  it('Keep theirs: my order goes, with Undo', () => {
    keepRefused('u-1', order, 'refused', 'changed');
    const sheet = openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Keep theirs' }));
    expect(readRefusedLiveOps('u-1')).toEqual([]);
    expect(api.applyMyOrder).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Removed');
  });
});

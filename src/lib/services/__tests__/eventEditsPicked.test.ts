import { beforeEach, expect, it, vi } from 'vitest';

// Second review of train 4: "Theirs" picked, then the signal goes: the card showed mine until the next sync.
const h = vi.hoisted(() => ({ script: [] as unknown[], queued: vi.fn(async (..._a: unknown[]) => 'q1') }));
vi.mock('@/lib/services/eventRowSave', () => ({ rowClashes: async () => [], saveEventRow: async () => h.script.shift() }));
vi.mock('@/lib/offline/syncQueue', async (orig) => ({ ...(await orig<object>()), enqueueMutation: h.queued, eventChangeWaiting: async () => false }));
vi.mock('@/lib/services/cancelledMeanwhile', async (orig) => ({ ...(await orig<object>()), isCancelledNow: async () => false }));

import { clashQuestion } from '@/lib/changedMeanwhile';
import { saveEventFields } from '../eventEdits';

const clash = { unit: 'notes', mine: { notes: 'Small PA' }, theirs: { notes: 'Kent Ave' } };
const edit = { updates: { notes: 'Small PA' }, opened: { notes: null, client_phone: '555-0100' } };
const save = async (pick: 'mine' | 'theirs') => {
  h.script = [{ kind: 'clash', clashes: [clash], row: {} }, { kind: 'error', error: new TypeError('Failed to fetch') }];
  const saving = saveEventFields('11111111-1111-4111-8111-111111111111', edit, 'Gig');
  await vi.waitFor(() => expect(clashQuestion()).toBeTruthy());
  clashQuestion()!.answer({ notes: pick });
  return saving;
};
beforeEach(() => h.queued.mockClear());

it('theirs picked: nothing is queued, and theirs is what shows', async () => {
  expect(await save('theirs')).toMatchObject({ error: null, row: { notes: 'Kent Ave' }, written: {} });
  expect(h.queued).not.toHaveBeenCalled();
});

it('mine picked: queued over theirs, so it is not asked again', async () => {
  expect(await save('mine')).toMatchObject({ error: null, offline: true, row: { notes: 'Small PA' } });
  expect(h.queued.mock.calls[0][1]).toMatchObject({ updates: { notes: 'Small PA' }, opened: { notes: 'Kent Ave' } });
  expect((h.queued.mock.calls[0][1] as { opened: object }).opened).not.toHaveProperty('client_phone');
});

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor, act } from '@testing-library/react';

/**
 * Re-review 2 of #731, M1 and M2: the real edit form over the real lineup
 * read and the real online rows, with the database stubbed. Server: Ada 300,
 * Bo 400, the gig's total 1200.
 */
const h = vi.hoisted(() => ({
  lineup: [] as { event_id: string; user_id: string; fee: number; role: string; status: string }[],
  membersFail: false,
  moneyFails: false,
  written: [] as { user_id: string; fee?: number }[],
}));
vi.mock('@/lib/supabase', () => {
  const chain = (res: unknown): unknown => {
    const p = Promise.resolve(res);
    const c: unknown = new Proxy(function () {}, { get: (_t, k) => (k === 'then' ? p.then.bind(p) : c), apply: () => c });
    return c;
  };
  const down = { data: null, error: { message: 'timeout' } };
  return {
    isDemoMode: false,
    supabase: {
      from: (table: string) =>
        chain(
          table !== 'event_members'
            ? { data: null, error: null }
            : h.membersFail
              ? down
              : { data: h.lineup.map(({ fee: _fee, ...r }) => r), error: null },
        ),
      rpc: (name: string, args?: { p_rows?: typeof h.written }) => {
        if (name === 'bw_save_event_lineup') h.written.push(...(args?.p_rows ?? []));
        return chain(name !== 'bw_event_member_money' ? { data: [], error: null } : h.moneyFails ? down : { data: h.lineup, error: null });
      },
      auth: { getSession: async () => ({ data: { session: null } }), getUser: async () => ({ data: { user: { id: 'me' } } }) },
      channel: () => chain(null),
    },
  };
});
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Testcento' }, bands: [], isAdmin: true }),
  useOptionalBand: () => null,
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/services/songs', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/songs')>()),
  getSongs: vi.fn(async () => ({ data: [], error: null })),
  getSetlists: vi.fn(async () => ({ data: [], error: null })),
  getSetlist: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock('@/lib/services/eventTasks', () => ({ listEventTasks: vi.fn(async () => ({ data: [], error: null })), syncEventTasks: vi.fn() }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(() => new Promise(() => {})),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { CreateEventModal } from '@/app/components/dashboard/CreateEventModal';
import { readEditLineup } from '../editLineup';
import { pageLineupSave } from '../editPageSave';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';

const row = (user_id: string, fee: number, role: string) => ({ event_id: 'evt-3', user_id, fee, role, status: 'confirmed' });
const SERVER = [row('me', 300, 'Vocals'), row('u2', 400, 'Bass')];
beforeEach(() => {
  h.lineup = SERVER.map((r) => ({ ...r }));
  h.membersFail = false;
  h.moneyFails = false;
  h.written = [];
  // Signed in, as in the app: the form reads this account's queue.
  setOfflineQueueUser('me');
});
afterEach(cleanup);

const gig = {
  id: 3, eventId: 'evt-3', title: 'Rooftop Session', status: 'CONFIRMED', eventType: 'club',
  date: '2099-11-13', time: '21:00', location: 'Terrazza Aurora', price: '1200',
};
const roster = [
  { id: 'm1', user_id: 'me', name: 'Ada Admin', role: 'admin', fee: '', initials: 'AA' },
  { id: 'm2', user_id: 'u2', name: 'Bo Bass', role: 'member', fee: '', initials: 'BB' },
  { id: 'm3', user_id: 'u3', name: 'Cy Keys', role: 'member', fee: '', initials: 'CK' },
];
const older = [{ userId: 'me', fee: 300 }, { userId: 'u2', fee: 250 }];
const read = readEditLineup as (id: string, cached?: unknown) => ReturnType<typeof readEditLineup>;
const COULD_NOT = 'Couldn’t load the lineup. Saving leaves it as it is.';

/** Opens the form as AuthenticatedApp does: the lineup read, then the props. */
async function openForm(cached?: unknown, event: Record<string, unknown> = gig) {
  const lineup = await read('evt-3', cached);
  const onCreate = vi.fn(async () => true);
  render(
    <CreateEventModal onClose={vi.fn()} onCreate={onCreate} editingEvent={{ ...(event as typeof gig), ...lineup }} currentUserId="me" bandMembers={roster} />,
  );
  await act(async () => {});
  return onCreate;
}
const box = (name: RegExp) => screen.queryAllByRole('checkbox').find((el) => name.test(el.textContent || ''));
const openLineup = () => {
  if (!box(/Ada Admin/) && screen.queryAllByText(COULD_NOT).length === 0) fireEvent.click(screen.getByText('Band & compensation'));
};

/** Save, then the lineup the online save writes over what is on the server. */
async function save(onCreate: ReturnType<typeof vi.fn>) {
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
  const sent = (onCreate.mock.calls[0] as unknown[])[0] as any;
  // AuthenticatedApp writes no lineup for an empty one that was not cleared on purpose.
  const written = sent.members.length
    ? await pageLineupSave('evt-3', sent.members, sent._loadedMemberIds, 'me').write()
    : { added: [] as string[], gone: [] as string[] };
  return { sent, rows: h.written, added: written.added, gone: written.gone, fees: Object.fromEntries(h.written.map((r) => [r.user_id, r.fee])) };
}

describe('M1: a failed lineup or money read overwrites nothing', () => {
  const untouched = async (onCreate: ReturnType<typeof vi.fn>) => {
    // Said in the form as it opens.
    expect(screen.getByRole('alert').textContent).toContain(COULD_NOT);
    h.membersFail = h.moneyFails = false;
    const { sent, rows } = await save(onCreate);
    expect(rows).toEqual([]);
    expect(sent.members).toEqual([]);
    expect(sent._lineupCleared).toBe(false);
    expect(sent._lineupKnown).toBe(false);
    expect(sent.details.pay).toBe('1200');
  };

  it('A: both reads fail, nothing cached, nothing touched', async () => {
    h.membersFail = h.moneyFails = true;
    await untouched(await openForm());
  });

  it('B: both reads fail: the lineup is closed, so nobody is ticked over an unknown one', async () => {
    h.membersFail = h.moneyFails = true;
    const onCreate = await openForm();
    openLineup();
    const bo = box(/Bo Bass/);
    if (bo) fireEvent.click(bo);
    await untouched(onCreate);
  });

  it('C: both reads fail, a cached lineup without fees: closed, as with nothing cached', async () => {
    h.membersFail = h.moneyFails = true;
    await untouched(await openForm(older.map(({ userId }) => ({ userId }))));
  });

  it('D: only the money read fails, nobody ticked: nobody’s fee becomes 0', async () => {
    h.moneyFails = true;
    await untouched(await openForm());
  });

  for (const which of ['both reads', 'the money read'] as const) {
    it(`${which} failed: said in the form; Try again loads it, and a new person ticked then is added with a right total`, async () => {
      h.moneyFails = true;
      h.membersFail = which === 'both reads';
      const onCreate = await openForm();
      expect(screen.getByRole('alert').textContent).toContain(COULD_NOT);
      expect(box(/Ada Admin/)).toBeUndefined();
      h.membersFail = h.moneyFails = false;
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await waitFor(() => expect(box(/Bo Bass/)?.getAttribute('aria-checked')).toBe('true'));
      expect((screen.getByLabelText('Fee for Bo Bass') as HTMLInputElement).value).toBe('400');
      expect((screen.getByLabelText('Extra band fee / services') as HTMLInputElement).value).toBe('500');
      fireEvent.click(box(/Cy Keys/)!);
      // The band's prices never came: no rate is made up (Dec 22), the fee is the one typed.
      expect((screen.getByLabelText('Fee for Cy Keys') as HTMLInputElement).value).toBe('');
      const fee = 250;
      fireEvent.change(screen.getByLabelText('Fee for Cy Keys'), { target: { value: String(fee) } });
      const { sent, fees, added } = await save(onCreate);
      expect(fees).toEqual({ u3: fee });
      expect(sent._loadedMemberFees).toEqual({ me: '300', u2: '400' });
      expect(added).toEqual(['u3']);
      expect(sent.details.pay).toBe(String(1200 + fee));
      expect(sent._lineupKnown).toBeUndefined();
      expect(sent._loadedMemberIds).toEqual(['me', 'u2']);
    });
  }

  it('a rehearsal whose lineup was not read writes nothing on it (an empty pick would mean everyone)', async () => {
    h.membersFail = h.moneyFails = true;
    const onCreate = await openForm(undefined, { ...gig, eventType: 'rehearsal', status: 'REHEARSAL', price: '0' });
    fireEvent.click(screen.getAllByRole('button', { name: /Save rehearsal|Save changes/i }).slice(-1)[0]);
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    const sent = (onCreate.mock.calls[0] as unknown[])[0] as any;
    expect(sent.members).toEqual([]);
    expect(sent.audienceIds).toEqual([]);
    expect(sent._lineupKnown).toBe(false);
  });
});

describe('M2: an online save does not put back who another admin removed', () => {
  it('Bo removed while the form was open: not written again, not invited again', async () => {
    const onCreate = await openForm();
    h.lineup = [{ ...SERVER[0] }];
    const { rows, added, gone } = await save(onCreate);
    expect(rows).toEqual([]);
    expect(added).toEqual([]);
    expect(gone).toEqual(['u2']);
  });
});

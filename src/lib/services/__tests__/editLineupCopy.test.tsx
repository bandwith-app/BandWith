// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor, act } from '@testing-library/react';

/**
 * #118: the lineup read fails but this phone has a copy with its fees. The
 * form works on the copy, and only what the admin changed is sent. Server:
 * Ada 300, Bo 400 (the copy still says 250), the gig's total 1200.
 */
type Row = { event_id: string; user_id: string; fee: number; role: string | null; status: string };
const h = vi.hoisted(() => ({
  lineup: [] as Row[],
  fee: 1200,
  down: false,
  lostAnswers: 0,
  rowFails: false,
  lostLineupAnswer: false,
  saves: [] as string[],
  lineupWrites: [] as Row[][],
}));
vi.mock('@/lib/supabase', () => {
  const failed = { data: null, error: { message: 'timeout' } };
  const table = (name: string) => {
    let op = 'select';
    let ids: string[] = [];
    const q: any = new Proxy(function () {}, {
      get: (_t, k) => {
        if (k === 'then') {
          const run = () => {
            if (name !== 'event_members') return { data: null, error: null };
            if (h.down) return failed;
            if (op === 'delete') h.lineup = h.lineup.filter((r) => !ids.includes(r.user_id));
            return { data: h.lineup.map(({ fee: _fee, ...r }) => r), error: null };
          };
          return (ok: (v: unknown) => void, no: (e: unknown) => void) => Promise.resolve().then(run).then(ok, no);
        }
        return (...a: any[]) => {
          if (k === 'delete') op = 'delete';
          if (k === 'in') ids = a[1];
          return q;
        };
      },
    });
    return q;
  };
  return {
    isDemoMode: false,
    supabase: {
      from: table,
      rpc: async (name: string, args: any) => {
        if (h.down) return failed;
        if (name === 'bw_event_member_money') return { data: h.lineup.map((r) => ({ ...r })), error: null };
        if (name === 'bw_event_private') return { data: [{ event_id: 'evt-3', private: { fee: h.fee } }], error: null };
        // 282: all of it over the fees it was made on, or nothing; the same save once.
        if (name === 'bw_save_event_fees') {
          const { p_request, p_save } = args;
          const done = h.saves.includes(p_request);
          if (!done) {
            if ('expected_fee' in p_save && Number(p_save.expected_fee) !== h.fee) return { data: 0, error: null };
            const of = (id: string) => h.lineup.find((r) => r.user_id === id);
            if (p_save.members.some((m: any) => of(m.user_id)?.fee !== m.expected)) return { data: 0, error: null };
            h.saves.push(p_request);
            if ('fee' in p_save) h.fee = p_save.fee;
            for (const m of p_save.members) of(m.user_id)!.fee = m.fee;
          }
          if (h.lostLineupAnswer && p_save.members.length === 0) {
            h.lostLineupAnswer = false;
            return { data: null, error: { message: 'Failed to fetch' }, status: 0 };
          }
          // Written, and the answer lost on the way back.
          if (h.lostAnswers-- > 0) return { data: null, error: { message: 'Failed to fetch' }, status: 0 };
          return { data: done ? 2 : 1, error: null };
        }
        if (name === 'bw_save_event_lineup') {
          h.lineupWrites.push(args.p_rows);
          for (const r of args.p_rows) {
            const at = h.lineup.find((x) => x.user_id === r.user_id);
            if (at) Object.assign(at, { fee: r.fee, role: r.role });
            else h.lineup.push({ event_id: 'evt-3', ...r });
          }
        }
        return { data: [], error: null };
      },
      auth: {
        getSession: async () => ({ data: { session: { user: { id: 'me' } } } }),
        getUser: async () => ({ data: { user: { id: 'me' } } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      },
      channel: () => table('channel'),
    },
  };
});
vi.mock('@/lib/services/events', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/events')>()),
  updateEvent: vi.fn(async (_id: string, updates: { fee?: number }) => {
    if (h.down) return { data: null, error: { message: 'Failed to fetch' } };
    if (h.rowFails) return { data: null, error: { message: 'refused', code: '22023' } };
    if (updates.fee !== undefined) h.fee = updates.fee;
    return { data: {}, error: null };
  }),
}));
const ids = vi.hoisted(() => ({ n: 0 }));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'me', newLocalId: () => `id-${++ids.n}` }));
// One object: the rehearsal page reads its roster from it.
const BAND = vi.hoisted(() => ({
  id: 'band-1',
  name: 'Testcento',
  members: [['me', 'Ada Admin'], ['u2', 'Bo Bass'], ['u3', 'Cy Keys']].map(([user_id, full_name]) => ({ user_id, role: 'member', profile: { full_name } })),
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: BAND, bands: [], isAdmin: true }),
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
vi.mock('@/lib/services/eventTasks', () => ({
  listEventTasks: vi.fn(async () => ({ data: [], error: null })),
  syncEventTasks: vi.fn(async () => ({ error: null })),
  withTaskClientIds: (d: unknown) => d,
}));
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
import { updateEvent } from '@/lib/services/events';
import { sendPageMoney } from '@/lib/offline/eventExtras';
import { lineupMovedHere, moneySavedHere, pageLineupSave, pageMoneyChange, queuedPageLineup, type PageMoneySaved } from '../editPageSave';

const row = (user_id: string, fee: number, role: string): Row => ({ event_id: 'evt-3', user_id, fee, role, status: 'confirmed' });
const SERVER = [row('me', 300, 'Vocals'), row('u2', 400, 'Bass')];
const COPY = [{ userId: 'me', fee: 300 }, { userId: 'u2', fee: 250 }];
const gig = {
  id: 3, eventId: 'evt-3', title: 'Rooftop Session', status: 'CONFIRMED', eventType: 'club',
  date: '2099-11-13', time: '21:00', location: 'Terrazza Aurora', price: '1200',
};
const roster = [
  { id: 'm1', user_id: 'me', name: 'Ada Admin', role: 'admin', fee: '', initials: 'AA' },
  { id: 'm2', user_id: 'u2', name: 'Bo Bass', role: 'member', fee: '', initials: 'BB' },
  { id: 'm3', user_id: 'u3', name: 'Cy Keys', role: 'Keys', fee: '', initials: 'CK' },
];

let q: typeof import('@/lib/offline/syncQueue');
beforeEach(async () => {
  localStorage.clear();
  h.lineup = SERVER.map((r) => ({ ...r }));
  h.fee = 1200;
  h.down = false;
  h.lostAnswers = 0;
  h.rowFails = false;
  h.lostLineupAnswer = false;
  h.saves = [];
  h.lineupWrites = [];
  q = await import('@/lib/offline/syncQueue');
  q.setOfflineQueueUser('me');
});
afterEach(cleanup);

/** Opens the form as AuthenticatedApp does with no lineup read and a copy on the phone. */
async function openOnCopy() {
  h.down = true;
  const lineup = await readEditLineup('evt-3', COPY);
  const onCreate = vi.fn(async () => true);
  render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} editingEvent={{ ...gig, ...lineup }} currentUserId="me" bandMembers={roster} />);
  await act(async () => {});
  return onCreate;
}
const openLineup = () => fireEvent.click(screen.getByText('Band & compensation'));
const box = (name: RegExp) => screen.getAllByRole('checkbox').find((el) => name.test(el.textContent || ''))!;
const addCy = () => {
  fireEvent.click(box(/Cy Keys/));
  fireEvent.change(screen.getByLabelText('Fee for Cy Keys'), { target: { value: '150' } });
};
async function formSave(onCreate: ReturnType<typeof vi.fn>) {
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
  return (onCreate.mock.calls[0] as unknown[])[0] as any;
}

/** What AuthenticatedApp does with it: queued with no signal, or written now. Answers what the page has saved of its money. */
async function send(sent: any, offline: boolean, before: PageMoneySaved | null = null, behind?: () => Promise<void>): Promise<PageMoneySaved | null> {
  const loadedIds: string[] = sent._loadedMemberIds;
  const pageFee = parseFloat(sent.details.pay);
  const change = pageMoneyChange({
    opened: { fee: before?.fee ?? gig.price, feeTbd: false, memberFees: { ...sent._loadedMemberFees, ...before?.members } },
    fee: pageFee,
    feeTbd: false,
    members: sent.members,
    title: gig.title,
    symbol: '$',
    copy: { loadedIds, extra: sent._lineupChanges.extra, counted: before?.counted },
  });
  if (offline) {
    const { fees, save, total, lineupOnly } = change ?? {};
    await q.enqueueMutation(
      'update_event',
      { eventId: 'evt-3', updates: { title: 'New title' }, extras: queuedPageLineup(sent.members, loadedIds, { title: gig.title, symbol: '$', editorId: 'me' }) },
      undefined,
      change ? { first: { type: 'update_event', payload: { eventId: 'evt-3', updates: { ...fees }, feeSave: save, total, lineupOnly } } } : {},
    );
    await behind?.();
    h.down = false;
    await q.processSyncQueue(undefined, { force: true });
    return null;
  }
  h.down = false;
  let saved = before;
  if (change) {
    const out = await sendPageMoney('evt-3', change);
    if (out.kind === 'saved') saved = moneySavedHere(before, change, pageFee);
    if (out.lineupMoved) saved = lineupMovedHere(before, change);
  }
  const lineup = pageLineupSave('evt-3', sent.members, loadedIds, 'me');
  await lineup.takeOut();
  const { error } = await updateEvent('evt-3', { title: 'New title' });
  if (!error) await lineup.write();
  return saved;
}
const server = () => Object.fromEntries(h.lineup.map((r) => [r.user_id, r.fee]));

describe('#118: an edit on the copy of the lineup sends only what changed', () => {
  it('opens on the copy, and says it is one', async () => {
    await openOnCopy();
    openLineup();
    expect(box(/Bo Bass/).getAttribute('aria-checked')).toBe('true');
    expect((screen.getByLabelText('Fee for Bo Bass') as HTMLInputElement).value).toBe('250');
    expect(document.querySelector('[data-bw-stale-copy]')?.textContent).toMatch(/saved copy/i);
  });

  for (const offline of [true, false]) {
    const how = offline ? 'no signal' : 'online';
    it(`${how}: a person added with 150; the others keep the server's fees; the total is up 150`, async () => {
      const onCreate = await openOnCopy();
      openLineup();
      addCy();
      await send(await formSave(onCreate), offline);
      expect(server()).toEqual({ me: 300, u2: 400, u3: 150 });
      expect(h.lineupWrites.flat().map((r) => r.user_id)).toEqual(['u3']);
      expect(h.fee).toBe(1350);
    });

    it(`${how}: a person taken off; the others are untouched; the total is down by their fee on the server`, async () => {
      const onCreate = await openOnCopy();
      openLineup();
      fireEvent.click(box(/Bo Bass/));
      await send(await formSave(onCreate), offline);
      expect(server()).toEqual({ me: 300 });
      expect(h.lineupWrites.flat()).toEqual([]);
      expect(h.fee).toBe(800);
    });

    it(`${how}: only the title: no lineup row is sent and the total stays`, async () => {
      const onCreate = await openOnCopy();
      const sent = await formSave(onCreate);
      expect(sent._lineupChanges).toEqual({ rows: [], base: [], extra: 0 });
      await send(sent, offline);
      expect(server()).toEqual({ me: 300, u2: 400 });
      expect(h.lineupWrites.flat()).toEqual([]);
      expect(h.fee).toBe(1200);
    });
  }

  for (const offline of [true, false]) {
    const how = offline ? 'no signal' : 'online';
    it(`${how}: a fee typed over the copy, still the same on the server: sent alone, keeps the part, and the total moves by the difference`, async () => {
      h.lineup[1].fee = 250;
      h.fee = 1300;
      const onCreate = await openOnCopy();
      openLineup();
      fireEvent.change(screen.getByLabelText('Fee for Bo Bass'), { target: { value: '450' } });
      await send(await formSave(onCreate), offline);
      expect(server()).toEqual({ me: 300, u2: 450 });
      expect(h.lineup.find((r) => r.user_id === 'u2')!.role).toBe('Bass');
      expect(h.fee).toBe(1500);
    });

    it(`${how}: a fee someone else changed since the copy is not written over, and the total stays`, async () => {
      const onCreate = await openOnCopy();
      openLineup();
      fireEvent.change(screen.getByLabelText('Fee for Bo Bass'), { target: { value: '450' } });
      await send(await formSave(onCreate), offline);
      expect(server()).toEqual({ me: 300, u2: 400 });
      expect(h.fee).toBe(1200);
    });

    it(`${how}: someone added here and by another admin meanwhile keeps the fee they have, and the total stays`, async () => {
      const onCreate = await openOnCopy();
      openLineup();
      addCy();
      h.lineup.push(row('u3', 100, 'Keys'));
      h.fee = 1300;
      await send(await formSave(onCreate), offline);
      expect(server()).toEqual({ me: 300, u2: 400, u3: 100 });
      expect(h.fee).toBe(1300);
    });
  }

  for (const offline of [true, false]) {
    const how = offline ? 'no signal' : 'online';
    // Review 4: the fees refused, the lineup saved, and the total left behind.
    it(`${how}: a fee someone else changed is refused, and the total still follows who was added and taken off`, async () => {
      const onCreate = await openOnCopy();
      openLineup();
      fireEvent.change(screen.getByLabelText('Fee for Bo Bass'), { target: { value: '450' } });
      addCy();
      await send(await formSave(onCreate), offline);
      expect(server()).toEqual({ me: 300, u2: 400, u3: 150 });
      expect(h.fee).toBe(1350);
      if (offline) await q.processSyncQueue(undefined, { force: true });
      expect(h.fee).toBe(1350);
    });
  }

  it('online: the same with the gig refused after it, and Save again: the total moves once', async () => {
    const onCreate = await openOnCopy();
    openLineup();
    fireEvent.change(screen.getByLabelText('Fee for Bo Bass'), { target: { value: '450' } });
    addCy();
    const sent = await formSave(onCreate);
    h.rowFails = true;
    const saved = await send(sent, false);
    h.rowFails = false;
    await send(sent, false, saved);
    expect(server()).toEqual({ me: 300, u2: 400, u3: 150 });
    expect(h.fee).toBe(1350);
  });

  it('no signal: the refused fees and their total with the answer lost: sent again, it moves once', async () => {
    const onCreate = await openOnCopy();
    openLineup();
    fireEvent.change(screen.getByLabelText('Fee for Bo Bass'), { target: { value: '450' } });
    addCy();
    h.lostAnswers = 1;
    await send(await formSave(onCreate), true);
    await q.processSyncQueue(undefined, { force: true });
    expect(server()).toEqual({ me: 300, u2: 400, u3: 150 });
    expect(h.fee).toBe(1350);
  });

  it('no signal: a newer fee edit behind the refused one is saved, over the total its lineup part left (review 5)', async () => {
    const onCreate = await openOnCopy();
    openLineup();
    fireEvent.change(screen.getByLabelText('Fee for Bo Bass'), { target: { value: '450' } });
    addCy();
    await send(await formSave(onCreate), true, null, async () => {
      const waiting = await q.waitingFees('evt-3');
      await q.enqueueMutation('update_event', { eventId: 'evt-3', updates: { fee: 1600 }, feeSave: { requestId: 'later', expectedFee: waiting!.gig, members: [] } });
    });
    await q.processSyncQueue(undefined, { force: true });
    expect(h.fee).toBe(1600);
  });

  it('the lineup part of the total saved with its answer lost, then the other fee is put back: it moves once (review 5)', async () => {
    const money = pageMoneyChange({
      opened: { fee: 1200, feeTbd: false, memberFees: { me: 300, u2: 250 } },
      fee: 1550, feeTbd: false, title: 'Gig', symbol: '$',
      members: [{ id: 'me', fee: 300 }, { id: 'u2', fee: 450 }, { id: 'u3', fee: 150 }],
      copy: { loadedIds: ['me', 'u2'], extra: 0 },
    })!;
    h.lostLineupAnswer = true;
    expect((await sendPageMoney('evt-3', money)).kind).toBe('noAnswer');
    expect(h.fee).toBe(1350);
    h.lineup[1].fee = 250;
    expect(await sendPageMoney('evt-3', money)).toMatchObject({ kind: 'stale', lineupMoved: true });
    expect(h.fee).toBe(1350);
  });

  it('"Fee TBD" saved by the page, then off again, each time with the gig refused: the total is the page’s (review 5)', async () => {
    const opened = { fee: 1200 as number, feeTbd: false, memberFees: { me: 300, u2: 400 } as Record<string, number> };
    let saved: PageMoneySaved | null = null;
    const save = async (fee: number, feeTbd: boolean, members: { id: string; fee: number }[]) => {
      const change = pageMoneyChange({
        opened: { fee: saved?.fee ?? opened.fee, feeTbd: saved?.feeTbd ?? opened.feeTbd, memberFees: { ...opened.memberFees, ...saved?.members } },
        fee, feeTbd, members, title: 'Gig', symbol: '$',
        ...(feeTbd ? {} : { copy: { loadedIds: ['me', 'u2'], extra: 0, counted: saved?.counted, whole: !!saved?.feeTbd } }),
      });
      if (change && (await sendPageMoney('evt-3', change)).kind === 'saved') saved = moneySavedHere(saved, change, fee);
    };
    const two = [{ id: 'me', fee: 300 }, { id: 'u2', fee: 400 }];
    await save(0, true, two.map((m) => ({ ...m, fee: 0 })));
    expect(h.fee).toBe(0);
    await save(1350, false, [...two, { id: 'u3', fee: 150 }]);
    expect(h.fee).toBe(1350);
    await save(1350, false, [...two, { id: 'u3', fee: 150 }]);
    expect(h.fee).toBe(1350);
  });

  it('someone added here and by another admin with another fee: theirs stays, and the one typed is in "Not saved"', async () => {
    const onCreate = await openOnCopy();
    openLineup();
    addCy();
    h.lineup.push(row('u3', 100, 'Keys'));
    await send(await formSave(onCreate), true);
    const { readRefusedLiveOps } = await import('@/lib/liveOutbox');
    expect(server().u3).toBe(100);
    expect(readRefusedLiveOps('me')).toMatchObject([{ kind: 'eventChange', eventId: 'evt-3', fields: ['Cy Keys: $150'], reason: 'changed' }]);
  });

  it('one person for another at the same fee: the total stays, also when the gig is refused and saved again', async () => {
    h.lineup[1].fee = 250;
    const onCreate = await openOnCopy();
    openLineup();
    fireEvent.click(box(/Bo Bass/));
    fireEvent.click(box(/Cy Keys/));
    fireEvent.change(screen.getByLabelText('Fee for Cy Keys'), { target: { value: '250' } });
    const sent = await formSave(onCreate);
    h.rowFails = true;
    const saved = await send(sent, false);
    h.rowFails = false;
    await send(sent, false, saved);
    expect(server()).toEqual({ me: 300, u3: 250 });
    expect(h.fee).toBe(1200);
  });

  it('the fees written but their answer lost: sent again, the total is not moved twice', async () => {
    const onCreate = await openOnCopy();
    openLineup();
    addCy();
    h.lostAnswers = 1;
    await send(await formSave(onCreate), true);
    await q.processSyncQueue(undefined, { force: true });
    expect(h.fee).toBe(1350);
    expect(server()).toEqual({ me: 300, u2: 400, u3: 150 });
  });

  it('the fees saved but the gig refused, and Save again on the open page: the total is not moved twice', async () => {
    const onCreate = await openOnCopy();
    openLineup();
    addCy();
    fireEvent.click(box(/Bo Bass/));
    const sent = await formSave(onCreate);
    h.rowFails = true;
    const saved = await send(sent, false);
    expect(h.fee).toBe(950);
    // Bo left already (before the date is written); he is not counted again either.
    h.rowFails = false;
    await send(sent, false, saved);
    expect(h.fee).toBe(950);
    expect(server()).toEqual({ me: 300, u3: 150 });
  });

  // Integration review M1: a swap of two equal fees moves the total by 0; sent again, it still does.
  it.each([0, 1])('one out and one in for the same fee (answers lost: %i): the total stays', async (lost) => {
    h.lineup = [row('me', 300, 'Vocals'), row('u2', 250, 'Bass')];
    const onCreate = await openOnCopy();
    openLineup();
    fireEvent.click(box(/Bo Bass/));
    fireEvent.click(box(/Cy Keys/));
    fireEvent.change(screen.getByLabelText('Fee for Cy Keys'), { target: { value: '250' } });
    h.lostAnswers = lost;
    await send(await formSave(onCreate), true);
    await q.processSyncQueue(undefined, { force: true });
    expect(server()).toEqual({ me: 300, u3: 250 });
    expect(h.fee).toBe(1200);
  });

  it('Try again reads the lineup and keeps what the admin had changed', async () => {
    const onCreate = await openOnCopy();
    openLineup();
    addCy();
    h.down = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect((screen.getByLabelText('Fee for Bo Bass') as HTMLInputElement).value).toBe('400'));
    expect((screen.getByLabelText('Fee for Cy Keys') as HTMLInputElement).value).toBe('150');
    expect(document.querySelector('[data-bw-stale-copy]')).toBeNull();
    const sent = await formSave(onCreate);
    expect(sent._lineupChanges).toBeUndefined();
    expect(sent.members.map((m: any) => [m.id, m.fee])).toEqual([['me', '300'], ['u2', '400'], ['u3', '150']]);
    expect(sent.details.pay).toBe('1350');
  });

  for (const takeOff of [false, true]) {
    it(`a rehearsal on the copy: ${takeOff ? 'only who was taken off is sent' : 'untouched, nothing is sent'}`, async () => {
      h.down = true;
      const lineup = await readEditLineup('evt-3', COPY);
      const onCreate = vi.fn(async () => true);
      const rehearsal = { ...gig, eventType: 'rehearsal', status: 'REHEARSAL', price: '0' };
      render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} editingEvent={{ ...rehearsal, ...lineup }} currentUserId="me" bandMembers={roster} />);
      await act(async () => {});
      if (takeOff) {
        fireEvent.click(screen.getByText('Band roster'));
        expect(document.querySelector('[data-bw-stale-copy]')).not.toBeNull();
        fireEvent.click(screen.getByRole('button', { name: /Bo Bass/, pressed: true }));
      }
      fireEvent.click(screen.getAllByRole('button', { name: /Save rehearsal|Save changes/i }).slice(-1)[0]);
      await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
      const sent = (onCreate.mock.calls[0] as unknown[])[0] as any;
      expect(sent._lineupChanges).toEqual({ rows: [], base: takeOff ? ['u2'] : [], extra: 0 });
    });
  }
});

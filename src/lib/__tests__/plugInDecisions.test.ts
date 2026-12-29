/** The coordinator's decisions after the input list walk: the "How do you plug in?" notice. */
import { describe, it, expect } from 'vitest';
import { asksAnswer, canAsk, needsYourAnswer, clearAllSplit, seenAs } from '../inboxClear';
import { rowState, asks } from '../inboxAsk';
import { allChosen, partsOf } from '../plugIn';
import { demoPlugInsRpc } from '../demo/demoPlugIns';
import type { LineupPlayer } from '../stagePlot';

const notice = (read = false) => ({ id: 'p', type: 'event_update', read, data: { kind: 'plug_in', band_id: 'b' }, title: 'How do you plug in?', body: '', created_at: '2026-12-28T10:00:00Z' });

describe('the notice waits under "Your turn" until answered', () => {
  it('is a question, opened or not', () => {
    expect(canAsk(notice())).toBe(true);
    expect(asksAnswer(notice())).toBe(true);
    expect(needsYourAnswer(seenAs(notice(), 'opened', '2026-12-28T11:00:00Z'))).toBe(true);
    expect(asks(rowState(notice() as never, { today: '2026-12-28' }))).toBe(true);
    expect(clearAllSplit([notice()]).keep).toHaveLength(1);
  });
  it('asks nothing once done', () => {
    expect(rowState(notice(true) as never, { today: '2026-12-28' }).kind).toBe('news');
  });
});

const lineup: LineupPlayer[] = [{ id: 'u1', name: 'Sam', instrument: 'Guitar, Keys' }];

describe('answered: every instrument of theirs has a choice', () => {
  const [guitar, keys] = partsOf(lineup);
  it('one of two instruments is not yet an answer', () => {
    expect(keys.sure).toBe(false);
    expect(allChosen(lineup, guitar, ['amp'])).toBe(false);
  });
  it('the last one is', () => {
    const half: LineupPlayer[] = [{ ...lineup[0], plugs: { guitar: { picks: ['amp'], by: 'self' } } }];
    expect(allChosen(half, keys, keys.picks)).toBe(true);
  });
});

describe('the demo does as the database: the notice goes by itself', () => {
  const run = (uid: string, admin: boolean, done: boolean) => {
    const db: Record<string, Record<string, unknown>[]> = {
      band_members: [{ band_id: 'b', user_id: 'u1' }, { band_id: 'b', user_id: 'u2' }],
      band_plug_ins: [],
      band_plug_asks: [],
      bands: [{ id: 'b', name: 'Velvet Static' }],
      notifications: [{ ...notice(), user_id: 'u1', band_id: 'b' }],
    };
    demoPlugInsRpc('bw_set_plug_in', { p_band_id: 'b', p_user_id: 'u1', p_instrument: 'guitar', p_picks: ['amp'], p_done: done }, { table: (n) => (db[n] ??= []), persist: () => {}, uuid: () => 'x', uid, isAdmin: () => admin });
    return db.notifications[0].read;
  };
  it('their own answer', () => expect(run('u1', false, true)).toBe(true));
  it("an admin's answer for them", () => expect(run('u2', true, true)).toBe(true));
  it('not while something of theirs is still open', () => expect(run('u1', false, false)).toBe(false));
});

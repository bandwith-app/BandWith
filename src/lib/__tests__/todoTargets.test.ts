import { describe, expect, it } from 'vitest';
import { todoTargets } from '../todoTargets';

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const e = (n: number, title: string, date: string, more: object = {}) => ({ id: 900 + n, eventId: ID(n), band_id: 'b1', title, date, time: '19:00', status: 'CONFIRMED', ...more });
const today = new Date('2027-01-09T12:00:00');
const WEEKLY = { is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } };

describe('"Add a to-do" and "Use on a gig": what they can go on', () => {
  it('a band whose only date is a weekly rehearsal has it, on its next day', () => {
    expect(todoTargets([e(1, 'Rehearsal', '2026-12-01', { eventType: 'rehearsal', ...WEEKLY })], 'b1', today)).toEqual([{ id: ID(1), title: 'Rehearsal', date: '2027-01-12', kind: 'rehearsal' }]);
  });
  it('soonest first; not another band’s, the past, the canceled, a series over, or one not saved yet', () => {
    const list = [
      e(1, 'Gala', '2027-01-30'), e(2, 'Tuesdays', '2026-12-01', WEEKLY), e(3, 'Hold', '2027-01-20', { status: 'TENTATIVE' }),
      e(4, 'Other band', '2027-01-20', { band_id: 'b2' }), e(5, 'Past', '2027-01-02'), e(6, 'Off', '2027-01-20', { status: 'CANCELLED', cancelled: true }),
      e(7, 'Over', '2026-10-06', { is_recurring: true, recurrence_rule: { frequency: 'weekly', until: '2026-12-15' } }), e(8, 'Waiting', '2027-01-20', { _isPendingSync: true }),
    ];
    expect(todoTargets(list, 'b1', today).map((x) => `${x.title} ${x.date} ${x.kind}`)).toEqual(['Tuesdays 2027-01-12 gig', 'Hold 2027-01-20 quote', 'Gala 2027-01-30 gig']);
  });
});

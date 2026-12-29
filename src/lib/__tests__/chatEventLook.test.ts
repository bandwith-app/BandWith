/**
 * P6 (28 Nov): an event chat shows its event's kind (gig, rehearsal, quote)
 * and, once the event is over, the same colour desaturated. Today is never
 * greyed; a repeating rehearsal uses its next date.
 */
import { describe, it, expect } from 'vitest';
import { chatEventLook, eventTileStyle } from '../chatEventLook';
import { eventKindOf } from '@/app/components/bw/EventMark';

const TODAY = '2026-11-28';

describe('chatEventLook', () => {
  it('no event info: a gig, not past (as before)', () => {
    expect(chatEventLook(undefined, TODAY)).toEqual({ kind: 'gig', past: false, date: undefined });
  });

  it('a rehearsal is a rehearsal (it showed as a gig)', () => {
    expect(chatEventLook({ event_type: 'rehearsal', status: 'CONFIRMED', event_date: '2026-12-02' }, TODAY).kind).toBe('rehearsal');
  });

  it('a quote is a quote', () => {
    expect(chatEventLook({ event_type: 'wedding', status: 'quote', event_date: '2026-12-02' }, TODAY).kind).toBe('quote');
  });

  it('past only after the day: yesterday is past, today and tomorrow are not', () => {
    expect(chatEventLook({ event_type: 'gig', event_date: '2026-11-27' }, TODAY).past).toBe(true);
    expect(chatEventLook({ event_type: 'gig', event_date: '2026-11-28' }, TODAY).past).toBe(false);
    expect(chatEventLook({ event_type: 'gig', event_date: '2026-11-29' }, TODAY).past).toBe(false);
  });

  it('reads event_date first, then date (as the server does)', () => {
    expect(chatEventLook({ event_type: 'gig', event_date: '2026-12-05', date: '2026-01-01' }, TODAY)).toMatchObject({ date: '2026-12-05', past: false });
    expect(chatEventLook({ event_type: 'gig', date: '2026-01-01' }, TODAY)).toMatchObject({ date: '2026-01-01', past: true });
  });

  it('a weekly rehearsal that started weeks ago uses its next date: not past', () => {
    const look = chatEventLook(
      { event_type: 'rehearsal', event_date: '2026-11-03', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } },
      TODAY,
    );
    expect(look).toEqual({ kind: 'rehearsal', date: '2026-12-01', past: false });
  });

  it('a weekly rehearsal on today is today', () => {
    const look = chatEventLook(
      { event_type: 'rehearsal', event_date: '2026-11-14', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } },
      TODAY,
    );
    expect(look.date).toBe(TODAY);
    expect(look.past).toBe(false);
  });

  it('a series that ended is past', () => {
    const look = chatEventLook(
      { event_type: 'rehearsal', event_date: '2026-10-01', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1, until: '2026-11-05' } },
      TODAY,
    );
    expect(look.past).toBe(true);
  });
});

describe('eventTileStyle', () => {
  it('the kind colour while it is on', () => {
    expect(eventTileStyle({ kind: 'rehearsal', past: false })).toEqual({
      backgroundColor: 'var(--accent-rehearsal)',
      color: 'var(--accent-rehearsal-fg)',
    });
  });

  it('past: the same hue, desaturated (not the flat grey of "past")', () => {
    const s = eventTileStyle({ kind: 'rehearsal', past: true });
    expect(String(s.backgroundColor)).toContain('var(--accent-rehearsal)');
    expect(String(s.backgroundColor)).toContain('var(--accent-past)');
    expect(s.backgroundColor).not.toBe('var(--accent-rehearsal)');
  });
});

// #731 re-review 2, L4: the chat list and header show a cancelled gig as the rest of the app does.
describe('a cancelled gig’s chat', () => {
  it('has the neutral look, not the gig colour, upcoming or past', () => {
    for (const date of ['2026-12-05', '2026-11-01']) {
      const look = chatEventLook({ event_type: 'wedding', status: 'cancelled', event_date: date }, TODAY);
      expect(look.kind).toBe('past');
      expect(eventTileStyle(look).backgroundColor).not.toContain('gig');
      // The chat list and header read the kind back from the chat item.
      expect(eventKindOf({ eventType: look.kind })).toBe('past');
    }
  });
});

// Walk 11: at 12:30 AM the tile of the gig still on turned gray.
describe('a show past midnight', () => {
  const show = { event_type: 'gig', event_date: '2026-11-27', start_time: '22:00', end_time: '01:30' };
  it('is not past until it ends', () => {
    expect(chatEventLook(show, new Date(2026, 10, 28, 0, 30))).toMatchObject({ date: '2026-11-27', past: false });
    expect(chatEventLook(show, new Date(2026, 10, 28, 1, 30)).past).toBe(true);
  });
  it('what repeats: last night’s while it is on, then the next', () => {
    const weekly = { ...show, event_date: '2026-11-13', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } };
    expect(chatEventLook(weekly, new Date(2026, 10, 28, 0, 30)).date).toBe('2026-11-27');
    expect(chatEventLook(weekly, new Date(2026, 10, 28, 2, 0)).date).toBe('2026-12-04');
  });
});

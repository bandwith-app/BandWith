/**
 * Second walk, C1 in words: an answer on a repeating rehearsal is for all its dates. The page is headed
 * "TUE JAN 5" and "I can't" answered every Tuesday, and nothing said so: said now before the answer and
 * after it, on every road, and to the admins. Made-up band and people (New York area).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';

const db = vi.hoisted(() => ({ saved: [] as any[] }));
vi.mock('@/lib/supabase', () => {
  const chain = (table: string): any => {
    let rows: any[] | null = null;
    const c: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'insert') return (r: any) => { rows = Array.isArray(r) ? r : [r]; return c; };
        if (prop === 'maybeSingle') return () => Promise.resolve({ data: null, error: null });
        if (prop === 'then') {
          if (rows) db.saved.push(...rows);
          const p = Promise.resolve({ data: rows ? null : table === 'band_members' ? [{ user_id: 'bob' }] : [], error: null });
          return p.then.bind(p);
        }
        return c;
      },
      apply: () => c,
    });
    return c;
  };
  return { supabase: { from: (table: string) => chain(table) }, getSafeUser: async () => ({ data: { user: null } }) };
});
vi.mock('@/lib/services/deputies', () => ({ whoPlaysForMe: async () => null }));
vi.mock('@/lib/deviceAccount', async (real) => ({ ...(await real<object>()), isDeviceAccount: () => true, deviceAccount: () => 'milo' }));

import { AnswerPair } from '@/app/components/answers/AnswerPair';
import { RsvpChoiceCard } from '@/app/components/event/RsvpChoiceCard';
import { DeclinedDateSheet } from '@/app/components/calendar/DeclinedDateSheet';
import { answerNoticeInput, sendAnswerNotice } from '@/lib/answerNotice';
import { answerGivenText, everyDateBody, isEveryDate } from '@/lib/everyDate';
import { markedText, type SaidYes } from '@/lib/dropOut';
import { yourTurn } from '@/lib/yourTurn';
import { setLocalePref } from '@/lib/i18n';

const LINE = 'It repeats: your answer is for all its dates.';
/** Before a no, which is asked for one date or all (355). */
const ASK = 'It repeats: you can say no to one date at a time.';
const rule = { frequency: 'weekly', interval: 1 };
const series = { repeats: true as const, anchor: '2026-12-01', rule };
beforeEach(() => { db.saved = []; });
afterEach(async () => { cleanup(); await setLocalePref('en'); });

describe('before the answer, and after it', () => {
  const pair = (over: object = {}) => <AnswerPair ask="booked" subject="Weekly rehearsal" onAnswer={() => {}} onUndo={() => {}} {...over} />;
  it('Home and the inbox: under the two answers, and still beside "You said you can\'t"', () => {
    const { rerender } = render(pair({ repeats: true }));
    expect(screen.getByText(ASK)).toBeTruthy();
    rerender(pair({ repeats: true, given: { answer: 'no', state: 'waiting', dueAt: Date.now() + 9000 } }));
    expect(screen.getByText("You said you can't")).toBeTruthy();
    expect(screen.getByText(LINE)).toBeTruthy();
    rerender(pair({ repeats: true, given: { answer: 'no', state: 'waiting', dueAt: Date.now() + 9000, night: '2027-01-05' } }));
    expect(screen.getByText("You can't make Jan 5")).toBeTruthy();
    expect(screen.getByText('Only this date: you’re in for the others.')).toBeTruthy();
    rerender(pair());
    expect(screen.queryByText(/It repeats/)).toBeNull();
  });

  it('the event’s page: with the question, once answered, and on Change', () => {
    const { rerender } = render(<RsvpChoiceCard repeats variant="bar" title="Are you coming?" current="pending" onChoose={async () => {}} />);
    expect(screen.getByText(ASK)).toBeTruthy();
    rerender(<RsvpChoiceCard repeats title="Are you coming?" current="accepted" onChoose={async () => {}} />);
    expect(screen.getByText(ASK)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(screen.getByText(ASK)).toBeTruthy();
    cleanup();
    render(<RsvpChoiceCard repeats title="Are you coming?" current="declined" onChoose={async () => {}} />);
    expect(screen.getByText(LINE)).toBeTruthy();
  });

  it('the event’s page on a date I can’t make: said, with the way back', () => {
    const onIn = vi.fn();
    render(<RsvpChoiceCard repeats title="Are you coming?" current="accepted" onChoose={async () => {}} nightOut={{ text: "Can't on Jan 5", onIn }} />);
    expect(screen.getByTestId('rsvp-answer').textContent).toBe("Can't on Jan 5");
    fireEvent.click(screen.getByRole('button', { name: 'I can make it' }));
    expect(onIn).toHaveBeenCalledOnce();
  });

  it('Calendar: a date I said no to', async () => {
    const date = { eventId: 'e1', title: 'Weekly rehearsal', date: '2030-11-21', time: '8 PM', place: 'Studio', repeats: true };
    render(<DeclinedDateSheet date={date} userId="me" today="2030-11-16" onYes={() => {}} onUndo={() => {}} onMessageAdmin={() => {}} onClose={() => {}} />);
    expect(await screen.findByText(LINE)).toBeTruthy();
  });

  it('the line that says the answer is given', () => {
    expect(answerGivenText('no', { repeats: true, told: true })).toBe("You can't make any of its dates. The band's admins will be told.");
    expect(answerGivenText('no', { repeats: true, told: false })).toBe("You can't make any of its dates");
    expect(answerGivenText('yes', { repeats: true, told: true })).toBe("You're in for all its dates. The band's admins will be told.");
    expect(answerGivenText('no', { told: true })).toBe("You can't make it. The band's admins will be told.");
    expect(answerGivenText('no', { repeats: true, offline: true })).toBe(`Saved on this device. Your answer will be sent when you're back online. ${LINE}`);
  });

  it('Away: what was dropped out of is every date of it', () => {
    const row = (over: Partial<SaidYes>): SaidYes => ({ id: 'e1', kind: 'event', date: '2027-01-05', title: 'Tuesday rehearsal', bandId: 'b', bandName: 'The Hudson Line', ...over });
    const said = markedText(['2027-01-05'], [row({ repeats: true })], new Set(['e1']));
    expect(said).toContain('Tuesday rehearsal repeats: you’re off all its dates.');
    expect(markedText(['2027-01-05'], [row({})], new Set(['e1']))).not.toContain('all its dates');
    expect(markedText(['2027-01-05'], [row({ repeats: true })], new Set())).not.toContain('all its dates');
  });

  it('Home’s row knows it repeats', () => {
    const items = yourTurn({
      userId: 'me', isAdmin: false, today: '2026-12-28',
      events: [{ id: 'e1', eventId: 'e1', title: 'Tuesday rehearsal', event_date: '2026-12-29', date: '2026-12-29', event_type: 'rehearsal', is_recurring: true, recurrence_rule: rule }],
      lineups: { e1: [{ userId: 'me', status: 'pending' }] },
    } as any);
    expect((items.find((i) => i.kind === 'rsvp') as any).event.repeats).toBe(true);
  });
});

describe('the admins’ notice', () => {
  const told = (over: object = {}) => ({ membershipId: 'm', status: 'declined' as const, eventId: 'e1', title: 'Weekly rehearsal', bandId: 'b', eventType: 'rehearsal' as const, date: '2026-12-29', previousStatus: 'confirmed', requestId: 'r1', series, ...over });
  const milo = { name: 'Milo Reyes', userId: 'milo' };

  it('dropped out: all its dates, and no one day named as if it were the only one', async () => {
    expect((await sendAnswerNotice(answerNoticeInput(told(), milo))).kind).toBe('told');
    expect(db.saved[0].body).toBe('Milo Reyes dropped out of "Weekly rehearsal". It repeats: this is for all its dates. Roster replacement needed.');
    // The server writes the other five languages from the data: with a day in it, they would name it.
    expect(db.saved[0].data.event_date).toBeUndefined();
    expect(isEveryDate(db.saved[0].data)).toBe(true);
  });

  it('can’t make it: the same, with the note kept', async () => {
    await sendAnswerNotice(answerNoticeInput(told({ previousStatus: 'pending', note: 'New job on Tuesdays' }), milo));
    expect(db.saved[0].title).toBe("Milo Reyes can't make Weekly rehearsal · all its dates");
    expect(db.saved[0].data.note).toBe('New job on Tuesdays');
    expect(isEveryDate(db.saved[0].data)).toBe(true);
  });

  it('one date only: as before', async () => {
    await sendAnswerNotice(answerNoticeInput(told({ series: { repeats: false } }), milo));
    expect(db.saved[0].body).toBe('Milo Reyes dropped out of "Weekly rehearsal" on Tue, Dec 29. Roster replacement needed.');
    expect(db.saved[0].data.event_date).toBe('2026-12-29');
  });

  it('in the reader’s language the inbox says it once', async () => {
    const it_ = 'Milo Reyes si è ritirato da "Weekly rehearsal".';
    await setLocalePref('it');
    expect(everyDateBody(it_, { all_dates: true })).toBe(`${it_} Si ripete: vale per tutte le sue date.`);
    expect(everyDateBody(`${it_} Si ripete: vale per tutte le sue date.`, { all_dates: true })).toBe(`${it_} Si ripete: vale per tutte le sue date.`);
    expect(everyDateBody('Milo dropped out of "X". It repeats: this is for all its dates. Roster replacement needed.', { all_dates: true })).not.toContain('Si ripete');
    expect(everyDateBody(it_, {})).toBe(it_);
  });
});

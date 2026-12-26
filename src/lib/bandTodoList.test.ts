/** The To-dos page (2.0): mine first, then the band's; late first; what is over leaves by itself. */
import { describe, expect, it } from 'vitest';
import { daysTo, eventOfTask, groupTodos, type BandTodo } from './bandTodoList';

const TODAY = '2026-11-16';
const todo = (id: string, over: Partial<BandTodo> = {}, event: Partial<BandTodo['event']> = {}): BandTodo =>
  ({
    id, event_id: `e-${id}`, title: id, is_completed: false, due_date: null, assignee_ids: [], required: false,
    ...over,
    event: { title: 'Rooftop Session', date: '2026-11-20', type: 'gig', status: 'confirmed', repeats: false, rule: null, ...event },
  }) as BandTodo;
const ids = (list: { id: string }[]) => list.map((x) => x.id);

describe('groupTodos', () => {
  it('mine, the rest of the band, and done', () => {
    const g = groupTodos([todo('his', { assignee_ids: ['you'] }), todo('mine', { assignee_ids: ['me', 'you'] }), todo('nobody'), todo('done', { assignee_ids: ['me'], is_completed: true })], 'me', TODAY);
    expect(ids(g.mine)).toEqual(['mine']);
    expect(ids(g.band)).toEqual(['his', 'nobody']);
    expect(ids(g.done)).toEqual(['done']);
  });
  it('late first, then by its date or its gig’s, required before the others', () => {
    const g = groupTodos([todo('gig day'), todo('gig day, required', { required: true }), todo('due sooner', { due_date: '2026-11-17' }), todo('late', { due_date: '2026-11-14' })], 'me', TODAY);
    expect(ids(g.band)).toEqual(['late', 'due sooner', 'gig day, required', 'gig day']);
    expect(g.band.map((x) => x.late)).toEqual([true, false, false, false]);
  });
  it('of a gig that is over, only what was for after it', () => {
    const over = { date: '2026-11-10' };
    const g = groupTodos([todo('load-in', { due_date: '2026-11-09' }, over), todo('no date', {}, over), todo('send the invoice', { due_date: '2026-11-12' }, over)], 'me', TODAY);
    expect(ids(g.band)).toEqual(['send the invoice']);
  });
  it('nothing of a cancelled gig or of somebody’s own date', () => {
    const g = groupTodos([todo('a', {}, { status: 'cancelled' }), todo('b', {}, { type: 'personal' })], 'me', TODAY);
    expect([...g.mine, ...g.band, ...g.done]).toEqual([]);
  });
});

it('reads the gig of a row, one or in a list', () => {
  const row = { title: 'Rehearsal', event_date: '2026-11-18T00:00:00', event_type: 'rehearsal' };
  expect(eventOfTask([row])).toEqual(eventOfTask(row));
  expect(eventOfTask(row)).toMatchObject({ title: 'Rehearsal', date: '2026-11-18', type: 'rehearsal', repeats: false });
});

it('counts whole days, over the clock change too', () => {
  expect(daysTo('2026-11-02', '2026-10-31')).toBe(2);
  expect(daysTo('2026-11-15', TODAY)).toBe(-1);
});

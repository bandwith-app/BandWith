import { describe, expect, it } from 'vitest';
import { formTaskDrafts, patchedFormTodo } from '../todos';

/** The to-dos of New gig, Edit gig and New rehearsal, as they are saved. Made-up band (New York). */
const band = ['leo', 'marta', 'jonah'];
const read = (over = {}) => ({
  uid: 't-saved-pa', id: 'pa', title: 'Rent PA', assignedTo: ['marta', 'gone'], required: false, dueDate: '2099-06-19',
  was: { title: 'Rent PA', assigneeIds: ['marta', 'gone'], dueDate: '2099-06-19', required: false, done: false }, ...over,
});

describe('a new one', () => {
  it('its day counted from the gig, or the day picked', () => {
    const [a, b, c] = formTaskDrafts([{ title: 'A', dueOffset: -1 }, { text: 'B', dueDate: '2099-06-11' }, { title: 'C', assignedTo: ['all'] }], band, []);
    expect(a).toMatchObject({ title: 'A', dueOffset: -1 });
    expect(b).toMatchObject({ title: 'B', dueOffset: null, dueDate: '2099-06-11' });
    expect(c.assigneeIds).toEqual([]);
  });
  it('is saved as the date the form shows: the gig moved later does not move it', () => {
    const [a, b] = formTaskDrafts([{ title: 'A', dueOffset: -1 }, { title: 'B' }], band, [], '2099-06-20');
    expect(a).toMatchObject({ dueOffset: null, dueDate: '2099-06-19' });
    expect(b).toMatchObject({ dueOffset: null, dueDate: null });
  });
  it('an id the form did not read from this event is a new one', () => {
    expect(formTaskDrafts([read()], band, [])[0]).toMatchObject({ id: undefined, was: undefined, dueDate: '2099-06-19' });
  });
});

describe('a saved one', () => {
  it('untouched: neither its day nor its people are written (it stays if the gig moves)', () => {
    const [d] = formTaskDrafts([read()], band, ['pa']);
    expect(d).not.toHaveProperty('dueOffset');
    expect(d).not.toHaveProperty('dueDate');
    expect(d.assigneeIds).toBeUndefined();
  });
  it('its day changed: written, counted from the gig as saved', () => {
    const [d] = formTaskDrafts([{ ...read(), dueOffset: -7, dueTouched: true }], band, ['pa']);
    expect(d).toMatchObject({ id: 'pa', dueOffset: -7 });
  });
  it('given to somebody else', () => {
    expect(formTaskDrafts([read({ assignedTo: ['jonah'] })], band, ['pa'])[0].assigneeIds).toEqual(['jonah']);
  });
});

it('a tap on a day: counted ones follow the gig, a picked one stays', () => {
  expect(patchedFormTodo({ key: 'a', due: '2099-06-11' }, { due: { offset: -1 } })).toMatchObject({ offset: -1, due: null, dueTouched: true });
  expect(patchedFormTodo({ key: 'a', offset: -1 }, { due: { date: '2099-06-11' } })).toMatchObject({ offset: null, due: '2099-06-11', dueTouched: true });
  expect(patchedFormTodo({ key: 'a', offset: -1 }, { title: 'x' })).toEqual({ key: 'a', offset: -1, title: 'x' });
});

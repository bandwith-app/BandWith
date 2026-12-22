import { describe, it, expect } from 'vitest';
import { pollCarryOf } from '../RehearsalPollModal';

const task = (text: string, assignedTo: string[] = ['all']) => ({ id: text, text, type: 'bring' as const, assignedTo, completed: false });

describe('what the poll keeps for the rehearsal (104)', () => {
  it('the to-dos and the repeat with its end', () => {
    expect(
      pollCarryOf({ tasks: [task('Bring charts', ['u2']), task('Book the room'), task('  ')], recurrence: 'weekly', seriesEnd: { mode: 'after', times: 4 } }),
    ).toEqual({
      tasks: [
        { title: 'Bring charts', dueOffset: undefined, assignedTo: 'u2', notes: null },
        { title: 'Book the room', dueOffset: undefined, assignedTo: null, notes: null },
      ],
      recurrence: 'weekly',
      seriesEnd: { mode: 'after', times: 4 },
    });
  });
  it('nothing to keep: null', () => {
    expect(pollCarryOf(undefined)).toBeNull();
    expect(pollCarryOf({ title: 'Extra', recurrence: 'once' })).toBeNull();
  });
});

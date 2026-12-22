/**
 * Cases 235 and 239 (12-20), the gig's Tasks list: every task says who does
 * it, a task from a to-do list marked Required says so and stays at the top
 * until it is done. The person can tick it. Made-up band (New York).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

import { EventTaskList } from '../EventTaskList';
import type { EventTask } from '@/lib/services/eventTasks';

afterEach(cleanup);

const task = (id: string, title: string, extra: Partial<EventTask> = {}): EventTask => ({
  id, event_id: 'g1', title, is_completed: false, due_date: null, assigned_to: null, assignee_ids: [], required: false, notes: null, ...extra,
});
const people = new Map([
  ['u-jonah', 'Jonah R.'],
  ['u-marta', 'Marta C.'],
  ['u-leo', 'Leo M.'],
]);

describe('the gig’s Tasks list', () => {
  it('235: says who does each task (several people, me as “You”)', () => {
    render(
      <EventTaskList
        tasks={[task('a', 'Bring the PA', { assignee_ids: ['u-jonah'] }), task('b', 'Print setlists', { assignee_ids: ['u-marta', 'u-leo'] })]}
        people={people}
        meId="u-leo"
        onToggle={() => {}}
      />,
    );
    expect(screen.getByRole('checkbox', { name: /Bring the PA/ }).textContent).toContain('Jonah R.');
    expect(screen.getByRole('checkbox', { name: /Print setlists/ }).textContent).toContain('Marta C., You');
  });

  it('235: the person ticks it done', () => {
    const onToggle = vi.fn();
    render(<EventTaskList tasks={[task('a', 'Bring the PA', { assignee_ids: ['u-jonah'] })]} people={people} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /Bring the PA/ }));
    expect(onToggle).toHaveBeenCalledWith('a');
  });

  it('239: a required task says “Required · Jonah R.” and stays on top until it is done', () => {
    const { rerender } = render(
      <EventTaskList
        tasks={[task('s', 'Soundcheck', { assignee_ids: ['u-marta'] }), task('p', 'Pack the truck', { required: true, assignee_ids: ['u-jonah'] })]}
        people={people}
        onToggle={() => {}}
      />,
    );
    const rows = screen.getAllByRole('checkbox');
    expect(rows[0].textContent).toContain('Pack the truck');
    expect(rows[0].textContent).toContain('Required · Jonah R.');
    expect(rows[1].textContent).toContain('Soundcheck');
    expect(rows[1].textContent).not.toContain('Required');

    rerender(
      <EventTaskList
        tasks={[task('s', 'Soundcheck', { assignee_ids: ['u-marta'] }), task('p', 'Pack the truck', { required: true, is_completed: true, assignee_ids: ['u-jonah'] })]}
        people={people}
        onToggle={() => {}}
      />,
    );
    expect(screen.getAllByRole('checkbox')[0].textContent).toContain('Soundcheck');
  });
});

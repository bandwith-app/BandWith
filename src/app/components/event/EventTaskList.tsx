import React from 'react';
import { DotCheckbox } from '@/app/components/ui/DotCheckbox';
import { cn } from '@/app/components/ui/utils';
import { taskPeopleNames } from '@/app/components/tasks/TaskAssignees';
import { orderTasks, type EventTask } from '@/lib/services/eventTasks';
import { parseLocalDate } from '@/lib/dates';
import { spot } from '@/lib/spotlight';
import { intlLocale, useT } from '@/lib/i18n';

/**
 * A gig's / rehearsal's to-dos on its page (TASKS). Each row says who does it
 * (235) and "Required" for a to-do list task marked so (239); required tasks
 * not done yet stay at the top. Anyone who sees the event ticks them.
 */
export const EventTaskList: React.FC<{
  tasks: EventTask[];
  /** user id → name (the band and the lineup, subs too). */
  people: Map<string, string>;
  /** Shown as "You". */
  meId?: string | null;
  activeColor?: string;
  onToggle: (id: string) => void;
}> = ({ tasks, people, meId, activeColor = 'var(--fg)', onToggle }) => {
  const t = useT();
  return (
    <div className="bg-card rounded-[16px] px-4 py-1 flex flex-col">
      {orderTasks(tasks).map((task, i) => {
        const who = taskPeopleNames(task.assignee_ids, people, { id: meId, label: t('You') });
        const meta = [
          task.required ? t('Required') : null,
          who || null,
          task.due_date
            ? t('Due {date}', { date: parseLocalDate(task.due_date).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'short' }) })
            : null,
        ].filter(Boolean);
        return (
          <div key={task.id} className={cn('flex flex-col', i > 0 && 'border-t border-border')}>
            <button
              type="button"
              role="checkbox"
              aria-checked={task.is_completed}
              {...spot('todo', task.id)}
              onClick={() => onToggle(task.id)}
              // Wider than its words by 8 px a side: the light of a notification runs around them.
              className="-mx-2 px-2 flex items-center gap-3 py-3 text-left cursor-pointer"
            >
              <DotCheckbox checked={task.is_completed} activeColor={activeColor} inactiveColor="var(--border)" />
              <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                <span className={cn('bw-body-md [overflow-wrap:anywhere]', task.is_completed && 'text-muted-foreground line-through')}>
                  {task.title}
                </span>
                {meta.length > 0 && (
                  <span className={cn('bw-label-xs [overflow-wrap:anywhere]', task.required && !task.is_completed ? 'text-foreground' : 'text-muted-foreground')}>
                    {meta.join(' · ')}
                  </span>
                )}
              </span>
            </button>
          </div>
        );
      })}
    </div>
  );
};

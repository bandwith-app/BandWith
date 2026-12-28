import React from 'react';
import { PillButton } from '@/app/components/bw';
import { cn } from '@/app/components/ui/utils';
import { dateName, formatList, useT } from '@/lib/i18n';
import { clockLabel } from '@/lib/clock';
import type { Remind } from '@/app/hooks/useRemind';

const DAY = 24 * 60 * 60 * 1000;

/** Who hasn't answered, by name, and Remind: once every 24 hours for each (350). Admins only; nothing when everybody answered. */
export const RemindWaiting: React.FC<{ remind: Remind; className?: string }> = ({ remind, className }) => {
  const t = useT();
  const { waiting, sending, failed, send } = remind;
  if (!waiting?.length) return null;
  const names = (list: typeof waiting) => formatList(list.map((w) => w.name || t('Band member')));
  const toAsk = waiting.filter((w) => !w.remindedAt);
  const asked = waiting.filter((w) => w.remindedAt);
  const next = new Date(Math.min(...asked.map((w) => Date.parse(w.remindedAt!))) + DAY);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <div data-testid="remind-waiting" className={cn('flex flex-col gap-3 min-w-0', className)}>
      {toAsk.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 min-w-0">
          <p className="bw-body-md flex-[1_1_12rem] min-w-0 [overflow-wrap:anywhere]">{t('No answer from {names}', { names: names(toAsk) })}</p>
          <PillButton variant="outline" size="sm" fullWidth={false} className="shrink-0" loading={sending} onClick={() => void send()}>
            {t('Remind')}
          </PillButton>
        </div>
      )}
      <div role="status" className="flex flex-col gap-1 empty:hidden">
        {failed && <p className="bw-body-sm text-destructive">{t('No reminder went out. Check your connection and try again.')}</p>}
        {asked.length > 0 && (
          <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
            {t('Reminded: {names}. You can remind them again after {when}.', {
              names: names(asked),
              when: `${dateName(next, { weekday: 'short', month: 'short', day: 'numeric' })}, ${clockLabel(`${pad(next.getHours())}:${pad(next.getMinutes())}`)}`,
            })}
          </p>
        )}
      </div>
    </div>
  );
};

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { Check } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { clashQuestion, onClashQuestion } from '@/lib/changedMeanwhile';
import { unitLabel, unitText } from '@/lib/eventRowWords';
import type { RowClash } from '@/lib/eventRowChange';

/** Both versions, to read (the "Not saved" list: the buttons under it pick one). */
export const ClashVersions: React.FC<{ clash: RowClash }> = ({ clash }) => {
  const t = useT();
  return (
    <div className="flex flex-col gap-2 min-w-0">
      <span className="bw-label-sm">{unitLabel(clash.unit, t)}</span>
      {(['mine', 'theirs'] as const).map((side) => (
        <p key={side} className="bw-body-sm whitespace-pre-wrap [overflow-wrap:anywhere] select-text">
          <span className="bw-label-xs opacity-70 block">{side === 'mine' ? t('Yours') : t('Theirs')}</span>
          {unitText(clash.unit, clash[side], t)}
        </p>
      ))}
    </div>
  );
};

/**
 * Someone else changed the same field while this edit was open: nothing is
 * saved until one of the two is picked for each (second audit E1). Closing it
 * goes back to the form, with what was typed.
 */
export const ChangedMeanwhileSheet: React.FC = () => {
  const t = useT();
  const q = useSyncExternalStore(onClashQuestion, clashQuestion);
  const [picked, setPicked] = useState<Record<string, 'mine' | 'theirs'>>({});
  useEffect(() => setPicked({}), [q]);
  const all = !!q && q.clashes.every((c) => picked[c.unit]);
  const hintId = React.useId();
  return (
    <BwSheet
      open={!!q}
      onClose={() => q?.answer(null)}
      closeLabel={t('Close')}
      tone="light"
      zIndex={180}
      overline={q?.title ?? ''}
      title={t('Which one stays?')}
      footer={
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-[2fr_3fr] gap-3">
            <PillButton variant="outline" size="lg" onClick={() => q?.answer(null)}>
              {t('Go back')}
            </PillButton>
            <PillButton size="lg" disabled={!all} aria-describedby={all ? undefined : hintId} onClick={() => q?.answer(picked)}>
              {t('Save')}
            </PillButton>
          </div>
          {!all && (
            <p id={hintId} className="text-sm text-muted-foreground text-center">
              {t('Pick the one to keep to save.')}
            </p>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <p className="bw-body-md text-muted-foreground">
          {t('This was changed elsewhere while you were editing. Pick the one to keep.')}
        </p>
        {q?.clashes.map((clash) => (
          <div key={clash.unit} role="radiogroup" aria-label={unitLabel(clash.unit, t)} className="flex flex-col gap-2 min-w-0">
            <span className="bw-label-sm">{unitLabel(clash.unit, t)}</span>
            {(['mine', 'theirs'] as const).map((side) => {
              const on = picked[clash.unit] === side;
              return (
                <button
                  key={side}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setPicked((p) => ({ ...p, [clash.unit]: side }))}
                  className={cn(
                    'flex items-start gap-3 min-h-14 w-full rounded-[16px] border p-4 text-left min-w-0',
                    on ? 'border-foreground bg-foreground/[0.06]' : 'border-border',
                  )}
                >
                  <span className="flex-1 min-w-0">
                    <span className="bw-label-xs text-muted-foreground block">{side === 'mine' ? t('Yours') : t('Theirs')}</span>
                    <span className="bw-body-md whitespace-pre-wrap [overflow-wrap:anywhere]">{unitText(clash.unit, clash[side], t)}</span>
                  </span>
                  <Check aria-hidden className={cn('w-5 h-5 shrink-0 mt-1', !on && 'invisible')} />
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </BwSheet>
  );
};

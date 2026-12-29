import React, { useEffect, useState } from 'react';
import { notShownText } from '@/lib/notShown';
import { AboveButton } from '@/app/components/bw/AboveButton';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { Check } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { useClashQuestion } from '@/lib/changedMeanwhile';
import { clashLabel, unitText } from '@/lib/eventRowWords';
import type { RowClash } from '@/lib/eventRowChange';

/** Both versions, to read (the "Not saved" list: the buttons under it pick one). */
export const ClashVersions: React.FC<{ clash: RowClash }> = ({ clash }) => {
  const t = useT();
  const texts = { mine: unitText(clash.unit, clash.mine, t), theirs: unitText(clash.unit, clash.theirs, t) };
  // A city the address already has is left out of the place: said when it is what differs.
  if (texts.mine === texts.theirs && clash.unit === 'place' && clash.mine.venue_city !== clash.theirs.venue_city)
    for (const side of ['mine', 'theirs'] as const) texts[side] += ` · ${t('City')}: ${String(clash[side].venue_city ?? '')}`;
  return (
    <div className="flex flex-col gap-2 min-w-0">
      <span className="bw-label-sm">{clashLabel(clash, t)}</span>
      {(['mine', 'theirs'] as const).map((side) => (
        <p key={side} className="bw-body-sm whitespace-pre-wrap [overflow-wrap:anywhere] select-text">
          <span className="bw-label-xs opacity-70 block">{side === 'mine' ? t('Yours') : t('Theirs')}</span>
          {texts[side]}
        </p>
      ))}
      {texts.mine === texts.theirs && <p className="bw-body-sm opacity-70">{notShownText(null, clash.at, t)}</p>}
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
  const q = useClashQuestion();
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
            <AboveButton>
            <PillButton variant="outline" size="lg" onClick={() => q?.answer(null)}>
              {t('Go back')}
            </PillButton>
            </AboveButton>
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
          <div key={clash.unit} role="radiogroup" aria-label={clashLabel(clash, t)} className="@container flex flex-col gap-2 min-w-0">
            <span className="bw-label-sm">{clashLabel(clash, t)}</span>
            {/* Side by side where there is room: on a phone held sideways the second one would be under the edge. */}
            <div className="grid gap-2 @lg:grid-cols-2">
              {(['mine', 'theirs'] as const).map((side) => {
                const on = picked[clash.unit] === side;
                const pick = (to: 'mine' | 'theirs') => setPicked((p) => ({ ...p, [clash.unit]: to }));
                return (
                  <button
                    key={side}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    // One stop for Tab; the arrows move between the two and pick.
                    tabIndex={on || (!picked[clash.unit] && side === 'mine') ? 0 : -1}
                    onKeyDown={(e) => {
                      if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
                      e.preventDefault();
                      const other = side === 'mine' ? 'theirs' : 'mine';
                      pick(other);
                      e.currentTarget.parentElement?.querySelector<HTMLElement>(`[data-side="${other}"]`)?.focus();
                    }}
                    data-side={side}
                    onClick={() => pick(side)}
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
          </div>
        ))}
      </div>
    </BwSheet>
  );
};

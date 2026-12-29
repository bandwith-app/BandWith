import React, { useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { ActionError } from '@/app/components/bw/SaveStatus';
import { useT } from '@/lib/i18n';
import type { StageData } from '@/lib/stagePlot';
import { STAGE_FIELDS, sameSection, type StageConflict, type StageField } from './useEventStage';

type T = ReturnType<typeof useT>;

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** Who changed the stage, as the sheet's title says it. */
export function conflictTitle(c: StageConflict, t: T): string {
  if (c.byMe) return t('The stage changed on another screen');
  if (!c.by) return t('The venue answered while you were editing');
  if (c.byName) return t('{name} changed the stage', { name: firstName(c.byName) });
  return t('Another admin changed the stage');
}


/** One section of the stage in a few words, to set side by side. */
function summary(f: StageField, s: StageData, t: T): string {
  switch (f) {
    case 'plots':
      return s.plots.map((p) => `${p.name} (${p.items.length})`).join(', ') || '—';
    case 'inputs':
      return s.inputs.length ? `${t('{count} CH', { count: s.inputs.length })}: ${s.inputs.map((c) => c.source).filter(Boolean).join(', ')}` : '—';
    case 'inputDetails':
      return Object.keys(s.inputDetails ?? {}).length === 1
        ? t('{count} channel with details', { count: 1 })
        : t('{count} channels with details', { count: Object.keys(s.inputDetails ?? {}).length });
    case 'monitorMixes':
      return (s.monitorMixes ?? []).map((m) => [m.who, m.wants].filter(Boolean).join(': ') || m.kind).join(', ') || '—';
    case 'mixer':
      return s.mixer || '—';
    case 'bandBrings':
      return s.bandBrings.join(', ') || '—';
    case 'venueProvides':
      return s.venueProvides.join(', ') || '—';
    case 'venueAgreed':
      return s.venueAgreed ? t('The venue agreed') : t('Not confirmed');
    case 'showInfo': {
      const i = s.showInfo ?? {};
      return [i.contactName, i.contactPhone, i.doors && `${t('Doors')} ${i.doors}`, i.curfew && `${t('Curfew')} ${i.curfew}`].filter(Boolean).join(' · ') || '—';
    }
  }
}

function sectionLabel(f: StageField, t: T): string {
  switch (f) {
    case 'plots':
      return t('Stage plot');
    case 'inputs':
      return t('Input list');
    case 'inputDetails':
      return t('Channel details');
    case 'monitorMixes':
      return t('Monitor mixes');
    case 'mixer':
      return t('Mixer');
    case 'bandBrings':
      return t('Band brings');
    case 'venueProvides':
      return t('Venue provides');
    case 'venueAgreed':
      return t('Venue agreed');
    case 'showInfo':
      return t('Day of show');
  }
}

/**
 * Case 260: someone else saved the stage after this screen loaded it. Nothing
 * of mine is written until I choose: See both (what differs, theirs and
 * mine), Use mine (my changes over theirs; what I didn't touch stays theirs),
 * or keep theirs.
 */
export const StageConflictSheet: React.FC<{
  conflict: StageConflict | null | undefined;
  busy: boolean;
  /** The X or the scrim: decide later; nothing is written and my editor stays open. */
  onClose: () => void;
  onUseMine: () => void;
  onUseTheirs: () => void;
  /** "Use mine" did not save: said above the buttons, with Try again. */
  error?: string | null;
}> = ({ conflict, busy, onClose, onUseMine, onUseTheirs, error }) => {
  const t = useT();
  const [both, setBoth] = useState(false);
  const c = conflict ?? null;
  // Each new question starts folded (one may replace another while open).
  const [asked, setAsked] = useState(c);
  if (c !== asked) {
    setAsked(c);
    setBoth(false);
  }
  const who = c ? (c.byMe ? t('Other screen') : !c.by ? t('Venue') : c.byName ? firstName(c.byName) : t('Other admin')) : '';
  // A suggestion saved as it was: nothing of mine to put over theirs.
  const nothingMine = c?.mineChanged?.length === 0;
  const rows = c ? STAGE_FIELDS.filter((f) => !sameSection(f, c.mine[f], c.theirs[f])) : [];
  return (
    <BwSheet
      open={!!c}
      onClose={onClose}
      closeLabel={t('Close')}
      zIndex={170}
      tone="light"
      overline={t('Rider & stage')}
      title={c ? conflictTitle(c, t) : ''}
      footer={
        <div className="flex flex-col gap-2">
          {error && <ActionError message={error} onRetry={onUseMine} retrying={busy} />}
          {!both && (
            <PillButton onClick={() => setBoth(true)} disabled={busy}>
              {t('See both')}
            </PillButton>
          )}
          {!nothingMine && (
            <PillButton variant={both ? 'primary' : 'outline'} loading={busy} onClick={onUseMine}>
              {t('Use mine')}
            </PillButton>
          )}
          <PillButton variant={nothingMine && both ? 'primary' : 'outline'} disabled={busy} onClick={onUseTheirs}>
            {t('Keep theirs')}
          </PillButton>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="bw-body-md text-muted-foreground">
          {t('Your change is not saved yet. The stage on screen is the one saved now.')}
        </p>
        {both && (
          <ul className="flex flex-col gap-2" aria-label={t('What differs')}>
            {rows.map((f) => {
              const mineTaken = !c!.mineChanged || c!.mineChanged.includes(f);
              return (
                <li key={f} className="rounded-[16px] bg-foreground/[0.06] p-3 flex flex-col gap-1.5 min-w-0">
                  <span className="bw-label-xs text-muted-foreground">{sectionLabel(f, t).toUpperCase()}</span>
                  <span className="bw-body-sm break-words">
                    <span className="bw-label-xs mr-1.5">{who.toUpperCase()}</span>
                    {summary(f, c!.theirs, t)}
                  </span>
                  <span className="bw-body-sm break-words">
                    <span className="bw-label-xs mr-1.5">{t('YOURS')}</span>
                    {summary(f, c!.mine, t)}
                  </span>
                  {!mineTaken && <span className="bw-body-sm text-muted-foreground">{t("You didn't change this: theirs stays.")}</span>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </BwSheet>
  );
};

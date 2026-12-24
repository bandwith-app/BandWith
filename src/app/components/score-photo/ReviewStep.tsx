import React from 'react';
import { RotateCcw } from '@/app/components/icons';
import { FormError, IconButton, PillButton } from '@/app/components/bw';
import { useT } from '@/lib/i18n';
import type { CheckAction, CheckState } from '@/lib/scorePhoto/edit';
import { barNumber } from '@/lib/scorePhoto/score';
import { toMusicXml } from '@/lib/scorePhoto/toMusicXml';
import { NotesPicture } from './NotesPicture';
import { ScanShell } from './ScanShell';
import { barName, partName } from './texts';

/** Everything doubtful was seen: the whole score once, any bar can still be opened, then it goes to the band. */
export const ReviewStep: React.FC<{
  songTitle: string;
  state: CheckState;
  dispatch: (a: CheckAction) => void;
  busy: boolean;
  error: string | null;
  onFix: (part: number, bar: number) => void;
  onAccept: () => void;
  onBack: () => void;
}> = ({ songTitle, state, dispatch, busy, error, onFix, onAccept, onBack }) => {
  const t = useT();
  const xml = React.useMemo(() => toMusicXml(state.score), [state.score]);
  const bars = state.score.places.length;
  const seen = state.items.length;
  return (
    <ScanShell
      step="review"
      overline={seen === 0 ? t('No doubtful bars found') : t('Every doubtful bar checked')}
      title={songTitle}
      onBack={onBack}
      actions={<IconButton size="sm" label={t('Undo')} icon={<RotateCcw />} disabled={!state.past.length || busy} onClick={() => dispatch({ type: 'undo' })} />}
      footer={
        <div className="flex flex-col gap-2">
          {error && <FormError>{error}</FormError>}
          <PillButton onClick={onAccept} loading={busy}>
            {t('Use this score')}
          </PillButton>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="bw-body-md text-muted-foreground">
          {t('Compare it with the paper once more: reading a photo can miss a mistake. Tap a bar to fix it. The band sees the score only after this.')}
        </p>
        <NotesPicture
          xml={xml}
          label={bars === 1 ? t('The score, 1 bar') : t('The score, {count} bars', { count: bars })}
          onBar={busy ? undefined : onFix}
          barLabel={(part, bar) => {
            const at = t('Fix {bar}', { bar: barName(barNumber(state.score, bar), t) });
            return state.score.parts.length > 1 ? `${at}, ${partName(state.score.parts[part], part, t)}` : at;
          }}
        />
      </div>
    </ScanShell>
  );
};

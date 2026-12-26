import React from 'react';
import { ChordChartView } from '@/app/components/ui/ChordChart';
import { ErrorBoundary } from '@/app/components/ui/ErrorBoundary';
import { useT } from '@/lib/i18n';
import type { SongChart } from '@/lib/ireal';
import { chartChanges } from '@/lib/mySongs/chartChanges';
import { playableChart } from '@/lib/practiceFollow';

type Chart = SongChart | null | undefined;

/** No chart is something to show too; a broken one isn't. */
export const canDraw = (chart: Chart) => !chart || (!!playableChart(chart) && chart.sections.every((s) => s.bars.every((b) => b.ending == null || typeof b.ending === 'number')));

/** It broke while it was being drawn: whoever shows it hears of it. */
const Failed: React.FC<{ onFail: () => void }> = ({ onFail }) => {
  React.useEffect(onFail, []); // eslint-disable-line react-hooks/exhaustive-deps -- once
  return null;
};

/** The band's chart and a member's, one over the other, the bars that differ marked in both: what an admin says yes to. */
export const ChartPair: React.FC<{ band: Chart; theirs: Chart; name: string; drawn: boolean; onFail: () => void }> = ({ band, theirs, name, drawn, onFail }) => {
  const t = useT();
  const changes = React.useMemo(() => chartChanges(band, theirs), [band, theirs]);
  if (!drawn) return <p className="bw-body-md">{t('This chart can’t be shown here.')}</p>;
  return (
    <ErrorBoundary fallback={<Failed onFail={onFail} />}>
      <div className="flex flex-col gap-5" data-testid="chart-pair">
        {[
          { label: t('The band’s'), chart: band, changed: changes.from },
          { label: t('{name}’s', { name }), chart: theirs, changed: changes.to },
        ].map(({ label, chart, changed }) => (
          <div key={label} role="group" aria-label={label} className="flex flex-col gap-2">
            <p className="bw-label-sm text-muted-foreground" aria-hidden>{label}</p>
            {chart ? <ChordChartView chart={chart} size={18} changed={changed} className="w-full flex flex-col gap-4" /> : <p className="bw-body-md">{t('No chart')}</p>}
          </div>
        ))}
      </div>
    </ErrorBoundary>
  );
};

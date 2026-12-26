import React from 'react';
import { ChordChartView } from '@/app/components/ui/ChordChart';
import { ErrorBoundary } from '@/app/components/ui/ErrorBoundary';
import { useT } from '@/lib/i18n';
import type { SongChart } from '@/lib/ireal';
import { playableChart } from '@/lib/practiceFollow';

type Chart = SongChart | null | undefined;

/** No chart is something to show too; a broken one isn't. */
export const canDraw = (chart: Chart) => !chart || !!playableChart(chart);

/** It broke while it was being drawn: whoever shows it hears of it. */
const Failed: React.FC<{ onFail: () => void }> = ({ onFail }) => {
  React.useEffect(onFail, []); // eslint-disable-line react-hooks/exhaustive-deps -- once
  return null;
};

/** The band's chart and a member's, one over the other: what an admin says yes to. */
export const ChartPair: React.FC<{ band: Chart; theirs: Chart; name: string; drawn: boolean; onFail: () => void }> = ({ band, theirs, name, drawn, onFail }) => {
  const t = useT();
  if (!drawn) return <p className="bw-body-md">{t('This chart can’t be shown here.')}</p>;
  return (
    <ErrorBoundary fallback={<Failed onFail={onFail} />}>
      <div className="flex flex-col gap-5" data-testid="chart-pair">
        {[
          { label: t('The band’s'), chart: band },
          { label: t('{name}’s', { name }), chart: theirs },
        ].map(({ label, chart }) => (
          <div key={label} role="group" aria-label={label} className="flex flex-col gap-2">
            <p className="bw-label-sm text-muted-foreground" aria-hidden>{label}</p>
            {chart ? <ChordChartView chart={chart} size={18} showLegend={false} className="w-full flex flex-col gap-4" /> : <p className="bw-body-md">{t('No chart')}</p>}
          </div>
        ))}
      </div>
    </ErrorBoundary>
  );
};

/**
 * The band's input list for its musicians: their own rows first, asking how
 * they plug in, then everybody's and the list it makes, to read. The list
 * itself is edited in the band rider, by admins.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { FullScreenSheet } from '@/app/components/bw/Sheets';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { SkeletonRows } from '@/app/components/ui/EmptyState';
import { HomeLabel } from '@/app/components/home/HomeLabel';
import { useT } from '@/lib/i18n';
import { getBandStage } from '@/lib/services/bandStage';
import type { LineupPlayer, StageData } from '@/lib/stagePlot';
import { InputListTable } from './RiderParts';
import { PlugInCard } from './PlugIn';
import { usePlugIns } from './usePlugIns';

interface InputListProps {
  bandId: string;
  bandName: string;
  lineup: LineupPlayer[];
  userId?: string;
  isAdmin: boolean;
}

const InputListPage: React.FC<Omit<InputListProps, 'bandName'>> = ({ bandId, lineup, userId, isAdmin }) => {
  const t = useT();
  /** Undefined: being read. Null: no band rider yet. */
  const [stage, setStage] = useState<StageData | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const plug = usePlugIns({ bandId, lineup, userId, onStage: setStage });
  const load = useCallback(() => {
    setFailed(false);
    getBandStage(bandId)
      .then((r) => (r.error ? setFailed(true) : setStage(r.data?.stage ?? null)))
      .catch(() => setFailed(true));
  }, [bandId]);
  useEffect(load, [load]);
  return (
    <div className="flex flex-col gap-8" data-testid="band-input-list">
      {failed || plug.failed ? (
        <LoadFailed
          message={t('Couldn’t load the input list')}
          onRetry={() => {
            load();
            plug.reload();
          }}
        />
      ) : stage === undefined || plug.loading ? (
        <SkeletonRows />
      ) : (
        <>
          {plug.available && <PlugInCard plug={plug} stage={stage} userId={userId} isAdmin={isAdmin} openMine />}
          {!!stage?.inputs.length && (
            <section className="flex flex-col gap-3" aria-label={t('The list')}>
              <HomeLabel meta={[t('{count} CH', { count: stage.inputs.length }), stage.mixer].filter(Boolean).join(' · ')}>{t('The list')}</HomeLabel>
              <InputListTable inputs={stage.inputs} details={stage.inputDetails} />
            </section>
          )}
        </>
      )}
    </div>
  );
};

export const InputListScreen: React.FC<InputListProps & { open: boolean; onClose: () => void }> = ({ open, onClose, bandName, ...page }) => {
  const t = useT();
  return (
    <FullScreenSheet open={open} onClose={onClose} title={t('Input list')} overline={bandName} zIndex={126}>
      <InputListPage {...page} />
    </FullScreenSheet>
  );
};

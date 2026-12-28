/**
 * Plan R6 (decision D2), on a gig's Rider & stage page, admins only: how the
 * gig's own copy differs from the band rider ("2 differences from the band rider") and
 * "Save this gig's rider as the band rider". Replacing an existing band
 * rider asks first.
 */
import React, { useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { useT } from '@/lib/i18n';
import { differencesFromLabel, sectionName, type RiderSection } from '@/lib/bandRider';

export const BandRiderNote: React.FC<{
  /** The band already has a rider. */
  exists: boolean;
  changes: RiderSection[];
  onSave: () => Promise<boolean>;
}> = ({ exists, changes, onSave }) => {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      if (await onSave()) setConfirm(false);
    } finally {
      setBusy(false);
    }
  };
  const same = exists && changes.length === 0;
  return (
    <section className="bg-card rounded-[20px] p-4 flex items-center gap-3 flex-wrap" aria-label={t('Band rider')}>
      <span className="flex-1 min-w-[180px] flex flex-col gap-1">
        <span className="bw-label-xs text-muted-foreground">{t('BAND RIDER')}</span>
        <span className="bw-h3 normal-case">
          {!exists ? t('No band rider yet') : same ? t('Same as the band rider') : differencesFromLabel(changes.length, t)}
        </span>
        <span className="bw-body-sm text-muted-foreground">
          {!exists
            ? t("Save this gig's rider as the band rider and new gigs start from it.")
            : same
              ? t('Changes you make here stay on this gig.')
              : changes.map((c) => sectionName(c, t)).join(' · ')}
        </span>
      </span>
      {!same && (
        <PillButton size="sm" fullWidth={false} variant="outline" loading={busy && !confirm} disabled={busy} onClick={() => (exists ? setConfirm(true) : void save())}>
          {t('SAVE AS BAND RIDER')}
        </PillButton>
      )}
      <BwSheet
        open={confirm}
        onClose={() => setConfirm(false)}
        closeLabel={t('Close')}
        zIndex={130}
        overline={t('Band rider')}
        title={t('Replace the band rider?')}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <PillButton variant="outline" className="border-sheet-foreground text-sheet-foreground" disabled={busy} onClick={() => setConfirm(false)}>
              {t('CANCEL')}
            </PillButton>
            <PillButton loading={busy} onClick={save}>
              {t('REPLACE')}
            </PillButton>
          </div>
        }
      >
        <p className="bw-body-md text-sheet-foreground/80">
          {t("New gigs will start from this gig's rider. Gigs you already created keep theirs until you update them.")}
        </p>
      </BwSheet>
    </section>
  );
};

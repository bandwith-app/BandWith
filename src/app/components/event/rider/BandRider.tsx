/**
 * The band rider's own screen (plan R6, decision D2), opened from Band
 * settings › Rider & stage. The same editors as a gig's Rider & stage on the
 * band's template, its hospitality & notes, and "Update gigs coming up":
 * the upcoming gigs whose copy differs, asked one by one. A rider already
 * sent gets a new version, never an edit in place.
 */
import React, { useEffect, useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { Pencil } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { changesLabel, sectionName, TERMS_MAX } from '@/lib/bandRider';
import { applyBandRiderToGig, listGigsToUpdate, type GigToUpdate } from '@/lib/services/bandStage';
import type { LineupPlayer } from '@/lib/stagePlot';
import type { StageUnits } from '@/lib/stageUnits';
import { RiderStageScreen } from './RiderStage';
import { shortDate } from './RiderParts';
import { useBandRider } from './useBandRider';

type Applied = { error: Error | null; newVersion: number | null };

/** One gig at a time: what differs, UPDATE THIS GIG or SKIP; a summary at the end. */
export const UpdateGigsSheet: React.FC<{
  open: boolean;
  gigs: GigToUpdate[];
  onApply: (gig: GigToUpdate) => Promise<Applied>;
  onClose: () => void;
  zIndex?: number;
}> = ({ open, gigs, onApply, onClose, zIndex = 130 }) => {
  const t = useT();
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [updated, setUpdated] = useState<{ title: string; newVersion: number | null }[]>([]);
  useEffect(() => {
    if (!open) return;
    setAt(0);
    setFailed(false);
    setUpdated([]);
  }, [open, gigs]);
  const gig = gigs[at];
  const done = !gig;
  const skipped = gigs.length - updated.length;
  const update = async () => {
    if (!gig || busy) return;
    setBusy(true);
    setFailed(false);
    const res = await onApply(gig).catch((error: Error) => ({ error, newVersion: null }));
    setBusy(false);
    if (res.error) {
      console.warn('[band rider] update gig:', res.error);
      setFailed(true);
      return;
    }
    setUpdated((u) => [...u, { title: gig.title, newVersion: res.newVersion }]);
    setAt((i) => i + 1);
  };
  const summary = [
    updated.length === 1 ? t('1 gig updated') : t('{count} gigs updated', { count: updated.length }),
    skipped > 0 ? t('{count} left as it is', { count: skipped }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const reshare = updated.filter((u) => u.newVersion);
  return (
    <BwSheet
      open={open}
      onClose={onClose}
      closeLabel={t('Close')}
      zIndex={zIndex}
      overline={t('Band rider')}
      title={t('Update gigs coming up')}
      footer={
        done ? (
          <PillButton onClick={onClose}>{t('DONE')}</PillButton>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <PillButton
              variant="outline"
              className="border-sheet-foreground text-sheet-foreground"
              disabled={busy}
              onClick={() => {
                setFailed(false);
                setAt((i) => i + 1);
              }}
            >
              {t('SKIP')}
            </PillButton>
            <PillButton loading={busy} onClick={update}>
              {t('UPDATE THIS GIG')}
            </PillButton>
          </div>
        )
      }
    >
      {done ? (
        <div className="flex flex-col gap-3" role="status">
          <p className="bw-h3 normal-case text-sheet-foreground">{summary}</p>
          {reshare.length > 0 && (
            <ul className="flex flex-col gap-1">
              {reshare.map((u) => (
                <li key={u.title} className="bw-body-sm text-sheet-foreground/80">
                  {t('{gig}: rider v{version}, to share again', { gig: u.title, version: u.newVersion ?? 1 })}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <span className="bw-label-xs text-sheet-foreground/70">
              {[gig.date ? shortDate(`${gig.date.slice(0, 10)}T12:00:00`).toUpperCase() : null, gig.venue?.toUpperCase()].filter(Boolean).join(' · ')}
            </span>
            <span className="bw-label-xs text-sheet-foreground/70 shrink-0">{t('{done} of {total}', { done: at + 1, total: gigs.length })}</span>
          </div>
          <p className="bw-h2 normal-case text-sheet-foreground [overflow-wrap:anywhere]">{gig.title}</p>
          <div className="rounded-[16px] bg-sheet-foreground/[0.08] p-3 flex flex-col gap-1">
            <span className="bw-label-sm text-sheet-foreground">{changesLabel(gig.changes.length, t)}</span>
            <span className="bw-body-sm text-sheet-foreground/80">{gig.changes.map((c) => sectionName(c, t)).join(' · ')}</span>
          </div>
          <p className="bw-body-sm text-sheet-foreground/80">
            {gig.rider?.sent
              ? t('Rider v{version} is with the venue. Updating makes v{next}: share it again so they see it.', {
                  version: gig.rider.version,
                  next: Math.min(999, gig.rider.version + 1),
                })
              : t("Updating replaces this gig's changes with the band rider. Its day of show stays.")}
          </p>
          {failed && (
            <p role="alert" className="bw-body-sm text-destructive">
              {t('Could not save. Try again.')}
            </p>
          )}
        </div>
      )}
    </BwSheet>
  );
};

/** Hospitality & notes: the band's usual text, the start of each gig's "Notes & terms". */
const TermsSheet: React.FC<{ open: boolean; terms: string; onClose: () => void; onSave: (text: string) => Promise<boolean> }> = ({ open, terms, onClose, onSave }) => {
  const t = useT();
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open) return;
    setText(terms);
    setFailed(false);
  }, [open, terms]);
  const save = async (): Promise<boolean> => {
    setSaving(true);
    setFailed(false);
    const ok = await onSave(text.trim());
    setSaving(false);
    setFailed(!ok);
    return ok;
  };
  const notSaved = failed ? `${t('Could not save the changes.')} ${t('Check your connection and try again.')}` : null;
  return (
    <BwSheet
      open={open}
      onClose={onClose}
      closeLabel={t('Close')}
      zIndex={130}
      overline={t('Band rider')}
      title={t('Hospitality & notes')}
      leaveGuard={{ dirty: open && text.trim() !== terms.trim(), busy: saving, onSave: save, saveError: notSaved }}
      footer={
        <PillButton
          loading={saving}
          onClick={async () => {
            if (await save()) onClose();
          }}
        >
          {t('SAVE')}
        </PillButton>
      }
    >
      <label className="flex flex-col gap-2">
        <span className="bw-body-sm text-sheet-foreground/70">{t("Meals, green room, parking, load-in… A new rider for a gig starts with this text.")}</span>
        <textarea
          aria-label={t('Hospitality & notes')}
          className="w-full min-h-[200px] rounded-[16px] bg-foreground/[0.08] p-3 bw-body-md outline-none focus:ring-2 focus:ring-white/60 resize-y"
          maxLength={TERMS_MAX}
          value={text}
          readOnly={saving}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      {notSaved && (
        <p role="alert" className="bw-body-sm text-destructive mt-3">
          {notSaved}
        </p>
      )}
    </BwSheet>
  );
};

export const BandRiderScreen: React.FC<{
  bandId: string;
  bandName: string;
  /** The band's members, for the first suggestion and the WHO column. */
  lineup: LineupPlayer[];
  units: StageUnits;
  onClose: () => void;
  zIndex?: number;
}> = ({ bandId, bandName, lineup, units, onClose, zIndex = 126 }) => {
  const t = useT();
  const band = useBandRider({ bandId, lineup, units });
  const [editingTerms, setEditingTerms] = useState(false);
  const [checking, setChecking] = useState(false);
  const [gigs, setGigs] = useState<GigToUpdate[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const people = lineup.map((p) => p.name.trim().split(/\s+/)[0]).filter(Boolean);

  const findGigs = async () => {
    if (!band.rider || checking) return;
    setChecking(true);
    setNotice(null);
    const { data, error } = await listGigsToUpdate(bandId, band.rider);
    setChecking(false);
    if (error) setNotice(t('Could not load the gigs. Try again.'));
    else if (data.length === 0) setNotice(t('Every gig coming up already matches the band rider.'));
    else setGigs(data);
  };

  const top = (
    <section className="bg-card rounded-[24px] p-4 flex flex-col gap-3" aria-label={t('Band rider')}>
      <p className="bw-body-sm text-muted-foreground">
        {t('New gigs start from this rider. Each gig keeps its own copy, so a rider you already sent never changes on its own.')}
      </p>
      {band.ready && (
        <div className="flex items-center gap-3 flex-wrap">
          <PillButton size="sm" fullWidth={false} variant="outline" loading={checking} onClick={findGigs}>
            {t('UPDATE GIGS COMING UP')}
          </PillButton>
          {notice && (
            <span role="status" className="bw-body-sm text-muted-foreground flex-1 min-w-[180px]">
              {notice}
            </span>
          )}
        </div>
      )}
    </section>
  );

  const after = (
    <section className="bg-card rounded-[24px] p-4 flex flex-col gap-2" aria-label={t('Hospitality & notes')}>
      <div className="flex items-center justify-between gap-3 min-h-9">
        <h3 className="bw-h2">{t('HOSPITALITY & NOTES')}</h3>
        <button
          type="button"
          onClick={() => setEditingTerms(true)}
          aria-label={t('Edit hospitality & notes')}
          className="h-9 px-1 shrink-0 bw-button-sm inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground cursor-pointer"
        >
          <Pencil className="w-3.5 h-3.5" />
          {t('EDIT')}
        </button>
      </div>
      <p className="bw-body-sm text-muted-foreground whitespace-pre-line [overflow-wrap:anywhere] line-clamp-[12]">
        {band.terms || t("Meals, green room, parking, load-in… A new rider for a gig starts with this text.")}
      </p>
    </section>
  );

  return (
    <>
      <RiderStageScreen
        state={band.state}
        isAdmin
        eventTitle={bandName}
        people={people}
        canEditPlot
        onClose={onClose}
        zIndex={zIndex}
        heading={t('BAND RIDER')}
        template={{ top, after }}
        instead={
          band.failed ? (
            <LoadFailed message={t('Could not load the rider & stage.')} onRetry={band.reload} />
          ) : band.loading ? (
            <p role="status" className="bg-card rounded-[20px] p-5 bw-body-md text-muted-foreground">
              {t('LOADING…')}
            </p>
          ) : undefined
        }
      />
      <TermsSheet open={editingTerms} terms={band.terms} onClose={() => setEditingTerms(false)} onSave={band.saveTerms} />
      <UpdateGigsSheet
        open={!!gigs}
        gigs={gigs ?? []}
        onClose={() => setGigs(null)}
        onApply={(gig) => (band.rider ? applyBandRiderToGig(bandId, gig, band.rider) : Promise.resolve({ error: new Error('no band rider'), newVersion: null }))}
      />
    </>
  );
};

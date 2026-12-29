/**
 * The band rider's own screen (plan R6, decision D2), opened from Band
 * settings › Rider & stage and from Riders. One screen: each part folded to
 * what it holds, with the same editors as a gig's Rider & stage; the coming
 * gigs whose copy differs; and "Share rider" (see it, its PDF, or a gig's link).
 * A rider already sent gets a new version, never an edit in place.
 */
import { writtenByHand } from '@/lib/plugIn';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronRight, Eye, FileText, Link, Share2 } from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { FullScreenSheet } from '@/app/components/bw/Sheets';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { FormCard } from '@/app/components/bw/FormRow';
import { HomeLabel, ROW_TITLE } from '@/app/components/home/HomeLabel';
import { cn } from '@/app/components/ui/utils';
import { FormError, PillButton } from '@/app/components/bw/Form';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { SkeletonRows } from '@/app/components/ui/EmptyState';
import { useT } from '@/lib/i18n';
import { changeDetail, differencesFromLabel, differencesLabel, sectionName, TERMS_MAX, type BandRider } from '@/lib/bandRider';
import { applyBandRiderToGig, listGigsToUpdate, type GigToUpdate } from '@/lib/services/bandStage';
import type { LineupPlayer, StageData } from '@/lib/stagePlot';
import { stageSizeIn, type StageUnits } from '@/lib/stageUnits';
import { RiderStageScreen } from './RiderStage';
import { InputListTable, shortDate, WhoBringsWhat } from './RiderParts';
import { StagePlotView } from './StagePlotView';
import { MonitorMixesCard } from './MonitorMixes';
import { useBandRider } from './useBandRider';
import { PlugInCard } from './PlugIn';
import { usePlugIns } from './usePlugIns';

type Applied = { error: Error | null; newVersion: number | null };

const Row: React.FC<{ icon?: React.ReactNode; title: string; line: string; busy?: boolean; onClick?: () => void }> = ({ icon, title, line, busy, onClick }) => {
  const words = (
    <>
      {icon}
      <span className="flex-1 min-w-0 flex flex-col gap-1">
        <span className={ROW_TITLE}>{title}</span>
        <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{line}</span>
      </span>
    </>
  );
  const look = 'w-full min-h-[64px] px-4 py-3 flex items-center gap-3 text-left';
  if (!onClick) return <div className={look}>{words}</div>;
  return (
    <button type="button" onClick={onClick} disabled={busy} aria-busy={busy || undefined} className={cn(look, 'cursor-pointer first:rounded-t-[24px] last:rounded-b-[24px] disabled:opacity-60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground')}>
      {words}
      <ChevronRight className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
};

/** One coming gig that differs from the band rider: what it has instead, kept or replaced. */
export const GigChangesSheet: React.FC<{
  gig: GigToUpdate | null;
  band: StageData | null;
  units: StageUnits;
  onApply: (gig: GigToUpdate) => Promise<Applied>;
  /** Now the same as the band rider; the rider's new version, when the venue had one. */
  onDone: (gig: GigToUpdate, newVersion: number | null) => void;
  onClose: () => void;
  /** Which of the gigs that differ: "2 of 3". */
  at?: { n: number; of: number };
}> = ({ gig, band, units, onApply, onDone, onClose, at }) => {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [gig]);
  // The next gig comes under the same finger: a second tap of the last one must not change it too.
  const [settled, setSettled] = useState<string | null>(null);
  const next = !!at && at.n > 1 && !!gig && settled !== gig.eventId;
  useEffect(() => {
    if (!next) return;
    const timer = setTimeout(() => setSettled(gig!.eventId), 600);
    return () => clearTimeout(timer);
  }, [next, gig]);
  const apply = async () => {
    if (!gig || busy || next) return;
    setBusy(true);
    setFailed(false);
    const res = await onApply(gig).catch((error: Error) => ({ error, newVersion: null }));
    setBusy(false);
    if (res.error) {
      console.warn('[band rider] update gig:', res.error);
      setFailed(true);
      return;
    }
    onDone(gig, res.newVersion);
  };
  return (
    <BwSheet open={!!gig} onClose={onClose} closeLabel={t('Close')} zIndex={130} overline={gig ? [differencesFromLabel(gig.changes.length, t), at && at.of > 1 ? t('{n} of {total}', { n: at.n, total: at.of }).replace(/ /g, '\u00a0') : ''].filter(Boolean).join(' · ') : ''} title={gig?.title ?? ''}>
      {gig && band && (
        <div className="flex flex-col gap-4">
          <FormCard>
            {gig.changes.map((c) => (
              <Row key={c} title={sectionName(c, t)} line={changeDetail(c, band, gig.stage, units, t)} />
            ))}
          </FormCard>
          <p className="bw-body-md text-sheet-foreground/80">
            {gig.rider?.sent
              ? t('The venue has v{version}. Using the band rider removes these changes and makes v{next}, to send again.', { version: gig.rider.version, next: Math.min(999, gig.rider.version + 1) })
              : t('Using the band rider removes these changes. Its day of show stays.')}
          </p>
          {failed && <FormError>{t('Could not save. Try again.')}</FormError>}
          <PillButton variant="dark" disabled={busy} onClick={onClose}>
            {t('Keep its changes')}
          </PillButton>
          <PillButton variant="outline" className="border-sheet-foreground text-sheet-foreground" loading={busy} disabled={next} onClick={apply}>
            {t('Use the band rider')}
          </PillButton>
        </div>
      )}
    </BwSheet>
  );
};

/** Coming gigs under the band rider: the ones that differ, then how many are the same. */
const ComingGigs: React.FC<{ bandId: string; rider: BandRider; units: StageUnits; /** Its own rider, to send again. */ onSend?: (id: string) => void }> = ({ bandId, rider, units, onSend }) => {
  const t = useT();
  const [found, setFound] = useState<{ data: GigToUpdate[]; same: number } | null>(null);
  const [failed, setFailed] = useState(false);
  /** The gigs that differed when one was opened, from that one on: the sheet goes through them. */
  const [walk, setWalk] = useState<{ queue: GigToUpdate[]; i: number } | null>(null);
  /** Made the same just now: still said, with the version to send. */
  const [done, setDone] = useState<Record<string, { title: string; newVersion: number | null }>>({});
  const asked = useRef(0);
  const load = useCallback(async () => {
    const n = ++asked.current;
    const res = await listGigsToUpdate(bandId, rider).catch((error: Error) => ({ data: [], same: 0, error }));
    if (n !== asked.current) return;
    setFailed(!!res.error);
    if (!res.error) setFound({ data: res.data, same: res.same });
  }, [bandId, rider]);
  useEffect(() => void load(), [load]);
  if (failed && !found) return <LoadFailed message={t('Could not load the gigs. Try again.')} onRetry={() => void load()} />;
  if (!found || (!found.data.length && !found.same)) return null;
  const again = Object.entries(done).filter(([id]) => !found.data.some((g) => g.eventId === id));
  const others = Math.max(0, found.same - again.length);
  return (
    <section className="flex flex-col gap-3" aria-label={t('Coming gigs')} data-testid="band-rider-gigs">
      <HomeLabel>{t('Coming gigs')}</HomeLabel>
      <FormCard>
        {found.data.map((g, at) => (
          <Row key={g.eventId} title={g.title} line={differencesLabel(g.changes.length, t)} onClick={() => setWalk({ queue: [...found.data.slice(at), ...found.data.slice(0, at)], i: 0 })} />
        ))}
        {again.map(([id, g]) => (
          <Row key={id} title={g.title} line={[t('Same as the band rider'), g.newVersion && t('v{version} to send', { version: g.newVersion })].filter(Boolean).join(' · ')} onClick={g.newVersion && onSend ? () => onSend(id) : undefined} />
        ))}
        {others > 0 && (
          <Row
            title={
              found.data.length + again.length === 0
                ? others === 1 ? t('1 gig') : t('{count} gigs', { count: others })
                : others === 1 ? t('1 more gig') : t('{count} more gigs', { count: others })
            }
            line={others === 1 ? t('Starts from the band rider') : t('Start from the band rider')}
          />
        )}
      </FormCard>
      <GigChangesSheet
        gig={walk ? walk.queue[walk.i] : null}
        at={walk ? { n: walk.i + 1, of: walk.queue.length } : undefined}
        band={rider.stage}
        units={units}
        onClose={() => setWalk(null)}
        onApply={(gig) => applyBandRiderToGig(bandId, gig, rider)}
        onDone={(gig, newVersion) => {
          setDone((d) => ({ ...d, [gig.eventId]: { title: gig.title, newVersion } }));
          setWalk((w) => (w && w.i + 1 < w.queue.length ? { ...w, i: w.i + 1 } : null));
          void load();
        }}
      />
    </section>
  );
};

/** The whole rider, open and with nothing to press: what a venue reads. */
const AsTheVenueGetsIt: React.FC<{ open: boolean; onClose: () => void; bandName: string; stage: StageData; terms: string; units: StageUnits }> = ({ open, onClose, bandName, stage, terms, units }) => {
  const t = useT();
  const part = (title: string, body: React.ReactNode, meta?: string) => (
    <section className="flex flex-col gap-3" aria-label={title}>
      <HomeLabel meta={meta}>{title}</HomeLabel>
      {body}
    </section>
  );
  return (
    <FullScreenSheet open={open} onClose={onClose} title={t('As the venue gets it')} overline={bandName} zIndex={131}>
      <div className="flex flex-col gap-8 max-w-[640px] mx-auto w-full" data-testid="rider-preview">
        {stage.plots.filter((p) => p.items.length > 0).map((p) => (
          <React.Fragment key={p.id}>
            {part(stage.plots.length > 1 ? `${t('Stage plot')} · ${p.name}` : t('Stage plot'), <StagePlotView plot={p} units={units} inputs={stage.inputs} mixes={stage.monitorMixes} />, stageSizeIn(p, units))}
          </React.Fragment>
        ))}
        {stage.inputs.length > 0 && part(t('Input list'), <InputListTable inputs={stage.inputs} details={stage.inputDetails} />, stage.mixer)}
        {!!stage.monitorMixes?.length && part(t('Monitor mixes'), <div className="rounded-[24px] bg-card text-card-foreground px-4 py-2"><MonitorMixesCard mixes={stage.monitorMixes} isAdmin={false} /></div>)}
        {(stage.bandBrings.length > 0 || stage.venueProvides.length > 0) && part(t('Who brings what'), <WhoBringsWhat stage={stage} />)}
        {terms && part(t('Hospitality & notes'), <p className="bw-body-md whitespace-pre-line [overflow-wrap:anywhere]">{terms}</p>)}
      </div>
    </FullScreenSheet>
  );
};

/** Send it for a gig: which one. Its own rider page opens, with the link the venue can answer. */
const PickGigSheet: React.FC<{ open: boolean; onClose: () => void; gigs: GigToSend[]; onPick: (id: string) => void }> = ({ open, onClose, gigs, onPick }) => {
  const t = useT();
  return (
    <BwSheet open={open} onClose={onClose} closeLabel={t('Close')} zIndex={130} overline={t('Share rider')} title={t('Which gig?')}>
      {gigs.length ? (
        <FormCard>
          {gigs.map((g) => (
            <Row key={g.id} title={g.title} line={[shortDate(`${g.date.slice(0, 10)}T12:00:00`), g.venue].filter(Boolean).join(' · ')} onClick={() => onPick(g.id)} />
          ))}
        </FormCard>
      ) : (
        <p className="bw-body-md text-sheet-foreground/80">{t('No gigs coming up')}</p>
      )}
    </BwSheet>
  );
};

export interface GigToSend {
  id: string;
  title: string;
  date: string;
  venue: string | null;
}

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
          className="w-full min-h-[200px] rounded-[16px] bg-field border border-border p-3 bw-body-md outline-none focus:ring-2 focus:ring-foreground/60 resize-y"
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
  userId?: string;
  /** The gigs it can be sent for, and opening one's own rider. */
  toSend?: { gigs: GigToSend[]; open: (id: string) => void };
  onClose: () => void;
  zIndex?: number;
}> = ({ bandId, bandName, lineup, units, userId, toSend, onClose, zIndex = 126 }) => {
  const t = useT();
  const took = useRef<(stage: StageData) => void>(() => {});
  const plug = usePlugIns({ bandId, lineup, userId, onStage: useCallback((s: StageData) => took.current(s), []) });
  const band = useBandRider({ bandId, bandName, lineup: plug.lineup, units });
  took.current = band.took;
  const stage = band.state.stage;
  const [editingTerms, setEditingTerms] = useState(false);
  const [sheet, setSheet] = useState<'share' | 'see' | 'gig' | null>(null);
  const [making, setMaking] = useState(false);
  const [pdfFailed, setPdfFailed] = useState(false);
  const people = lineup.map((p) => p.name.trim().split(/\s+/)[0]).filter(Boolean);
  // Instruments whose channels are still the app's guess. A list written by hand has none.
  const toCheck = plug.available && stage && stage.inputs.length > 0 && !writtenByHand(stage.inputs) ? plug.parts.filter((p) => !p.sure && !!p.userId).length : 0;
  const [showList, setShowList] = useState(0);

  const sendPdf = async () => {
    if (making) return;
    setMaking(true);
    setPdfFailed(false);
    const ok = await band.sharePdf();
    setMaking(false);
    if (ok) setSheet(null);
    else setPdfFailed(true);
  };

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
        template={{
          terms: { text: band.terms, onEdit: () => setEditingTerms(true) },
          gigs: band.ready && band.rider ? <ComingGigs bandId={bandId} rider={band.rider} units={units} onSend={toSend?.open} /> : undefined,
          action: band.ready ? (
            <BottomAction
              words={t('Share rider')}
              icon={<Share2 />}
              onClick={() => {
                setPdfFailed(false);
                setSheet('share');
              }}
            />
          ) : undefined,
          toCheck,
          showList,
          plugs: plug.available ? (
            <PlugInCard
              plug={plug}
              bare
              stage={stage}
              userId={userId}
              isAdmin
              onList={(list) => (stage ? band.state.save({ ...stage, inputs: list.inputs, inputDetails: list.details }) : Promise.resolve(false))}
            />
          ) : undefined,
        }}
        instead={
          band.failed ? (
            <LoadFailed message={t('Could not load the rider & stage.')} onRetry={band.reload} />
          ) : band.loading || plug.loading ? (
            <SkeletonRows />
          ) : undefined
        }
      />
      <TermsSheet open={editingTerms} terms={band.terms} onClose={() => setEditingTerms(false)} onSave={band.saveTerms} />
      <BwSheet open={sheet === 'share'} onClose={() => setSheet(null)} closeLabel={t('Close')} zIndex={129} overline={t('Band rider')} title={t('Share rider')}>
        <div className="flex flex-col gap-4">
          <FormCard testId="share-rider">
            <Row icon={<Eye className="w-5 h-5 shrink-0" aria-hidden />} title={t('See it first')} line={t('As the venue gets it')} onClick={() => setSheet('see')} />
            <Row icon={<FileText className="w-5 h-5 shrink-0" aria-hidden />} title={t('Send the PDF')} line={making ? t('Making…') : t('For a venue you’re still talking to')} busy={making} onClick={() => void sendPdf()} />
            {toSend && <Row icon={<Link className="w-5 h-5 shrink-0" aria-hidden />} title={t('Send it for a gig')} line={t('With a link the venue can answer')} onClick={() => setSheet('gig')} />}
          </FormCard>
          {toCheck > 0 && (
            // Said once, never in the way: the rider goes out either way.
            <button
              type="button"
              className="min-h-11 self-center inline-flex items-center gap-1 bw-body-md text-sheet-foreground/80 underline underline-offset-4 cursor-pointer focus-visible:outline-2 focus-visible:outline-sheet-foreground"
              onClick={() => {
                setSheet(null);
                setShowList((n) => n + 1);
              }}
            >
              {t('{count} to check in the input list', { count: toCheck })}
              <ChevronRight className="w-4 h-4 shrink-0" aria-hidden />
            </button>
          )}
          {pdfFailed && <FormError>{t('Couldn’t make the PDF. Try again.')}</FormError>}
        </div>
      </BwSheet>
      {stage && <AsTheVenueGetsIt open={sheet === 'see'} onClose={() => setSheet('share')} bandName={bandName} stage={stage} terms={band.terms} units={units} />}
      {toSend && <PickGigSheet open={sheet === 'gig'} onClose={() => setSheet('share')} gigs={toSend.gigs} onPick={toSend.open} />}
    </>
  );
};

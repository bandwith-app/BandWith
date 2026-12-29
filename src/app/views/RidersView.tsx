/**
 * Riders & stage (2.0): the band's rider and, gig by gig, whether the venue has what it needs. A gig with
 * none opens ready from its lineup, and one button saves it and sends the venue the link. The rider pages and
 * the links are the ones of the gig (useEventStage), unchanged.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { leftScroll, useLeftOpen } from '@/app/nav/leftOpen';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Link, MessageSquare, Mic2, Plus, ScrollText } from '@/app/components/icons';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { ScreenHeader } from '@/app/components/bw/Screen';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { LoadFailed, SavedCopyLine } from '@/app/components/bw/LoadFailed';
import { EmptyState, SkeletonRows } from '@/app/components/ui/EmptyState';
import { HubGroup, HubRow } from '@/app/components/band/hub/HubGroup';
import { useCloseOnNavigate } from '@/app/nav/useNav';
import { BandRiderScreen } from '@/app/components/event/rider/BandRider';
import { RiderStageScreen } from '@/app/components/event/rider/RiderStage';
import { InputListScreen } from '@/app/components/event/rider/InputListScreen';
import { useBandPlugs } from '@/app/components/event/rider/usePlugIns';
import { partsOf } from '@/lib/plugIn';
import { withPlugs } from '@/lib/services/plugIns';
import { riderAnswerLine, shortDate } from '@/app/components/event/rider/RiderParts';
import { useEventStage } from '@/app/components/event/rider/useEventStage';
import { useEventMembers } from '@/app/components/event/useEventMembers';
import { listRiderGigs, type RiderGig } from '@/lib/services/bandRiders';
import { keptRead } from '@/lib/offline/keptCopy';
import { useBackOnline } from '@/app/hooks/useBackOnline';
import type { LineupPlayer } from '@/lib/stagePlot';
import { stageUnitsFor, type StageUnits } from '@/lib/stageUnits';
import { parseLocalDate, todayLocal } from '@/lib/dates';
import { daysTo } from '@/lib/bandTodoList';
import { dateName, useT } from '@/lib/i18n';
import { PageAction } from '@/app/components/bw/PageAction';

type Band = NonNullable<Parameters<typeof useEventMembers>[0]['selectedBand']> & { id: string; name: string };

const longDay = (iso: string) => dateName(parseLocalDate(iso), { weekday: 'short', month: 'short', day: 'numeric' });

/** One gig's rider, on the same page as from the gig. */
const GigRider: React.FC<{ gig: RiderGig; band: Band; units: StageUnits; isAdmin: boolean; userId?: string; onClose: () => void }> = ({ gig, band, units, isAdmin, userId, onClose }) => {
  const t = useT();
  const selected = useMemo(() => [band], [band]);
  const { members, loading } = useEventMembers({ eventId: gig.id, bandId: band.id, createdBy: gig.createdBy ?? undefined, currentUserId: userId, bands: selected, selectedBand: band });
  const active = useMemo(() => (members ?? []).filter((m) => m.status !== 'declined'), [members]);
  const lineup = useMemo<LineupPlayer[]>(() => active.map((m) => ({ id: m.userId ?? undefined, name: m.name, instrument: m.role })), [active]);
  const people = useMemo(() => [...new Set(active.map((m) => m.name.split(/\s+/)[0]).filter(Boolean))], [active]);
  const state = useEventStage({
    eventId: gig.id,
    bandId: band.id,
    eventTitle: gig.title,
    eventDate: gig.date,
    venueName: gig.venue ?? undefined,
    lineup,
    eventCreatedAt: gig.createdAt,
    isAdmin,
    units,
    times: gig.times,
  });
  const reading = !state.settled || (loading && !members);
  return (
    <RiderStageScreen
      state={state}
      isAdmin={isAdmin}
      eventTitle={gig.title}
      dateLabel={longDay(gig.date)}
      venueName={gig.venue}
      people={people}
      canEditPlot
      onClose={onClose}
      instead={
        reading ? (
          <p role="status" className="bg-card rounded-[20px] p-5 bw-body-md text-muted-foreground">
            {t('LOADING…')}
          </p>
        ) : undefined
      }
    />
  );
};

export const RidersView: React.FC<{
  onBack: () => void;
  band: Band & Parameters<typeof stageUnitsFor>[0] & { members?: any[] };
  isAdmin: boolean;
  userId?: string;
  askWho: string;
  onNewGig?: () => void;
  /** Asked how they plug in (its notice): the input list opens at once. */
  plugInAsked?: number;
}> = ({ onBack, band, isAdmin, userId, askWho, onNewGig, plugInAsked = 0 }) => {
  const t = useT();
  const bandId = String(band.id);
  const units = stageUnitsFor(band);
  const [gigs, setGigs] = useState<RiderGig[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [openGig, setOpenGig] = useState<RiderGig | null>(null);
  const [bandOpen, setBandOpen] = useState(false);
  const [listOpen, setListOpen] = useState(!!plugInAsked);
  useEffect(() => {
    if (plugInAsked) setListOpen(true);
  }, [plugInAsked]);
  // Its sheets are not pages of the navigation: whatever a notification opens would stay behind them.
  useCloseOnNavigate(listOpen || bandOpen || !!openGig, () => {
    setListOpen(false);
    setBandOpen(false);
    setOpenGig(null);
  });
  // Back on this page after something opened over it: the same gig's rider, or the band's.
  useLeftOpen('riders', 'rider', openGig ? openGig.id : bandOpen ? 'band' : null, (was) => {
    if (was === 'band') return setBandOpen(true);
    setOpenGig(gigs?.find((g) => g.id === was) ?? null);
  }, { scope: bandId, ready: !!gigs });
  const today = todayLocal();
  const laptop = useLaptopPose();

  const load = useCallback(async () => {
    const res = await keptRead('band-riders', bandId, () => listRiderGigs(bandId)).catch((error) => ({ data: [] as RiderGig[], error, savedAt: undefined }));
    if (res.error) return setFailed(true);
    setFailed(false);
    setSavedAt(res.savedAt ?? null);
    setGigs(res.data ?? []);
  }, [bandId]);
  useEffect(() => {
    setGigs(null);
    void load();
  }, [load]);
  useBackOnline(load, failed || savedAt !== null);

  const lineup = useMemo<LineupPlayer[]>(
    () =>
      ((band.members ?? []) as any[])
        .filter((m) => m.is_active !== false)
        .map((m) => ({ id: m.user_id as string | undefined, name: m.stage_name || m.profile?.full_name || '', instrument: m.instrument || m.profile?.instrument || null }))
        .filter((m) => m.name),
    [band.members],
  );

  const plugs = useBandPlugs(bandId);
  const mine = plugs.data?.available ? partsOf(withPlugs(lineup, plugs.data.plugs)).filter((p) => !!userId && p.userId === userId) : [];
  const toChoose = mine.some((p) => !p.sure);

  /** How it stands, and whether it asks for something. */
  const stands = (g: RiderGig): { line: string; todo: boolean } => {
    const r = g.rider;
    if (!r) return g.leftOut ? { line: t('Not needed for this one'), todo: false } : { line: t('No rider yet'), todo: isAdmin };
    if (r.answer) return { line: riderAnswerLine(r, t, true) ?? '', todo: r.answer.answer !== 'ok' };
    if (r.sentAt) return { line: [t('Sent {date}', { context: 'rider', date: shortDate(r.sentAt) }), t('Waiting for the venue')].join(' · '), todo: false };
    return { line: t('Ready, not sent yet'), todo: isAdmin };
  };
  const rows = (gigs ?? []).map((g) => ({ g, ...stands(g) }));
  /** What to do now: the soonest gig whose venue is still waiting for something of ours. */
  const next = isAdmin ? rows.find((r) => r.todo) : undefined;
  const later = rows.filter((r) => r !== next);
  /** From the band rider, "Send it for a gig": that gig's own rider, with its link. */
  const toSend = gigs
    ? {
        gigs,
        open: (id: string) => {
          const g = gigs.find((x) => x.id === id);
          if (!g) return;
          setBandOpen(false);
          setOpenGig(g);
        },
      }
    : undefined;
  const when = (g: RiderGig) => {
    const n = daysTo(g.date, today);
    return n === 0 ? t('Today') : n === 1 ? t('Tomorrow') : longDay(g.date);
  };
  const nextButton = next && (
    <BottomAction
      words={!next.g.rider ? t('Prepare') : next.g.rider.answer ? t('See answer') : t('Share link')}
      about={laptop ? undefined : next.g.title}
      icon={!next.g.rider ? <ScrollText /> : next.g.rider.answer ? <MessageSquare /> : <Link />}
      spoken={!next.g.rider ? t('Prepare the rider') : next.g.rider.answer ? t('See what the venue asks') : t('SHARE LINK WITH THE VENUE')}
      onClick={() => setOpenGig(next.g)}
    />
  );
  /** The page's one main button, at its foot: the next rider to deal with, or a gig to make one for. */
  const main = nextButton || (isAdmin && onNewGig && gigs?.length === 0 ? <BottomAction words={t('New gig')} icon={<Plus />} onClick={onNewGig} /> : null);

  const nextText = next && (
    <div className="flex flex-col gap-1.5">
      <span className="bw-label-sm text-muted-foreground">{[when(next.g), next.g.venue].filter(Boolean).join(' · ')}</span>
      <h2 className="bw-h1 normal-case [overflow-wrap:anywhere]">{next.g.title}</h2>
      <p className="bw-body-md text-muted-foreground">
        {!next.g.rider
          ? t('No rider yet. We start from who plays: check it and send it.')
          : next.g.rider.answer
            ? next.line
            : t('The rider is ready. The venue hasn’t got it yet.')}
      </p>
    </div>
  );

  return (
    <motion.div
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
      {...leftScroll('riders', 'list')}
      className="bw-pane-hub fixed inset-0 z-[70] bg-background text-foreground flex flex-col overflow-y-auto"
      style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
      data-testid="band-riders"
    >
      <ScreenHeader sticky collapseTitle={t('Riders & stage')} onBack={onBack} overline={band.name} title={t('Riders & stage')} className="max-w-2xl mx-auto w-full">
        {/* iPhone Duo as a laptop: the next gig on the Display, its button under the thumbs. */}
        {laptop && next && (
          <div className="bw-hub-fold">
            <div className="rounded-[24px] bg-card text-card-foreground p-5">{nextText}</div>
          </div>
        )}
      </ScreenHeader>
      <div className="flex-1 flex flex-col gap-8 px-4 pt-4 max-w-2xl mx-auto w-full" style={{ paddingBottom: main ? 0 : 'calc(max(var(--safe-bottom), var(--bw-hub-end-clear, 0px)) + 40px)' }}>
        <SavedCopyLine savedAt={savedAt} />
        {next && !laptop && (
          <section aria-label={t('Next to do')} className="rounded-[24px] bg-card text-card-foreground p-5 flex flex-col gap-4" data-testid="rider-next">
            {nextText}
          </section>
        )}
        {gigs === null ? (
          failed ? (
            <LoadFailed message={t('Couldn’t load the riders')} onRetry={() => void load()} />
          ) : (
            <SkeletonRows lead="date" />
          )
        ) : rows.length === 0 ? (
          <EmptyState title={t('No gigs coming up')}>{t('Each gig gets its own rider, made from who plays. It shows here with what the venue answered.')}</EmptyState>
        ) : later.length > 0 && (
          <HubGroup title={t('Coming gigs')} note={isAdmin ? undefined : t('Admins prepare and send the riders: {ask}.', { ask: askWho.charAt(0).toLowerCase() + askWho.slice(1) })}>
            {later.map(({ g, line, todo }) => (
              <HubRow key={g.id} icon={<ScrollText />} title={g.title} line={`${when(g)} · ${line}`} attention={todo && g.rider?.answer?.answer === 'changes'} onClick={() => setOpenGig(g)} />
            ))}
          </HubGroup>
        )}
        {!isAdmin && mine.length > 0 && (
          <HubGroup title={t('For every gig')}>
            <HubRow
              icon={<Mic2 />}
              title={t('Input list')}
              line={toChoose ? t('Say how you plug in') : mine.map((p) => p.options.filter((o) => p.picks.includes(o.id)).map((o) => t(o.label)).join(', ')).join(' · ')}
              attention={toChoose}
              onClick={() => setListOpen(true)}
              testId="my-plug-in"
            />
          </HubGroup>
        )}
        {isAdmin && (
          <HubGroup title={t('For every gig')}>
            <HubRow icon={<ScrollText />} title={t('Band rider')} line={t('The one new gigs start from')} onClick={() => setBandOpen(true)} />
          </HubGroup>
        )}
        {main && <PageAction>{main}</PageAction>}
      </div>
      {createPortal(
        <AnimatePresence>
          {openGig && (
            <GigRider
              key={openGig.id}
              gig={openGig}
              band={band}
              units={units}
              isAdmin={isAdmin}
              userId={userId}
              onClose={() => {
                setOpenGig(null);
                void load();
              }}
            />
          )}
          {bandOpen && <BandRiderScreen key="band-rider" bandId={bandId} bandName={band.name} lineup={lineup} units={units} userId={userId} toSend={toSend} onClose={() => {
            setBandOpen(false);
            void load();
          }} />}
        </AnimatePresence>,
        document.body,
      )}
      <InputListScreen
        open={listOpen}
        bandId={bandId}
        bandName={band.name}
        lineup={lineup}
        userId={userId}
        isAdmin={isAdmin}
        onClose={() => {
          setListOpen(false);
          plugs.reload();
        }}
      />
    </motion.div>
  );
};

export default RidersView;

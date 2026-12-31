/**
 * Riders & stage (2.0): the band's rider and, gig by gig, whether the venue has what it needs. A gig with
 * none opens ready from its lineup, and one button saves it and sends the venue the link. The rider pages and
 * the links are the ones of the gig (useEventStage), unchanged.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { leftScroll, useLeftOpen } from '@/app/nav/leftOpen';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, Calendar, Link, MessageSquare, Mic2, Plus, ScrollText } from '@/app/components/icons';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { IconButton, ScreenHeader } from '@/app/components/bw/Screen';
import { BigDate } from '@/app/components/strong/BigDate';
import { HomeLabel } from '@/app/components/home/HomeLabel';
import { StagePlotView, plotRatio } from '@/app/components/event/rider/StagePlotView';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { LoadFailed, NoSignal, SavedCopyLine } from '@/app/components/bw/LoadFailed';
import { EmptyState, SkeletonRows } from '@/app/components/ui/EmptyState';
import { HubGroup, HubRow } from '@/app/components/band/hub/HubGroup';
import { useCloseOnNavigate } from '@/app/nav/useNav';
import { BandRiderScreen } from '@/app/components/event/rider/BandRider';
import { RiderStageScreen } from '@/app/components/event/rider/RiderStage';
import { InputListScreen } from '@/app/components/event/rider/InputListScreen';
import { useBandRider } from '@/app/components/event/rider/useBandRider';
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
import { getIsNetworkOnline } from '@/lib/offline/networkState';
import { parseLocalDate, todayLocal } from '@/lib/dates';
import { daysTo } from '@/lib/bandTodoList';
import { dateName, useT } from '@/lib/i18n';
import { InPageAction, PageAction } from '@/app/components/bw/PageAction';
import { HubLayout, useHubShell } from '@/app/components/bw/HubLayout';
import { BesidePane } from '@/app/components/bw/BesidePane';
import { PaneHead } from '@/app/components/bw/PaneHead';
import { useHubInFront, usePickBeside, useRestingId, useRestingTouch } from '@/lib/restingPane';

type Band = NonNullable<Parameters<typeof useEventMembers>[0]['selectedBand']> & { id: string; name: string };

const longDay = (iso: string) => dateName(parseLocalDate(iso), { weekday: 'short', month: 'short', day: 'numeric' });

/** A gig's lineup and stage, as its rider page reads them. */
function useGigStage({ gig, band, units, isAdmin, userId, preview }: GigStageProps & { preview?: boolean }) {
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
    preview,
  });
  return { state, people, reading: !state.settled || (loading && !members) };
}

interface GigStageProps {
  gig: RiderGig;
  band: Band;
  units: StageUnits;
  isAdmin: boolean;
  userId?: string;
}

/** One gig's rider, on the same page as from the gig. */
const GigRider: React.FC<GigStageProps & { onClose: () => void }> = ({ onClose, ...props }) => {
  const { gig, isAdmin } = props;
  const t = useT();
  const { state, people, reading } = useGigStage(props);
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

/** A stage as read, to look at: the plot its rider page draws; none, nothing. */
const PlotPreview: React.FC<{ state: ReturnType<typeof useEventStage>; reading: boolean; units: StageUnits; /** Inside a card already: it also says why there is none. */ bare?: boolean }> = ({ state, reading, units, bare }) => {
  const t = useT();
  const plot = reading ? undefined : state.stage?.plots?.[0];
  if (!plot?.items.length) {
    if (reading) return null;
    // Not read isn't the same as none, in a card or beside the list.
    if (state.error) {
      return (
        <div data-testid="stage-preview">
          {getIsNetworkOnline() ? <LoadFailed compact message={state.error} onRetry={state.reload} /> : <NoSignal>{t('You’re offline. The stage plot loads when you’re back online.')}</NoSignal>}
        </div>
      );
    }
    return bare ? <p className="bw-body-md text-muted-foreground" data-testid="stage-preview">{t('No stage plot yet.')}</p> : null;
  }
  return (
    <section className="flex flex-col gap-3" aria-label={t('Stage plot')} data-testid="stage-preview">
      <HomeLabel>{t('Stage plot')}</HomeLabel>
      <div className={bare ? undefined : 'rounded-[24px] bg-card p-4'}>
        {/* All of it over the button, on a low window too. */}
        <div className="w-full mx-auto" style={{ maxWidth: `max(240px, calc((100dvh - 320px) * ${plotRatio(plot)}))` }}>
          <StagePlotView plot={plot} size="sm" units={units} inputs={state.stage!.inputs} mixes={state.stage!.monitorMixes} />
        </div>
      </div>
    </section>
  );
};

/** The gig's stage plot beside the list, under its words: the page's button stands at the foot, nothing to move. */
const StagePreview: React.FC<GigStageProps> = (props) => {
  const { state, reading } = useGigStage({ ...props, preview: true });
  return <PlotPreview state={state} reading={reading} units={props.units} />;
};

/** How long the card waits for its stage. */
const STAGE_WAIT_MS = 2000;

/**
 * The next gig's card over the list. It is drawn once its stage is read, a moment at most, so that the plot, its key
 * under it too, never pushes what is tapped. Read later than that, the plot goes under the rows.
 */
const NextGig: React.FC<GigStageProps & { /** Its title and day, over a plot that lands under the rows. */ name: string; words: React.ReactNode; label: string; rows: React.ReactNode; /** Changes when the stage was edited. */ drawn: number }> = ({ name, words, label, rows, drawn, ...props }) => {
  const { state, reading } = useGigStage({ ...props, preview: true });
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setWaited(true), STAGE_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, []);
  const [late, setLate] = useState<boolean | null>(null);
  if (late === null && (!reading || waited)) setLate(reading);
  const reload = useRef(state.reload);
  reload.current = state.reload;
  const was = useRef(drawn);
  useEffect(() => {
    if (was.current === drawn) return;
    was.current = drawn;
    reload.current?.();
  }, [drawn]);
  if (late === null) return <SkeletonRows lead="date" />;
  const preview = <PlotPreview state={state} reading={reading} units={props.units} bare />;
  return (
    <>
      <section aria-label={label} className="rounded-[24px] bg-card text-card-foreground p-5 flex flex-col gap-4" data-testid="rider-next">
        {words}
        {!late && preview}
      </section>
      {rows}
      {/* Far from its card: under its name, and only when there is a plot or a reason to say. */}
      {late && !reading && (!!state.stage?.plots?.[0]?.items.length || !!state.error) && (
        <div className="rounded-[24px] bg-card text-card-foreground p-5 flex flex-col gap-3" data-testid="rider-late-stage">
          <h3 className="bw-h3 [overflow-wrap:anywhere]">{name}</h3>
          {preview}
        </div>
      )}
    </>
  );
};

/** The row picked, beside the list: how it stands, and the one button that opens its rider. */
const RiderPane: React.FC<{ title: string; facts?: string; line: string; button: (slot: HTMLElement | null) => React.ReactNode; leading?: React.ReactNode; actions?: React.ReactNode; children?: React.ReactNode }> = ({ title, facts, line, button, leading, actions, children }) => {
  const [foot, setFoot] = useState<HTMLElement | null>(null);
  return (
    <BesidePane label={title} head={<PaneHead title={title} facts={facts} leading={leading} actions={actions} stacks={!!leading} />} foot={setFoot} testId="rider-pane">
      <p className="bw-body-lg [overflow-wrap:anywhere]">{line}</p>
      {children}
      {button(foot)}
    </BesidePane>
  );
};

/** The band rider beside the list: its stage plot, or that it is still to be checked and saved. */
const BandPane: React.FC<{ bandId: string; bandName: string; lineup: LineupPlayer[]; units: StageUnits; button: React.ComponentProps<typeof RiderPane>['button']; drawn: number }> = ({ bandId, bandName, lineup, units, button, drawn }) => {
  const t = useT();
  const { state, loading, failed, reload } = useBandRider({ bandId, bandName, lineup, units });
  useBackOnline(reload, failed);
  // Edited on its own page: read again.
  const was = useRef(drawn);
  useEffect(() => {
    if (was.current === drawn) return;
    was.current = drawn;
    reload();
  }, [drawn, reload]);
  return (
    <RiderPane title={t('Band rider')} facts={bandName} line={state.isSuggestion ? t('Not saved yet. We start from who plays: check it and save it.') : t('The one new gigs start from')} button={button}>
      {failed ? <LoadFailed message={t('Couldn’t load the band rider')} onRetry={reload} compact /> : <PlotPreview state={state} reading={loading} units={units} bare />}
    </RiderPane>
  );
};

export const RidersView: React.FC<{
  onBack: () => void;
  band: Band & Parameters<typeof stageUnitsFor>[0] & { members?: any[] };
  isAdmin: boolean;
  userId?: string;
  askWho: string;
  onNewGig?: () => void;
  /** The gig's own page. */
  onOpenGig?: (eventId: string, date: string) => void;
  /** Asked how they plug in (its notice): the input list opens at once. */
  plugInAsked?: number;
}> = ({ onBack, band, isAdmin, userId, askWho, onNewGig, onOpenGig, plugInAsked = 0 }) => {
  const t = useT();
  const bandId = String(band.id);
  const units = stageUnitsFor(band);
  const [gigs, setGigs] = useState<RiderGig[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [openGig, setOpenGig] = useState<RiderGig | null>(null);
  /** Goes up when a rider page closes: the plot on this page is read again. */
  const [drawn, setDrawn] = useState(0);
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

  // Two columns (tablet on its side, computer, the open Duo): a rider's gig is always beside the list.
  const shell = useHubShell();
  const two = shell === 'rail' || shell === 'book';
  const inFront = useHubInFront();
  const pickBeside = usePickBeside();
  const [picked, setPicked] = useState<string | null>(null);
  /** The row that serves every gig: the band's rider, or how I plug in. */
  const every = isAdmin ? 'band' : mine.length > 0 ? 'input' : null;
  const ids = rows.length > 0 ? [...rows.map((r) => r.g.id), ...(every ? [every] : [])] : [];
  const resting = useRestingId({ on: two, open: picked, ids, first: (next ?? rows[0])?.g.id, scope: bandId });
  useRestingTouch(!!resting, () => setPicked(resting));
  useLeftOpen('riders', 'picked', picked, setPicked, { scope: bandId, ready: !!gigs, inList: true });
  const shown = resting ?? picked;
  const litId = two && !inFront && shown && ids.includes(shown) ? shown : null;
  /** A row: beside the list it shows there; with nothing to show there, or on one column, it opens at once. */
  const tap = (id: string, open: () => void) => (two && ids.length > 0 ? () => pickBeside(() => setPicked(id)) : open);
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

  /** Beside the list the next gig is a row like the others; on one column it has its own card on top. */
  const listed = two ? rows : later;
  const under = (
    <>
    {gigs === null ? (
      failed ? (
        <LoadFailed message={t('Couldn’t load the riders')} onRetry={() => void load()} />
      ) : (
        <SkeletonRows lead="date" />
      )
    ) : rows.length === 0 ? (
      <EmptyState title={t('No gigs coming up')}>{t('Each gig gets its own rider, made from who plays. It shows here with what the venue answered.')}</EmptyState>
    ) : listed.length > 0 && (
      <HubGroup title={t('Coming gigs')} note={isAdmin ? undefined : t('Admins prepare and send the riders: {ask}.', { ask: askWho.charAt(0).toLowerCase() + askWho.slice(1) })}>
        {listed.map(({ g, line, todo }) => (
          <HubRow key={g.id} icon={two ? <Calendar /> : <ScrollText />} title={g.title} line={`${when(g)} · ${line}`} attention={todo && g.rider?.answer?.answer === 'changes'} open={litId === g.id} onClick={tap(g.id, () => setOpenGig(g))} />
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
          open={litId === 'input'}
          onClick={tap('input', () => setListOpen(true))}
          testId="my-plug-in"
        />
      </HubGroup>
    )}
    {isAdmin && (
      <HubGroup title={t('For every gig')}>
        <HubRow icon={<ScrollText />} title={t('Band rider')} line={t('The one new gigs start from')} open={litId === 'band'} onClick={tap('band', () => setBandOpen(true))} />
      </HubGroup>
    )}
    </>
  );

  const list = (
    <>
      <SavedCopyLine savedAt={savedAt} />
      {next && !laptop && !two ? (
        <NextGig key={next.g.id} name={`${next.g.title} · ${when(next.g)}`} gig={next.g} band={band} units={units} isAdmin={isAdmin} userId={userId} words={nextText} label={t('Next to do')} rows={under} drawn={drawn} />
      ) : (
        under
      )}
    </>
  );

  /** What stands beside the list for the row picked. */
  const pane = () => {
    if (!litId) return null;
    const open = (words: string, on: () => void, spoken?: string, icon?: React.ReactNode) => (slot: HTMLElement | null) => (
      <InPageAction slot={slot}>
        <BottomAction words={words} spoken={spoken} icon={icon} onClick={on} />
      </InPageAction>
    );
    if (litId === 'band') return <BandPane key={litId} bandId={bandId} bandName={band.name} lineup={plugs.data?.available ? withPlugs(lineup, plugs.data.plugs) : lineup} units={units} drawn={drawn} button={open(t('Open', { context: 'verb' }), () => setBandOpen(true), undefined, <ScrollText />)} />;
    if (litId === 'input') return <RiderPane key={litId} title={t('Input list')} facts={band.name} line={toChoose ? t('Say how you plug in') : mine.map((p) => p.options.filter((o) => p.picks.includes(o.id)).map((o) => t(o.label)).join(', ')).join(' · ')} button={open(t('Open', { context: 'verb' }), () => setListOpen(true), undefined, <Mic2 />)} />;
    const row = rows.find((r) => r.g.id === litId);
    if (!row) return null;
    const { g, line } = row;
    const r = g.rider;
    const go = () => setOpenGig(g);
    const words = !isAdmin ? null : !r ? (g.leftOut ? null : 'prepare') : r.answer ? 'answer' : r.sentAt ? null : 'share';
    return (
      <RiderPane
        key={g.id}
        title={g.title}
        facts={[when(g), g.venue].filter(Boolean).join(' · ')}
        leading={<BigDate date={g.date} size={56} plain />}
        actions={onOpenGig && <IconButton label={t('Open gig')} icon={<ArrowUpRight />} onClick={() => onOpenGig(g.id, g.date)} />}
        line={words === 'prepare' ? t('No rider yet. We start from who plays: check it and send it.') : words === 'share' ? t('The rider is ready. The venue hasn’t got it yet.') : line}
        button={
          words === 'prepare'
            ? open(t('Prepare'), go, t('Prepare the rider'), <ScrollText />)
            : words === 'answer'
              ? open(t('See answer'), go, t('See what the venue asks'), <MessageSquare />)
              : words === 'share'
                ? open(t('Share link'), go, t('SHARE LINK WITH THE VENUE'), <Link />)
                : open(t('Open', { context: 'verb' }), go, undefined, <ScrollText />)
        }
      >
        {!(g.leftOut && !r) && <StagePreview key={`${g.id} ${drawn}`} gig={g} band={band} units={units} isAdmin={isAdmin} userId={userId} />}
      </RiderPane>
    );
  };
  /** Only with nothing to show beside: the first gig is what is missing. */
  const newGig = isAdmin && onNewGig && gigs?.length === 0 ? <BottomAction words={t('New gig')} icon={<Plus />} onClick={onNewGig} /> : null;

  /** No gig to open beside the list: the right column says what the list says (bw/StartPage.tsx). */
  const start = gigs === null
    ? failed
      ? { failed: { message: t('Couldn’t load the riders'), onRetry: () => void load() } }
      : undefined
    : gigs.length === 0
      ? { empty: true, title: t('No gigs coming up'), line: t('Each gig gets its own rider, made from who plays. It shows here with what the venue answered.') }
      : undefined;

  return (
    <>
      {two ? (
        <HubLayout
          hub="riders"
          title={t('Riders & stage')}
          overline={band.name}
          onBack={onBack}
          primary={newGig ? () => newGig : undefined}
          detailOpen={!!litId}
          waiting={gigs === null && !failed}
          start={start}
          data-testid="band-riders"
        >
          <div className="flex flex-col gap-8">{list}</div>
        </HubLayout>
      ) : (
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
          {list}
          {main && <PageAction>{main}</PageAction>}
        </div>
      </motion.div>
      )}
      {pane()}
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
                setDrawn((n) => n + 1);
                void load();
              }}
            />
          )}
          {bandOpen && <BandRiderScreen key="band-rider" bandId={bandId} bandName={band.name} lineup={lineup} units={units} userId={userId} toSend={toSend} onClose={() => {
            setBandOpen(false);
            setDrawn((n) => n + 1);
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
    </>
  );
};

export default RidersView;

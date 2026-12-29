import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, Check, Download, Link, Pencil, Plus, ScrollText, Share2, Trash2 } from '@/app/components/icons';
import { EditAction, SectionTitle, TAP_44 } from '@/app/components/event/parts';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { EmptyState, SkeletonRows } from '@/app/components/ui/EmptyState';
import { BwSheet, HeadName, IconButton, NavBackButton, useCollapsingHeader } from '@/app/components/bw/Screen';
import { FormError, PillButton } from '@/app/components/bw/Form';
import { showAppToast } from '@/lib/appToast';
import { Toggle } from '@/app/components/bw/Toggle';
import { cn } from '@/app/components/ui/utils';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { spot } from '@/lib/spotlight';
import { springs } from '@/styles/motion';
import { arrange, cramped, followEdit, roomier, sameSpots, withSingers } from '@/lib/stageLayout';
import {
  duplicatePlot,
  freeSpot,
  nextLayoutName,
  detailsFromLineup,
  inputsFromLineup,
  keepInputs,
  lineupInputsOffer,
  newId,
  playersOf,
  pruneMixes,
  syncInputs,
  type MonitorMix,
  type InputChannel,
  type StageData,
  type StagePlot,
} from '@/lib/stagePlot';
import { CardHead, InputListTable, PlotTabs, RiderStatusCard, WhoBringsWhat, riderAnswerLine, riderAnswerNote, shareInputListCsv, shortDate } from './RiderParts';
import { StagePlotView, plotRatio } from './StagePlotView';
import { InputListEditor } from './InputListEditor';
import { DayOfShowCard, DayOfShowSheet, hasShowInfo } from './DayOfShow';
import { BandRiderNote } from './BandRiderNote';
import { MonitorMixesCard, MonitorMixesSheet } from './MonitorMixes';
import { SheetSaveFooter, useOnOpen, useSheetSave } from './SheetSave';
import { useRailOwnsChrome } from '@/lib/railActions';
import { StageConflictSheet } from './StageConflict';
import { FoldSplit, useLaptopPose } from '@/app/components/duo/FoldSplit';
import { defaultStageSize, fromDisplayLength, lengthUnit, stageSizeIn, toDisplayLength, type StageUnits } from '@/lib/stageUnits';
import { samePlots, type EventStageState } from './useEventStage';
import { useSystemBack } from '@/lib/backStack';
import { runGuarded, useUnsavedGuard } from '@/lib/unsavedGuard';
import { UnsavedChangesSheet } from '@/app/components/bw/UnsavedChanges';
import { watchSize } from '@/lib/watchSize';
import { InPageAction, PageAction } from '@/app/components/bw/PageAction';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { FoldCard } from '@/app/components/bw/FoldCard';
import { FormCard } from '@/app/components/bw/FormRow';
import { withStageSize } from '@/lib/bandRider';

type T = ReturnType<typeof useT>;

interface RiderStageProps {
  state: EventStageState;
  isAdmin: boolean;
  eventTitle: string;
  /** "SAT 12 DEC" for the overline. */
  dateLabel?: string;
  /** Who the rider goes to, by name when the page knows it. */
  venueName?: string | null;
  /** First names on the lineup (WHO column suggestions). */
  people: string[];
  /** Tablets: the plot can be edited (canvas editing stays on iPad). */
  canEditPlot: boolean;
  /**
   * The gig is still being created (iPad composer): edits are kept until the
   * gig is saved, there is nothing to share yet, and CREATE RIDER only marks
   * the rider to create with the gig (`riderWanted`).
   */
  draft?: { riderWanted: boolean };
  /**
   * The band rider (plan R6): the same editors on the band's template. No
   * rider document, day of show or "venue agreed": those belong to one gig.
   * One screen: each part folded to a row with what it holds, opened one at a
   * time, then the coming gigs and one button.
   */
  template?: { terms: { text: string; onEdit: () => void }; /** The coming gigs and how they differ. */ gigs?: React.ReactNode; /** The page's button, once there is something to share. */ action?: React.ReactNode; /** How everyone plugs in, over the input list it makes. */ plugs?: React.ReactNode; /** Instruments still on the app's guess. */ toCheck?: number; /** Counts up each time the page is asked to show how everyone plugs in. */ showList?: number };
}

/** Width of an element, kept up to date. */
function useWidth<E extends HTMLElement>(): [React.RefObject<E | null>, number] {
  const ref = useRef<E>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    return watchSize(el, () => setW(el.clientWidth));
  }, []);
  return [ref, w];
}

/**
 * Everything on the Rider & stage page, shared by the pushed screen (phone,
 * iPhone Duo) and the iPad "Rider & stage" tab. Wide containers lay the cards
 * out in columns (Figma "iPad · 03 Event detail / Gig – Rider & stage").
 */
/** Laptop pose: the screen's header and its back / share row, placed on the Display and the Deck. */
interface FoldParts {
  zIndex: number;
  head: React.ReactNode;
  controls: React.ReactNode;
}

type PlotAsk = { kind: 'leave'; go: () => void; cancel?: () => void } | { kind: 'new' } | { kind: 'tab'; id: string };
interface DeletedLayout {
  plot: StagePlot;
  index: number;
  mixes?: MonitorMix[];
}

/** The stage and revision an editor saves over (260). */
type Pin = { from: StageData | null; rev: number | null | undefined };

/**
 * The pin of one editor: taken when it opens, moved on by its own save (Save,
 * then the next layout, inside one tap). Opening or closing it starts over.
 */
function useEditorPin(open: boolean, stage: StageData | null, storedRevision?: () => number | null) {
  const [pin, setPin] = useState<Pin | null>(null);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    setPin(open ? { from: stage ?? null, rev: storedRevision?.() } : null);
  }
  const saved = useRef<Pin | null>(null);
  useEffect(() => {
    saved.current = null;
  }, [open]);
  return { saved, current: (): Pin | null => saved.current ?? (open ? pin : null) };
}

/** "Load-in, Hospitality, Green room" when the text names its parts; else how it starts. */
const termsSummary = (text: string) => {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const names = lines.map((l) => /^([^:.,]{2,24}):\s/.exec(l)?.[1]).filter(Boolean);
  return names.length > 1 ? names.join(', ') : lines[0] ?? '';
};

/** One part of the band rider, folded to what it holds. Opening it closes the one before: its row stays in view. */
const PartRow: React.FC<{ title: string; summary: string; open: boolean; onOpenChange: (open: boolean) => void; testId: string; children: React.ReactNode }> = ({ title, summary, open, ...rest }) => {
  const at = useRef<HTMLDivElement>(null);
  const was = useRef(open);
  useLayoutEffect(() => {
    if (open && !was.current) at.current?.scrollIntoView?.({ block: 'nearest' });
    was.current = open;
  }, [open]);
  return (
    <div className="relative">
      <div ref={at} aria-hidden className="absolute top-0 h-16 w-px scroll-mt-[calc(var(--safe-top,0px)+72px)] scroll-mb-40" />
      <FoldCard bare title={title} summary={<span className="line-clamp-1">{summary}</span>} open={open} {...rest} />
    </div>
  );
};

export const RiderStageContent: React.FC<RiderStageProps & { layout: 'stack' | 'board'; fold?: FoldParts; /** The page's bar at its foot: the rider's next step goes there (null: not drawn yet). Without it, on its card. */ foot?: HTMLElement | null }> = ({
  state,
  isAdmin,
  venueName,
  eventTitle,
  people,
  canEditPlot,
  layout,
  draft,
  fold,
  template,
  foot,
}) => {
  const t = useT();
  const { stage, rider, isSuggestion } = state;
  const [plotId, setPlotId] = useState<string | undefined>(undefined);
  const [editingPlot, setEditingPlot] = useState<StagePlot | null>(null);
  const [editingInputs, setEditingInputs] = useState(false);
  const [editingBrings, setEditingBrings] = useState(false);
  const [editingDay, setEditingDay] = useState(false);
  const [editingMixes, setEditingMixes] = useState(false);
  /** The band rider: the part that is open. */
  const [part, setPart] = useState<string | null>(null);
  const showList = template?.showList;
  useEffect(() => {
    if (!showList) return;
    setPart('inputs');
    // Once the part has opened and the sheet that asked has gone.
    const timer = setTimeout(() => document.querySelector('[data-testid="plug-ins"]')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 350);
    return () => clearTimeout(timer);
  }, [showList]);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmRebuild, setConfirmRebuild] = useState(false);
  const [ref, width] = useWidth<HTMLDivElement>();
  const plots = stage?.plots ?? [];
  const plot = plots.find((p) => p.id === plotId) ?? plots[0];
  const cols = layout === 'stack' ? 1 : width >= 560 ? 2 : 1;

  // Plot changes wait for SAVE PLOT. Back, Escape, the tab bar or closing the
  // gig ask first instead of throwing them away (iPad: Back closed the gig).
  const savedPlot = editingPlot ? plots.find((p) => p.id === editingPlot.id) : undefined;
  const plotDirty = !!editingPlot && (savedPlot ? JSON.stringify(savedPlot) !== JSON.stringify(editingPlot) : editingPlot.items.length > 0);
  // Leaving, + New layout or another layout's tab with changes on screen
  // ask first (261): nothing half-finished is saved, or lost, by itself.
  const [plotAsk, setPlotAsk] = useState<PlotAsk | null>(null);
  const [plotSaveError, setPlotSaveError] = useState<string | null>(null);
  // A deleted layout, while it can still be put back (261).
  const [deleted, setDeleted] = useState<DeletedLayout | null>(null);
  // Delete and New layout sit at the bottom of a tall editor: what they show
  // (Undo, the new name) is at its top, so the card's head comes into view.
  const plotHead = useRef<HTMLSpanElement>(null);
  const [plotShown, setPlotShown] = useState(0);
  const showPlot = () => setPlotShown((n) => n + 1);
  useLayoutEffect(() => {
    if (plotShown) plotHead.current?.scrollIntoView?.({ block: 'nearest' });
  }, [plotShown]);
  // EDIT low on a phone opened the editor below the fold (walk 8): it comes into view with the focus, its card's
  // top under the header, or the drawing itself where the two don't both fit. A drawing in sight doesn't move.
  const [plotOpened, setPlotOpened] = useState(0);
  useLayoutEffect(() => {
    const card = plotHead.current?.parentElement;
    const drawing = card?.querySelector<HTMLElement>('[data-drawn]');
    if (!plotOpened || !card) return;
    card.focus({ preventScroll: true });
    if (!drawing) return;
    const header = parseFloat(getComputedStyle(plotHead.current!).scrollMarginTop) || 0;
    const at = drawing.getBoundingClientRect();
    if (at.top >= header && at.bottom <= window.innerHeight) return;
    if (at.bottom - card.getBoundingClientRect().top <= window.innerHeight - header) plotHead.current!.scrollIntoView?.({ block: 'start' });
    else {
      drawing.style.scrollMarginTop = `${header}px`;
      drawing.scrollIntoView?.({ block: 'start' });
    }
  }, [plotOpened]);
  // The question whose "Use mine" did not save (said inside its sheet).
  const [mineFailed, setMineFailed] = useState<object | null>(null);
  // Back in the stored stage (Use mine wrote it, or someone else did): the
  // offer to undo its delete goes.
  if (deleted && plots.some((p) => p.id === deleted.plot.id)) setDeleted(null);
  // Discard remounts the editor, so its size boxes show the saved layout again.
  const [discards, setDiscards] = useState(0);
  useSystemBack(!!editingPlot, () => {
    if (plotDirty) setPlotAsk({ kind: 'leave', go: () => {} });
    else setEditingPlot(null);
    return true;
  });
  useUnsavedGuard(plotDirty, (proceed, cancel) => {
    if (plotAsk?.kind === 'leave') plotAsk.cancel?.();
    setPlotAsk({ kind: 'leave', go: proceed, cancel });
  });
  /** Saves the layout being edited; the stage as saved, or null. */
  const savePlot = async (): Promise<StageData | null> => {
    if (!editingPlot) return base;
    let saved = null as StageData | null;
    await run('plot', async () => {
      const next = plots.some((p) => p.id === editingPlot.id)
        ? plots.map((p) => (p.id === editingPlot.id ? editingPlot : p))
        : [...plots, editingPlot];
      // The input list follows the plot: channels for new instruments, none for removed ones.
      const inputs = syncInputs(plots.find((p) => p.id === editingPlot.id), editingPlot, base.inputs, t);
      // A wedge or IEM pack taken off the plot no longer carries its mix.
      const stageNext: StageData = withStageSize({ ...base, plots: next, inputs, ...withMixes(pruneMixes(base.monitorMixes, next)) }, state.units);
      if (await save(stageNext, 'plot')) {
        // As the server stored it: a change after the agreement turned it off (259).
        saved = state.stored?.() ?? stageNext;
        setEditingPlot(null);
      }
    });
    return saved;
  };
  /** Edits another layout (its tab while editing). */
  const openPlot = (id: string, list: StagePlot[]) => {
    setPlotId(id);
    setEditingPlot(list.find((p) => p.id === id) ?? null);
  };
  /**
   * + New layout (261, 314): a copy of the layout as saved, with a name no
   * other layout has ("Trio 2"), saved and opened to edit, name first.
   */
  const newLayout = (from: StageData, source: StagePlot | undefined) =>
    run('plot', async () => {
      setDeleted(null);
      const name = nextLayoutName(from.plots.map((p) => p.name), t('Trio'));
      const copy: StagePlot = source ? duplicatePlot(source, name) : { id: newId(), name, ...defaultStageSize(state.units), items: [] };
      if (await save({ ...from, plots: [...from.plots, copy] }, 'plot')) {
        setPlotId(copy.id);
        setEditingPlot(copy);
        showPlot();
      }
    });
  const undoDelete = () =>
    run('undo', async () => {
      const d = deleted;
      if (!d) return;
      if (plots.some((p) => p.id === d.plot.id)) {
        setDeleted(null);
        return;
      }
      const back = [...plots];
      back.splice(Math.min(d.index, back.length), 0, d.plot);
      // The mixes the delete took away come back too.
      const now = base.monitorMixes;
      const mixes = d.mixes && now ? [...now, ...d.mixes.filter((m) => !now.some((x) => x.id === m.id))] : d.mixes;
      const mixesBack = d.mixes && now && JSON.stringify(pruneMixes(d.mixes, plots)) === JSON.stringify(now) ? d.mixes : mixes;
      if (await save({ ...base, plots: back, ...withMixes(mixesBack) }, 'plot')) {
        setDeleted(null);
        setPlotId(d.plot.id);
      }
    });
  // After a conflict is settled (260): the editors and any "Save your changes?"
  // close. The plot editor only when the conflict came from it: unsaved plot
  // changes stay open under a sheet's conflict.
  const closeEditors = () => {
    setPlotAsk(null);
    setPlotSaveError(null);
    setEditingBrings(false);
    setEditingDay(false);
    setEditingMixes(false);
    setEditingInputs(false);
    if (saveSource.current === 'plot') setEditingPlot(null);
    setConfirmRebuild(false);
  };

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(id);
  }, [notice]);

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };
  // 260: the stage an editor opened with. If another admin saves first, only
  // what changed since then is mine (a sheet filled before their change still
  // carries their old values for what I didn't touch). The plot editor and the
  // sheets each keep their own: a sheet opened over unsaved plot changes
  // starts from the stage as it is now.
  const sheetOpen = editingInputs || editingBrings || editingDay || editingMixes;
  const editorOpen = !!editingPlot || sheetOpen;
  const plotPin = useEditorPin(!!editingPlot, stage, state.storedRevision);
  const sheetPin = useEditorPin(sheetOpen, stage, state.storedRevision);
  // Read once a save is back: its sheet may have been closed meanwhile.
  const sheetOpenNow = useRef(sheetOpen);
  useEffect(() => {
    sheetOpenNow.current = sheetOpen;
  }, [sheetOpen]);
  // Which part saved last (a conflict closes only that editor), and a delete
  // waiting on a conflict (its Undo comes after Use mine).
  const saveSource = useRef<'plot' | 'other'>('other');
  const pendingDelete = useRef<DeletedLayout | null>(null);
  const save = async (next: StageData, source: 'plot' | 'delete' | 'other' = 'other') => {
    saveSource.current = source === 'other' ? 'other' : 'plot';
    if (source !== 'delete') pendingDelete.current = null;
    const own = source === 'other' ? sheetPin : plotPin;
    const pin = own.current();
    const over = pin ? pin.rev : state.storedRevision?.();
    const ok = await state.save(next, pin ? pin.from ?? stage ?? undefined : stage ?? undefined, pin?.rev);
    if (ok) {
      const now: Pin = { from: state.stored?.() ?? next, rev: state.storedRevision?.() };
      // With no sheet open (BUILD FROM LINEUP, the suggestion's SAVE) there is
      // no sheet to pin: it would outlive my later saves and ask about them.
      if (own !== sheetPin || sheetOpenNow.current) own.saved.current = now;
      // The plot editor left open had seen all there was before my sheet's
      // save: what it saves next goes over that save, not into a question. Not
      // if the layouts are no longer the ones it opened with: then it asks.
      const plotNow = plotPin.current();
      if (own === sheetPin && plotNow && plotNow.rev === over && samePlots(plotNow.from, now.from)) {
        plotPin.saved.current = now;
      }
      pendingDelete.current = null;
    }
    return ok;
  };
  /** The mixes key only when they were loaded (a database before 209 has none to write). */
  const withMixes = (m: MonitorMix[] | undefined) => (m !== undefined ? { monitorMixes: m } : {});
  const base: StageData = stage ?? { plots: [], inputs: [], mixer: '', bandBrings: [], venueProvides: [], venueAgreed: false };
  // The input list from the lineup's instruments: offered when the list is
  // empty, or when the lineup changed since the list was made from it. A list
  // edited by hand is only replaced after asking.
  const offer = isAdmin && !isSuggestion ? lineupInputsOffer(base.inputs, state.lineup, t) : null;
  const fromLineup = () => ({ inputs: inputsFromLineup(state.lineup, t, plots[0]), details: detailsFromLineup(state.lineup, t) });
  const rebuildInputs = () =>
    run('rebuild', async () => {
      const made = fromLineup();
      if (await save({ ...base, inputs: made.inputs, inputDetails: made.details })) setConfirmRebuild(false);
    });

  // Whoever can only read sees what is there, and one line when nothing is.
  const has = {
    plot: isAdmin || plots.some((p) => p.items.length > 0),
    inputs: isAdmin || base.inputs.length > 0,
    brings: isAdmin || base.bandBrings.length > 0 || base.venueProvides.length > 0,
  };
  // Not read (no signal): never "create" one next to the gig's own.
  const riderUnread = !template && !draft && !!state.settled && !state.riderRead;
  const stageUnread = !!state.settled && state.stageRead === false;
  const couldNotLoad = t('Could not load the rider & stage.');
  const readAgain = state.reload ? () => void state.reload?.() : undefined;
  const nothing = !isAdmin && !rider && !has.plot && !has.inputs && !has.brings && !base.monitorMixes?.length && !hasShowInfo(base.showInfo);
  if (nothing) {
    const line = state.loading && !state.settled ? (
      <SkeletonRows />
    ) : riderUnread || stageUnread ? (
      <LoadFailed message={couldNotLoad} onRetry={readAgain} retrying={state.loading} />
    ) : (
      <EmptyState title={t('No rider yet')}>{t('Your admins prepare it here.')}</EmptyState>
    );
    if (!fold) return <div ref={ref}>{line}</div>;
    return (
      <FoldSplit
        zIndex={fold.zIndex}
        displayLabel={t('Stage plot')}
        deckLabel={t('Rider & stage')}
        display={<div ref={ref} className="bw-fold-pad flex flex-col gap-3 pt-3 pb-4">{fold.head}{line}</div>}
        deck={<div className="flex flex-col gap-6 px-4 pt-3" style={{ paddingBottom: 'var(--content-bottom-clearance, 96px)' }}>{fold.controls}</div>}
      />
    );
  }

  // ─── cards ───
  // Admins, once the gig has its own saved stage: how it differs from the band rider (plan R6).
  const band = state.bandRider;
  const bandNote = isAdmin && !draft && !template && !isSuggestion && !!stage && band?.available && (
    <BandRiderNote
      exists={band.exists}
      changes={band.changes}
      onSave={async () => {
        const ok = await band.saveFromGig();
        if (ok) setNotice(t('Band rider saved. New gigs start from it.'));
        return ok;
      }}
    />
  );
  // 259: the stage changed after the venue agreed (the server's mark), until the venue answers again.
  const changed = !template && !draft && !!state.changedAfterAgreed;
  // One lime at a time: what the person is in the middle of comes first, then the rider's own next step.
  const midway = !!editingPlot || !!state.riderNotMarked;
  /** The rider's one next step, the page's main button (2.0): make it, send it, or send what changed. */
  const step =
    foot === undefined || midway || template || !isAdmin ? null
    : changed && state.sendNewVersion ? 'version'
    : changed ? null
    : !rider ? (riderUnread ? null : 'create')
    : rider.sentAt || rider.answer ? null
    : 'link';
  const stepBar = step && (
    <InPageAction slot={foot}>{
    step === 'create' ? (
      <BottomAction words={t('CREATE RIDER')} icon={<Plus />} loading={busy === 'create'} disabled={!!busy} onClick={() => run('create', state.createRider)} />
    ) : step === 'link' ? (
      <BottomAction words={t('Share link')} spoken={t('SHARE LINK WITH THE VENUE')} icon={<Link />} loading={busy === 'link'} onClick={() => run('link', shareLinkNow)} />
    ) : (
      <BottomAction tells words={t('Send')} about={venueName ? t('The new version, to {venue}', { venue: venueName }) : t('The new version, to the venue')} icon={<Share2 />} loading={busy === 'version'} onClick={() => run('version', sendNewVersionNow)} />
    )}</InPageAction>
  );
  const changedNote = changed && (
    <section className="rounded-[20px] border-[1.5px] border-foreground bg-card p-4 flex flex-col gap-3" aria-label={t('Changed after the venue agreed')}>
      <span className="flex items-start gap-2 bw-h3 normal-case">
        <AlertCircle className="w-5 h-5 shrink-0 mt-px" aria-hidden />
        <span className="min-w-0">{t('Changed after the venue agreed')}</span>
      </span>
      <span className="bw-body-sm text-muted-foreground">
        {!isAdmin
          ? t("The venue hasn't seen these changes yet.")
          : !state.sendNewVersion
            ? rider
              ? t('Share the link again so the venue sees the stage as it is now.')
              : t('Create the rider and share it so the venue sees the stage as it is now.')
            : rider?.answer
              ? t('The venue agreed to v{version}. Send the new version so they see the stage as it is now.', { version: rider.answer.version ?? rider.version })
              : t('Send the new version so the venue sees the stage as it is now.')}
      </span>
      {isAdmin && state.sendNewVersion && step !== 'version' && (
        <PillButton size="md" variant={midway ? 'dark' : 'primary'} loading={busy === 'version'} onClick={() => run('version', sendNewVersionNow)}>
          <Share2 className="w-4 h-4" />
          {t('Send the new version')}
        </PillButton>
      )}
    </section>
  );
  // 075: only admins read them, so a member's PDF has none: said before it is shared (walk 8, C1).
  const noTerms = !isAdmin && !draft && (rider || riderUnread) ? (
    <span className="bw-body-sm text-muted-foreground">{t('Requirements & notes aren’t in your PDF. An admin’s PDF has them.')}</span>
  ) : null;
  const riderCard = template ? (
    null
  ) : layout === 'board' && (rider || !riderUnread) ? (
      <section className="bg-card rounded-[24px] p-4 flex items-center gap-4 flex-wrap" aria-label={t('Technical rider')}>
        <span className="w-11 h-11 rounded-full bg-background/60 dark:bg-black/25 flex items-center justify-center shrink-0" aria-hidden>
          <ScrollText className="w-5 h-5" />
        </span>
        <span {...(rider?.answer || rider?.sentAt ? { ...spot('rider'), 'data-spot-around': '' } : {})} className="flex-1 min-w-[160px] flex flex-col gap-1">
          <span className="bw-h3 normal-case">
            {rider ? t('Technical rider · v{version}', { version: rider.version }) : t('Technical rider')}
          </span>
          <span className="bw-label-xs text-muted-foreground">
            {draft ? (draft.riderWanted ? t('CREATED WITH THE GIG') : t('NO RIDER YET')) : changed ? t('NOT CONFIRMED') : riderMeta(rider, t)}
          </span>
          {/* The venue's note with its answer on the rider page (plan R8). */}
          {!draft && riderAnswerNote(rider) && <span className="bw-body-sm text-muted-foreground break-words">{riderAnswerNote(rider)}</span>}
          {noTerms}
        </span>
        <span className="flex items-center gap-2 shrink-0">
          {draft ? (
            isAdmin && (
              <PillButton
                size="sm"
                fullWidth={false}
                variant={draft.riderWanted ? 'outline' : 'dark'}
                aria-pressed={draft.riderWanted}
                onClick={() => run('create', state.createRider)}
              >
                {draft.riderWanted ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                {draft.riderWanted ? t('RIDER ADDED') : t('CREATE RIDER')}
              </PillButton>
            )
          ) : (
          <>
          {isAdmin && !rider && (
            // Black: lime is the page's own button, at its bottom (ASPETTO, "What to do").
            <PillButton size="sm" fullWidth={false} variant="dark" disabled={!!busy} loading={busy === 'create'} onClick={() => run('create', state.createRider)}>
              <Plus className="w-4 h-4" />
              {t('CREATE RIDER')}
            </PillButton>
          )}
          {isAdmin && rider && (
            <PillButton size="sm" fullWidth={false} variant={rider.sentAt || rider.answer || changed ? 'outline' : 'dark'} loading={busy === 'link'} onClick={() => run('link', shareLinkNow)}>
              <Share2 className="w-4 h-4" />
              {t('SHARE')}
            </PillButton>
          )}
          {rider && (
            <PillButton size="sm" fullWidth={false} variant="outline" loading={busy === 'pdf'} onClick={() => run('pdf', state.shareRiderPdf)}>
              <Download className="w-4 h-4" />
              {t('PDF')}
            </PillButton>
          )}
          </>
          )}
        </span>
      </section>
    ) : (
      // Everything that sends the rider sits together on its card: the venue's
      // link (or creating the rider first) and the PDF.
      <RiderStatusCard
        rider={rider}
        changed={changed}
        unread={riderUnread}
        // The stage not read either: its line above has the one Try again.
        onRetry={stageUnread ? undefined : readAgain}
        retrying={state.loading}
        why={isAdmin && stage ? t('Create it to send the stage to the venue.') : null}
        action={
          <div className="flex flex-col gap-2 empty:hidden">
            {isAdmin && (rider || !riderUnread) && step !== 'create' && step !== 'link' &&
              (rider ? (
                <PillButton spoken={t('SHARE LINK WITH THE VENUE')} variant={midway || rider.sentAt || rider.answer || changed ? 'dark' : 'primary'} size="md" loading={busy === 'link'} onClick={() => run('link', shareLinkNow)}>
                  <Link className="w-4 h-4" />
                  {t('Share link')}
                </PillButton>
              ) : (
                // First the rider, then its link: one next step at a time.
                <PillButton variant={midway ? 'dark' : 'primary'} size="md" loading={busy === 'create'} disabled={!!busy} onClick={() => run('create', state.createRider)}>
                  <Plus className="w-4 h-4" />
                  {t('CREATE RIDER')}
                </PillButton>
              ))}
            {noTerms}
            {!draft && (rider || riderUnread) && (
              <PillButton
                variant={isAdmin ? 'outline' : 'dark'}
                size="md"
                loading={busy === 'pdf'}
                onClick={() => run('pdf', state.shareRiderPdf)}
              >
                <Share2 className="w-4 h-4" />
                {t('SHARE RIDER PDF')}
              </PillButton>
            )}
          </div>
        }
      />
    );
  const riderBlock = (
    <>
      {riderCard}
      {changedNote}
      {bandNote}
      {stepBar}
    </>
  );

  async function shareLinkNow() {
    // 259: changed after the venue agreed, the old link would show their old
    // answer: the new version goes out instead.
    // Only once the venue has seen a version: a rider never sent goes out as v1.
    if (changed && state.sendNewVersion && (rider?.sentAt || rider?.answer)) return sendNewVersionNow();
    // A suggested stage is saved before its link goes out (258).
    const wasSuggestion = isSuggestion;
    const res = await state.shareRiderLink();
    // 12-20 #140: gone out but not marked as sent: the alert in the feedback says so (with "Mark as sent") instead.
    if (wasSuggestion && res === 'shared') setNotice(t('Stage saved. Link shared'));
    else if (wasSuggestion && res === 'copied') setNotice(t('Stage saved. Link copied. The venue sees the rider without an account.'));
    else if (res === 'copied') setNotice(t('Link copied. The venue sees the rider without an account.'));
    else if (res === 'shared') setNotice(t('Link shared with the venue.'));
  }
  async function sendNewVersionNow() {
    const res = await state.sendNewVersion?.();
    if (res === 'copied') setNotice(t('New version ready. Link copied. The venue sees the rider without an account.'));
    else if (res === 'shared') setNotice(t('New version shared with the venue.'));
  }


  const plotEditing = editingPlot && plot && editingPlot.id === plot.id;
  const plotEdit =
    isAdmin && canEditPlot && !editingPlot
      ? () => {
          setDeleted(null);
          setEditingPlot(plot ?? { id: newId(), name: t('Full band'), ...defaultStageSize(state.units), items: [] });
          setPlotOpened((n) => n + 1);
        }
      : undefined;
  const plotMeta = plot ? stageSizeIn(plot, state.units) : undefined;
  const plotTabs = (
    <PlotTabs
      plots={plots}
      active={plot?.id}
      onPick={(id) => {
        if (!editingPlot) return setPlotId(id);
        if (id === editingPlot.id) return;
        // While editing, a tab edits that layout; with changes on screen it asks first (261).
        if (plotDirty) setPlotAsk({ kind: 'tab', id });
        else openPlot(id, plots);
      }}
    />
  );
  const suggestionNote = isAdmin && isSuggestion && (
    <section className="flex items-center gap-x-3 gap-y-2 flex-wrap">
      <span className="flex-1 min-w-[180px] bw-body-md text-foreground">
        {template
          ? t('A suggestion from your lineup, not saved yet.')
          : state.suggestionFrom === 'band'
            ? draft
              ? t('From the band rider. Change what this gig needs: it is added when you create the gig.')
              : t('Your band rider, not saved for this gig yet.')
            : draft
              ? t('Suggested from the lineup. Save it and it is added when you create the gig.')
              : t('A suggestion from your lineup, not saved yet.')}
      </span>
      <PillButton size="sm" variant={template && !editingPlot ? 'primary' : draft ? 'dark' : 'outline'} fullWidth={false} loading={busy === 'save'} onClick={() => stage && run('save', () => save(stage))}>
        {t('SAVE')}
      </PillButton>
    </section>
  );

  /** The band rider on one page: its parts are rows of one card. */
  const folded = !!template && !fold;
  const plotCard = (
    <section tabIndex={-1} className={cn('relative flex flex-col gap-3 outline-none', !folded && 'rounded-[24px] p-4 bg-card')} aria-label={t('Stage plot')}>
      {/* Where the card starts, always laid out: with one layout left the head below is empty, and so hidden,
          and a hidden box can't be scrolled to. The margins keep it clear of the fixed header, with room for
          the head and the Undo under it. */}
      <span ref={plotHead} aria-hidden data-plot-top className="absolute top-0 left-0 w-px h-px scroll-mb-60 scroll-mt-[calc(var(--safe-top,0px)+88px)]" />
      <div className="flex flex-col gap-3 empty:hidden">
        {/* In the page its title is above the card; in the tablet's columns, and on the Duo's Display, it is in it. */}
        {(layout === 'board' || fold) && (
          <CardHead
            title={t('STAGE PLOT')}
            meta={plotMeta}
            action={plotEdit && <EditAction ariaLabel={t('Edit the stage plot')} onClick={plotEdit} />}
          />
        )}
        {plotTabs}
      </div>
      {/* Said on the plot it is about, as on the phone. */}
      {layout === 'board' && suggestionNote}
      {deleted && (
        <div role="status" className="flex items-center gap-3 rounded-[16px] bg-foreground/[0.06] pl-4 pr-2 py-2">
          <span className="flex-1 min-w-0 bw-body-sm font-medium">{t('Layout deleted')}</span>
          <PillButton size="sm" fullWidth={false} variant="outline" loading={busy === 'undo'} onClick={() => void undoDelete()}>
            {t('Undo')}
          </PillButton>
        </div>
      )}
      {plotEditing || (editingPlot && !plot) ? (
        <PlotEditor
          key={`${editingPlot!.id}-${discards}`}
          units={state.units}
          // The channels as saving will make them: new instruments show theirs already.
          inputs={syncInputs(plots.find((p) => p.id === editingPlot!.id), editingPlot!, base.inputs, t)}
          plot={editingPlot!}
          plots={plots}
          mixes={base.monitorMixes}
          onChange={setEditingPlot}
          onCancel={() => setEditingPlot(null)}
          busy={busy === 'plot'}
          onDelete={
            plots.length > 1 && savedPlot
              ? () =>
                  run('plot', async () => {
                    const index = plots.findIndex((p) => p.id === savedPlot.id);
                    const left = plots.filter((p) => p.id !== savedPlot.id);
                    // Kept for Undo if a conflict comes first and Use mine deletes it.
                    pendingDelete.current = { plot: savedPlot, index, mixes: base.monitorMixes };
                    if (await save({ ...base, plots: left, ...withMixes(pruneMixes(base.monitorMixes, left)) }, 'delete')) {
                      setEditingPlot(null);
                      setPlotId(undefined);
                      // Undo puts it back where it was (261).
                      setDeleted({ plot: savedPlot, index, mixes: base.monitorMixes });
                      showPlot();
                    }
                  })
              : undefined
          }
          onDuplicate={() => {
            // A half-finished edit is never saved by itself: ask first (261).
            if (plotDirty) setPlotAsk({ kind: 'new' });
            else void newLayout(base, savedPlot ?? editingPlot ?? undefined);
          }}
          onSave={() => void savePlot().then((saved) => saved && showPlot())}
        />
      ) : plot ? (
        layout === 'stack' ? (
          // Short screens (Duo closed in landscape): the whole plot stays in view.
          <div className="w-full mx-auto" style={{ maxWidth: `max(260px, calc((100dvh - 150px) * ${plotRatio(plot)}))` }}>
            <StagePlotView plot={plot} size="md" units={state.units} inputs={base.inputs} mixes={base.monitorMixes} />
          </div>
        ) : (
          <StagePlotView plot={plot} size={cols === 1 ? 'sm' : 'md'} units={state.units} inputs={base.inputs} mixes={base.monitorMixes} />
        )
      ) : (
        <p className="bw-body-sm text-muted-foreground py-4">{t('No stage plot yet.')}</p>
      )}
    </section>
  );

  // Each section has its edit action at its top right, under its title.
  const exportCsv = async () => {
    try {
      const res = await shareInputListCsv(base.inputs, base.inputDetails, eventTitle, t);
      if (res === 'downloaded') setNotice(t('Input list saved as CSV.'));
    } catch (e) {
      console.warn('[rider] CSV:', e);
      setNotice(t('Could not export the input list. Try again.'));
    }
  };
  const inputsMeta = [t('{count} CH', { count: base.inputs.length }), base.mixer].filter(Boolean).join(' · ');
  // The one action beside a title changes it: taking the list away is under the list.
  const csv = base.inputs.length > 0 && (
    <button
      type="button"
      onClick={exportCsv}
      aria-label={t('Export the input list as CSV')}
      className={cn('relative self-start mt-2 h-9 px-1 -ml-1 min-w-11 bw-button-sm inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground cursor-pointer', TAP_44)}
    >
      <Download className="w-4 h-4" aria-hidden />
      CSV
    </button>
  );
  const bringsMeta = template ? undefined : base.venueAgreed ? t('VENUE AGREED') : t('TO AGREE');
  const editBtn = (name: string, open: (on: true) => void, label?: string) => isAdmin && <EditAction label={label} ariaLabel={name} onClick={() => open(true)} />;
  /** The gig's section title, with Edit beside it. */
  const titleOf = (title: string, name: string, open: (on: true) => void, meta?: string, label?: string) => (
    <SectionTitle title={title} meta={meta} action="edit" actionLabel={isAdmin ? label ?? t('EDIT') : undefined} actionName={name} onAction={isAdmin ? () => open(true) : undefined} />
  );

  // With how everyone plugs in above, the list follows it by itself.
  const lineupNote = offer && offer.kind !== 'none' && !(template?.plugs && base.inputs.length > 0) && (
    <div className="mb-2 rounded-[16px] border-[1.5px] border-dashed border-foreground/30 p-3 flex items-center gap-3 flex-wrap">
      <span className="flex-1 min-w-[180px] bw-body-sm text-muted-foreground">
        {offer.kind === 'build'
          ? t('Make the channels from the instruments on the lineup.')
          : t('The lineup changed since this list was made from it.')}
      </span>
      <span className="flex items-center gap-2 flex-wrap">
        {offer.kind === 'update' && (
          <PillButton
            size="sm"
            variant="outline"
            fullWidth={false}
            loading={busy === 'keep'}
            disabled={!!busy}
            onClick={() => run('keep', () => save({ ...base, inputs: keepInputs(base.inputs, state.lineup) }))}
          >
            {t('KEEP THIS LIST')}
          </PillButton>
        )}
        <PillButton
          size="sm"
          variant="dark"
          fullWidth={false}
          loading={busy === 'rebuild'}
          disabled={!!busy}
          onClick={() => (offer.edited ? setConfirmRebuild(true) : rebuildInputs())}
        >
          {offer.kind === 'build' ? t('BUILD FROM LINEUP') : t('UPDATE FROM LINEUP')}
        </PillButton>
      </span>
    </div>
  );

  const inputsCard = has.inputs && (
    <section className={cn('flex flex-col gap-1', !folded && 'bg-card rounded-[24px] p-4')} aria-label={t('Input list')}>
      {layout === 'board' && <CardHead title={t('INPUT LIST')} meta={inputsMeta} action={editBtn(t('EDIT LIST'), setEditingInputs, t('EDIT LIST'))} />}
      {lineupNote}
      <InputListTable inputs={base.inputs} details={base.inputDetails} limit={layout === 'stack' ? 8 : undefined} />
      {csv}
    </section>
  );

  // Monitor mixes (plan R7): who hears what. Hidden on a database without 209
  // (not loaded), and from members until the band has some.
  const mixes = base.monitorMixes;
  const showMixes = mixes !== undefined && (isAdmin || mixes.length > 0);
  const mixesMeta = mixes?.length ? (mixes.length === 1 ? t('1 MIX') : t('{count} MIXES', { count: mixes.length })) : undefined;
  const mixesSection = showMixes && (
    <section className="flex flex-col gap-4" aria-label={t('Monitor mixes')}>
      {titleOf(t('MONITOR MIXES'), t('Edit monitor mixes'), setEditingMixes, mixesMeta)}
      <div className="bg-card rounded-[24px] p-4">
        <MonitorMixesCard mixes={mixes ?? []} isAdmin={isAdmin} />
      </div>
    </section>
  );
  const mixesCard = showMixes && (
    <section className="bg-card rounded-[24px] p-4 flex flex-col gap-1" aria-label={t('Monitor mixes')}>
      <CardHead title={t('MONITOR MIXES')} meta={mixesMeta} action={editBtn(t('Edit monitor mixes'), setEditingMixes)} />
      <MonitorMixesCard mixes={mixes ?? []} isAdmin={isAdmin} />
    </section>
  );

  // Day of show (plan R3): who the venue calls, doors and curfew. Members see it once the band set it.
  const daySection = !template && (isAdmin || hasShowInfo(base.showInfo)) && (
    <section className="flex flex-col gap-4" aria-label={t('Day of show')}>
      {titleOf(t('DAY OF SHOW'), t('Edit day of show'), setEditingDay)}
      <DayOfShowCard info={base.showInfo} isAdmin={isAdmin} />
    </section>
  );
  const dayCard = !template && (isAdmin || hasShowInfo(base.showInfo)) && (
    <section className="flex flex-col gap-2" aria-label={t('Day of show')}>
      <CardHead title={t('DAY OF SHOW')} action={editBtn(t('Edit day of show'), setEditingDay)} />
      <DayOfShowCard info={base.showInfo} isAdmin={isAdmin} />
    </section>
  );

  const bringsCard = has.brings && (
    <section
      className={cn('flex flex-col gap-3', layout === 'board' && 'bg-card rounded-[24px] p-4')}
      aria-label={t('Who brings what')}
    >
      {layout === 'board' && <CardHead title={t('WHO BRINGS WHAT')} meta={bringsMeta} action={editBtn(t('Edit who brings what'), setEditingBrings)} />}
      <WhoBringsWhat stage={base} filled={!isAdmin} />
    </section>
  );

  const feedback = (
    <>
      {state.waiting && (
        <p role="status" data-testid="stage-waiting" className="bw-body-sm text-muted-foreground">
          {t('Saved on this device, sent when you’re back online.')}
        </p>
      )}
      {stageUnread && state.error === couldNotLoad ? (
        <LoadFailed message={couldNotLoad} onRetry={readAgain} retrying={state.loading} />
      ) : (
        state.error && <FormError>{state.error}</FormError>
      )}
      {state.riderNotMarked && (
        <div role="alert" data-testid="rider-not-marked" className="flex flex-col gap-3 p-4 rounded-[16px] bg-card">
          <p className="bw-body-sm [overflow-wrap:anywhere]">{t('Shared, but not marked as sent.')}</p>
          <PillButton size="sm" fullWidth={false} loading={busy === 'mark'} onClick={() => void run('mark', state.markRiderSent)}>
            {t('Mark as sent')}
          </PillButton>
        </div>
      )}
      {notice && !state.riderNotMarked && (
        <p role="status" className="bw-body-sm text-success">
          {notice}
        </p>
      )}
    </>
  );

  const editors = (
    <>
      <UnsavedChangesSheet
        open={!!plotAsk}
        title={t('Save your changes?')}
        saving={busy === 'plot'}
        error={plotSaveError}
        onKeepEditing={() => {
          if (plotAsk?.kind === 'leave') plotAsk.cancel?.();
          setPlotAsk(null);
          setPlotSaveError(null);
        }}
        onDiscard={() => {
          const ask = plotAsk;
          setPlotAsk(null);
          setPlotSaveError(null);
          // The layout as saved, without the changes on screen.
          setEditingPlot(savedPlot ?? null);
          setDiscards((n) => n + 1);
          if (!ask || ask.kind === 'leave') {
            setEditingPlot(null);
            ask?.go();
          } else if (ask.kind === 'new') void newLayout(base, savedPlot ?? plots[0]);
          else openPlot(ask.id, plots);
        }}
        onSave={async () => {
          const ask = plotAsk;
          const editingId = editingPlot?.id;
          const saved = await savePlot();
          if (!saved) {
            // A conflict opens its own sheet above this one; settling it closes both.
            setPlotSaveError(t('Could not save. Try again.'));
            return;
          }
          setPlotAsk(null);
          setPlotSaveError(null);
          if (!ask || ask.kind === 'leave') ask?.go();
          else if (ask.kind === 'new') void newLayout(saved, saved.plots.find((p) => p.id === editingId));
          else openPlot(ask.id, saved.plots);
        }}
      />
      <StageConflictSheet
        units={state.units}
        conflict={state.conflict}
        busy={busy === 'conflict'}
        error={!!mineFailed && mineFailed === state.conflict ? `${t('Could not save the changes.')} ${t('Check your connection and try again.')}` : null}
        onClose={() => {
          state.closeConflict?.();
          if (!editorOpen) {
            plotPin.saved.current = null;
            sheetPin.saved.current = null;
          }
          pendingDelete.current = null;
        }}
        onUseMine={() =>
          void (async () => {
            // A conflict met while leaving, switching layout or making a new one:
            // once mine is saved, that step still happens.
            const ask = plotAsk;
            const editingId = editingPlot?.id;
            const asked = state.conflict;
            let ok = false;
            setMineFailed(null);
            await run('conflict', async () => {
              ok = !!(await state.resolveConflict?.('mine'));
            });
            // Still the same question: nothing was saved, and the sheet says so.
            // A newer change opens a new question, without this message.
            if (!ok) return setMineFailed(asked ?? null);
            // The plot editor left open under a sheet's conflict keeps its own
            // start: its save still asks over what changed meanwhile.
            const solved: Pin = { from: state.stored?.() ?? null, rev: state.storedRevision?.() };
            if (saveSource.current === 'plot') plotPin.saved.current = solved;
            else if (sheetOpenNow.current) sheetPin.saved.current = solved;
            const wasDelete = pendingDelete.current;
            pendingDelete.current = null;
            closeEditors();
            if (wasDelete) {
              setDeleted(wasDelete);
              showPlot();
              setPlotId(undefined);
            }
            setNotice(t('Your changes are saved.'));
            const now = state.stored?.();
            if (ask?.kind === 'leave') ask.go();
            else if (ask?.kind === 'new' && now) void newLayout(now, now.plots.find((p) => p.id === editingId));
            else if (ask?.kind === 'tab' && now) openPlot(ask.id, now.plots);
          })()
        }
        onUseTheirs={() => {
          const ask = plotAsk;
          void state.resolveConflict?.('theirs');
          closeEditors();
          // The plot editor left open keeps its own start (its save asks).
          sheetPin.saved.current = null;
          if (saveSource.current === 'plot') plotPin.saved.current = null;
          pendingDelete.current = null;
          // Leaving still leaves; my edit is dropped either way.
          if (ask?.kind === 'leave') ask.go();
        }}
      />
      {editingInputs && (
        <InputListEditor
          eventTitle={eventTitle}
          inputs={base.inputs}
          details={base.inputDetails}
          people={people}
          fromLineup={inputsFromLineup(state.lineup, t).length > 0 ? fromLineup : undefined}
          onCancel={() => setEditingInputs(false)}
          onSave={async (inputs, inputDetails) => {
            const ok = await save({ ...base, inputs, inputDetails });
            if (ok) setEditingInputs(false);
            return ok;
          }}
        />
      )}
      <BwSheet
        open={confirmRebuild}
        onClose={() => setConfirmRebuild(false)}
        closeLabel={t('Close')}
        zIndex={130}
        overline={t('Input list')}
        title={t('Rebuild the input list?')}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <PillButton variant="outline" className="border-sheet-foreground text-sheet-foreground" disabled={busy === 'rebuild'} onClick={() => setConfirmRebuild(false)}>
              {t('CANCEL')}
            </PillButton>
            <PillButton loading={busy === 'rebuild'} onClick={rebuildInputs}>
              {t('REBUILD LIST')}
            </PillButton>
          </div>
        }
      >
        <p className="bw-body-md text-sheet-foreground/80">
          {t('The channels of the current lineup replace this list, and your changes to it are lost.')}
        </p>
      </BwSheet>
      <DayOfShowSheet
        open={editingDay}
        info={base.showInfo}
        onClose={() => setEditingDay(false)}
        onSave={async (showInfo) => {
          const ok = await save({ ...base, showInfo });
          if (ok) setEditingDay(false);
          return ok;
        }}
      />
      <MonitorMixesSheet
        open={editingMixes}
        mixes={mixes ?? []}
        plots={plots}
        inputs={base.inputs}
        people={people}
        onClose={() => setEditingMixes(false)}
        onSave={async (monitorMixes) => {
          const ok = await save({ ...base, monitorMixes });
          if (ok) setEditingMixes(false);
          return ok;
        }}
      />
      <BringsEditorSheet
        open={editingBrings}
        stage={base}
        template={!!template}
        suggested={state.isSuggestion}
        onClose={() => setEditingBrings(false)}
        onSave={async (next) => {
          const ok = await save(withStageSize(next, state.units));
          if (ok) setEditingBrings(false);
          return ok;
        }}
      />
    </>
  );

  const termsCard = template && !folded && (
    <section className="bg-card rounded-[24px] p-4 flex flex-col gap-2" aria-label={t('Hospitality & notes')}>
      <CardHead title={t('HOSPITALITY & NOTES')} action={<EditAction ariaLabel={t('Edit hospitality & notes')} onClick={template.terms.onEdit} />} />
      <p className="bw-body-sm text-muted-foreground whitespace-pre-line [overflow-wrap:anywhere] line-clamp-[12]">
        {template.terms.text || t('Meals, green room, parking, load-in… A new rider for a gig starts with this text.')}
      </p>
    </section>
  );
  const after = template && (
    <>
      {termsCard}
      {template.gigs}
      {!isSuggestion && !midway && template.action}
    </>
  );

  if (template && folded) {
    const some = (n: number, one: string, many: string) => (n === 1 ? one : many);
    const wedges = (mixes ?? []).filter((m) => m.kind !== 'iem').length;
    const ears = (mixes ?? []).length - wedges;
    const spots = playersOf(plots[0]).length;
    const nothingYet = t('Nothing yet');
    const row = (key: string, title: string, summary: string, editName: string, edit: (() => void) | undefined, body: React.ReactNode) => (
      <PartRow key={key} title={title} summary={summary || nothingYet} open={part === key || (key === 'plot' && !!editingPlot)} onOpenChange={(on) => setPart(on ? key : null)} testId={`rider-${key}`}>
        {body}
        {edit && (
          <PillButton size="sm" variant="outline" fullWidth={false} className="self-start" aria-label={editName} onClick={edit}>
            <Pencil className="w-4 h-4" aria-hidden />
            {t('Edit')}
          </PillButton>
        )}
      </PartRow>
    );
    return (
      <div ref={ref} className="flex flex-col gap-6">
        {feedback}
        <FormCard testId="band-rider-parts">
          {row(
            'plot',
            t('Stage plot'),
            [plots[0] && stageSizeIn(plots[0], state.units), spots > 0 && some(spots, t('1 position'), t('{count} positions', { count: spots })), plots.length > 1 && t('{count} layouts', { count: plots.length })].filter(Boolean).join(' · '),
            t('Edit the stage plot'),
            plotEdit,
            plotCard,
          )}
          {row(
            'inputs',
            t('Input list'),
            [base.inputs.length > 0 && some(base.inputs.length, t('1 channel'), t('{count} channels', { count: base.inputs.length })), !!template.toCheck && t('{count} to check', { count: template.toCheck }), base.mixer].filter(Boolean).join(' · '),
            t('Edit the input list'),
            () => setEditingInputs(true),
            <>
              {template.plugs}
              {inputsCard}
            </>,
          )}
          {showMixes &&
            row(
              'mixes',
              t('Monitor mixes'),
              [wedges > 0 && some(wedges, t('1 wedge'), t('{count} wedges', { count: wedges })), ears > 0 && t('{count} in-ear', { count: ears })].filter(Boolean).join(' · '),
              t('Edit monitor mixes'),
              () => setEditingMixes(true),
              <MonitorMixesCard mixes={mixes ?? []} isAdmin={isAdmin} />,
            )}
          {row(
            'brings',
            t('Who brings what'),
            base.bandBrings.length ? t('We bring: {list}', { list: base.bandBrings.slice(0, 3).join(', ') }) : base.venueProvides.slice(0, 3).join(', '),
            t('Edit who brings what'),
            () => setEditingBrings(true),
            <WhoBringsWhat stage={base} bare />,
          )}
          {row(
            'terms',
            t('Hospitality & notes'),
            termsSummary(template.terms.text),
            t('Edit hospitality & notes'),
            template.terms.onEdit,
            <p className="bw-body-md whitespace-pre-line [overflow-wrap:anywhere]">{template.terms.text || t('Meals, green room, parking, load-in… A new rider for a gig starts with this text.')}</p>,
          )}
        </FormCard>
        {template.gigs}
        {editors}
        {!midway && (
          <InPageAction slot={foot}>
            {isSuggestion ? (
              <BottomAction words={t('Save')} about={t('A suggestion from your lineup, not saved yet.')} loading={busy === 'save'} onClick={() => stage && run('save', () => save(stage))} />
            ) : (
              template.action
            )}
          </InPageAction>
        )}
      </div>
    );
  }

  if (layout === 'board') {
    return (
      <div ref={ref} className="flex flex-col gap-4">
        {feedback}
        {/* The rider and its sending actions first, then plot, inputs, who brings what. */}
        {cols === 2 ? (
          <>
            {riderBlock}
            <div className="grid grid-cols-2 gap-4 items-start">
              <div className="flex flex-col gap-4 min-w-0">
                {has.plot && plotCard}
                {mixesCard}
                {bringsCard}
                {after}
              </div>
              <div className="flex flex-col gap-4 min-w-0">
                {dayCard}
                {inputsCard}
              </div>
            </div>
          </>
        ) : (
          <>
            {riderBlock}
            {dayCard}
            {has.plot && plotCard}
            {inputsCard}
            {mixesCard}
            {bringsCard}
            {after}
          </>
        )}
        {editors}
      </div>
    );
  }

  const plotSection = has.plot && (
    <section className="flex flex-col gap-4">
      <SectionTitle title={t('STAGE PLOT')} meta={plotMeta} action="edit" actionLabel={plotEdit && t('EDIT')} actionName={t('Edit the stage plot')} onAction={plotEdit} />
      {suggestionNote}
      {plotCard}
    </section>
  );
  const rest = (
    <>
      {daySection}
      {has.inputs && (
        <section className="flex flex-col gap-4">
          {titleOf(t('INPUT LIST'), t('EDIT LIST'), setEditingInputs, inputsMeta, t('EDIT LIST'))}
          {template?.plugs}
          {inputsCard}
        </section>
      )}
      {mixesSection}
      {has.brings && (
        <section className="flex flex-col gap-4">
          {titleOf(t('WHO BRINGS WHAT'), t('Edit who brings what'), setEditingBrings, bringsMeta)}
          {bringsCard}
        </section>
      )}
      {after}
      {editors}
    </>
  );

  // iPhone Duo in Laptop pose: the plot stands on the upright Display, the
  // rider, lists and every control lie on the Deck (Figma "Duo · 11 Laptop pose").
  if (fold) {
    return (
      <FoldSplit
        zIndex={fold.zIndex}
        displayLabel={t('Stage plot')}
        deckLabel={t('Rider & stage')}
        display={
          <div ref={ref} className="bw-fold-pad flex flex-col gap-3 pt-3 pb-4">
            {fold.head}
            {/* The whole plot fits the Display's height: the box is as wide as its ratio allows. */}
            <div
              className="w-full mx-auto"
              style={{ maxWidth: `max(280px, calc((var(--bw-display-h, 454px) - 190px) * ${plot ? plotRatio(plot) : 1.6}))` }}
            >
              {plotCard}
            </div>
          </div>
        }
        deck={
          <div className="flex flex-col gap-6 px-4 pt-3" style={{ paddingBottom: 'var(--content-bottom-clearance, 96px)' }}>
            {fold.controls}
            {/* Right under the plot it is about. */}
            {suggestionNote}
            {riderBlock}
            {feedback}
            {rest}
          </div>
        }
      />
    );
  }

  return (
    <div ref={ref} className="flex flex-col gap-6">
      {riderBlock}
      {feedback}
      {plotSection}
      {rest}
    </div>
  );
};

/** "SENT TO THE VENUE 1 DEC" (whether the venue opened it isn't shown: a PDF can't tell). */
function riderMeta(rider: EventStageState['rider'], t: T): string {
  if (!rider) return t('NO RIDER YET');
  // The venue answered on the rider page (plan R8): that says more than "sent".
  if (rider.answer) return (riderAnswerLine(rider, t) ?? '').toUpperCase();
  return rider.sentAt ? t('SENT TO THE VENUE {date}', { date: shortDate(rider.sentAt).toUpperCase() }) : t('NOT SENT YET');
}

/** Plot editing on every device: name, size, move and add items, save. */
const PlotEditor: React.FC<{
  plot: StagePlot;
  plots: StagePlot[];
  busy: boolean;
  onChange: (p: StagePlot) => void;
  onCancel: () => void;
  onSave: () => void;
  onDuplicate: () => void;
  onDelete?: () => void;
  units: StageUnits;
  inputs: InputChannel[];
  mixes?: MonitorMix[];
}> = ({ plot, busy, onChange, onCancel, onSave, onDuplicate, onDelete, units, inputs, mixes }) => {
  const t = useT();
  // Typed in the band's units (feet for US bands), stored in meters.
  const num = (v: string) => fromDisplayLength(v, units);
  const unit = lengthUnit(units);
  const input = 'h-11 rounded-full bg-background px-3 bw-body-sm outline-none focus:ring-2 focus:ring-foreground';
  const sung = withSingers(plot, inputs);
  const suggested = arrange(sung);
  const inPlace = sameSpots(plot, suggested);
  // Nobody moved by hand yet: a new musician or another stage size places everyone again.
  const [auto, setAuto] = useState(inPlace);
  const [touched, setTouched] = useState(false);
  /** Before "Suggest positions", for its Undo; the next change drops it. */
  const [before, setBefore] = useState<StagePlot | null>(null);
  const change = (next: StagePlot, dragged?: boolean) => {
    const mixed = new Set((mixes ?? []).flatMap((m) => m.itemIds));
    const ratio = plotRatio(next);
    const done = followEdit(sung, withSingers(next, inputs), { auto, dragged, mixed, id: newId, free: (items, want) => freeSpot(items, want, { ratio, gap: 0.16 }) });
    setBefore(null);
    setTouched(true);
    setAuto(done.auto);
    onChange(done.plot);
  };
  const people = playersOf(plot);
  // Said only when the drawing shows it: not without a size, not over a hand-made plot where everyone fits.
  const over = plot.widthM && plot.depthM ? cramped(plot.items, plot.widthM, plot.depthM) : null;
  const roomy = over?.size ? roomier(sung, units) : null;
  // Who has no room, when the stage itself is big enough.
  const tight = roomy ? null : over;
  const close = tight ? [...new Set(plot.items.filter((i) => tight.has(i.id)).map((i) => (i.kind === 'speaker' ? 'PA' : i.label || t('Other musician'))))] : [];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          aria-label={t('Layout name')}
          value={plot.name}
          maxLength={30}
          onChange={(e) => onChange({ ...plot, name: e.target.value })}
          className={cn(input, 'flex-1 min-w-[96px]')}
        />
        <input
          aria-label={t('Stage width ({unit})', { unit })}
          inputMode="decimal"
          defaultValue={toDisplayLength(plot.widthM, units)}
          onChange={(e) => change({ ...plot, widthM: num(e.target.value) })}
          className={cn(input, 'w-16 text-center')}
        />
        <span className="bw-label-sm">×</span>
        <input
          aria-label={t('Stage depth ({unit})', { unit })}
          inputMode="decimal"
          defaultValue={toDisplayLength(plot.depthM, units)}
          onChange={(e) => change({ ...plot, depthM: num(e.target.value) })}
          className={cn(input, 'w-16 text-center')}
        />
        <span className="bw-label-sm">{unit}</span>
      </div>
      <div className="flex flex-col gap-1">
        <div className="min-h-11 flex items-center gap-3" role="status">
          <span className="flex-1 min-w-0 bw-body-sm text-muted-foreground">
            {roomy ? (
              <>
                <b className="text-foreground">{t('Tight for {count} people.', { count: people.length })}</b> {t('{size} gives everyone room.', { size: stageSizeIn({ widthM: roomy[0], depthM: roomy[1] }, units) })}
              </>
            ) : close.length > 0 ? (
              <>
                <b className="text-foreground">{t('Not enough room:')}</b> {close.join(', ')}
              </>
            ) : people.length < 2 ? null : inPlace ? (
              t('Everyone is placed by instrument. Move anyone you like.')
            ) : touched ? (
              t('You changed the positions.')
            ) : (
              t('The app can place everyone by instrument.')
            )}
          </span>
          {before ? (
            <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => { onChange(before); setBefore(null); setAuto(false); }}>
              {t('Undo')}
            </PillButton>
          ) : (
            !inPlace && (
              <PillButton size="sm" variant="dark" fullWidth={false} onClick={() => { setBefore(plot); onChange(suggested); setAuto(true); }}>
                {t('Suggest positions')}
              </PillButton>
            )
          )}
        </div>
      </div>
      <StagePlotView plot={plot} editable onChange={change} units={units} inputs={inputs} mixes={mixes} />
      <div className="flex flex-wrap items-center gap-2">
        <PillButton size="sm" fullWidth={false} loading={busy} onClick={onSave}>
          {t('SAVE PLOT')}
        </PillButton>
        <PillButton size="sm" fullWidth={false} variant="outline" disabled={busy} onClick={onCancel}>
          {t('CANCEL')}
        </PillButton>
        <button type="button" onClick={onDuplicate} disabled={busy} className="min-h-11 px-2 bw-button-sm text-muted-foreground hover:text-foreground cursor-pointer">
          {t('+ NEW LAYOUT')}
        </button>
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            disabled={busy}
            className="ml-auto min-h-11 px-2 bw-button-sm text-destructive inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {t('DELETE LAYOUT')}
          </button>
        )}
      </div>
    </div>
  );
};

/** Band brings / venue provides / mixer / venue agreed. One item per line. */
const BringsEditorSheet: React.FC<{
  open: boolean;
  stage: StageData;
  /** The band rider: "the venue agreed" belongs to one gig. */
  template?: boolean;
  /** Not saved yet: Save keeps it as it is. */
  suggested?: boolean;
  onClose: () => void;
  onSave: (next: StageData) => Promise<boolean>;
}> = ({ open, stage, template, suggested, onClose, onSave }) => {
  const t = useT();
  const [brings, setBrings] = useState('');
  const [provides, setProvides] = useState('');
  const [mixer, setMixer] = useState('');
  const [agreed, setAgreed] = useState(false);
  // What the sheet opened with: a change from it asks before it is lost (23).
  const [opened, setOpened] = useState<StageData | null>(null);
  const sheet = useSheetSave(onSave);
  // Filled when the sheet opens, not when the stage refreshes underneath (23);
  // a failed save keeps what was typed (257).
  useOnOpen(open, () => {
    sheet.reset();
    setBrings(stage.bandBrings.join('\n'));
    setProvides(stage.venueProvides.join('\n'));
    setMixer(stage.mixer);
    setAgreed(stage.venueAgreed);
    setOpened(stage);
  });
  const edit = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    sheet.edited();
    set(e.target.value);
  };
  const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);
  const dirty =
    open &&
    !!opened &&
    (lines(brings).join('\n') !== opened.bandBrings.join('\n') ||
      lines(provides).join('\n') !== opened.venueProvides.join('\n') ||
      mixer.trim() !== opened.mixer ||
      agreed !== opened.venueAgreed);
  // Saved over the stage as it is now (another admin's change meanwhile stays).
  const next = (): StageData => ({ ...stage, bandBrings: lines(brings), venueProvides: lines(provides), mixer: mixer.trim(), venueAgreed: agreed });
  const area = 'w-full min-h-[132px] rounded-[16px] bg-field border border-border p-3 bw-body-md outline-none focus:ring-2 focus:ring-foreground/60 resize-y';
  return (
    <BwSheet
      open={open}
      onClose={onClose}
      closeLabel={t('Close')}
      zIndex={130}
      // Dec 20 feedback 23: something typed, a tap outside (X, Back) asks first.
      leaveGuard={{ dirty, busy: sheet.saving, onSave: () => sheet.save(next()) }}
      overline={t('Rider & stage')}
      title={t('Who brings what')}
      footer={
        <SheetSaveFooter saving={sheet.saving} failed={sheet.failed} idle={!dirty && !suggested && !sheet.unsettled} onSave={() => void sheet.save(next())} />
      }
    >
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-2">
          <span className="bw-label-sm text-sheet-foreground/70">{t('BAND BRINGS · one per line')}</span>
          <textarea className={area} value={brings} onChange={edit(setBrings)} />
        </label>
        <label className="flex flex-col gap-2">
          <span className="bw-label-sm text-sheet-foreground/70">{t('VENUE PROVIDES · one per line')}</span>
          <textarea className={area} value={provides} onChange={edit(setProvides)} />
        </label>
        <label className="flex flex-col gap-2">
          <span className="bw-label-sm text-sheet-foreground/70">{t('MIXER')}</span>
          <input
            className="h-12 rounded-full bg-foreground/[0.08] px-4 bw-body-md outline-none focus:ring-2 focus:ring-foreground/60"
            value={mixer}
            maxLength={60}
            placeholder="XR18"
            onChange={edit(setMixer)}
          />
        </label>
        {!template && (
          <label className="flex items-center justify-between gap-3 min-h-12 rounded-full bg-foreground/[0.08] px-4 cursor-pointer">
            <span className="bw-body-md">{t('The venue agreed to this')}</span>
            <Toggle
              checked={agreed}
              onCheckedChange={(on) => {
                haptic.tap();
                sheet.edited();
                setAgreed(on);
              }}
            />
          </label>
        )}
      </div>
    </BwSheet>
  );
};

/**
 * The pushed Rider & stage screen (Figma "Phone Next / Rider & stage – read
 * mode"). On the iPhone Duo open it takes the trailing page and the gig moves
 * to the leading page (Figma "Duo Next / Event detail": gig left, Rider &
 * stage right): it is marked as a picker layer for duo-panes.css.
 */
export const RiderStageScreen: React.FC<
  RiderStageProps & {
    onClose: () => void;
    zIndex?: number;
    heading?: string;
    /** In place of the whole stage: it is being read, or could not be (nothing to edit over). */
    instead?: React.ReactNode;
  }
> = ({
  onClose,
  zIndex = 104,
  dateLabel,
  heading,
  instead,
  ...props
}) => {
  const t = useT();
  const { state, isAdmin, eventTitle } = props;
  const [busy, setBusy] = useState(false);
  const laptop = useLaptopPose();
  const [foot, setFoot] = useState<HTMLDivElement | null>(null);
  // Android Back, the browser's Back and Escape go back to the gig (or
  // wherever the screen was opened from), not past it to Home. Editors and
  // sheets opened on top register later, so they close first.
  useSystemBack(true, () => {
    runGuarded(onClose);
    return true;
  });
  const share = async () => {
    setBusy(true);
    try {
      if (isAdmin && state.rider) {
        // 259: changed after the venue agreed, the new version goes out, not the old link.
        const newVersion = !!state.changedAfterAgreed && !!state.sendNewVersion && !!(state.rider.sentAt || state.rider.answer);
        // A suggested stage is saved before its link goes out (258).
        const savedFirst = !newVersion && state.isSuggestion;
        const res = newVersion ? await state.sendNewVersion!() : await state.shareRiderLink();
        // Dec 20 feedback 262: the same confirmation as the card's button.
        if (res === 'copied') {
          showAppToast(
            newVersion
              ? t('New version ready. Link copied. The venue sees the rider without an account.')
              : savedFirst
                ? t('Stage saved. Link copied. The venue sees the rider without an account.')
                : t('Link copied. The venue sees the rider without an account.'),
            'success',
          );
        } else if (res === 'shared') {
          showAppToast(newVersion ? t('New version shared with the venue.') : savedFirst ? t('Stage saved. Link shared') : t('Link shared with the venue.'), 'success');
        }
      } else await state.shareRiderPdf();
    } finally {
      setBusy(false);
    }
  };
  const pageName = props.template ? t('Band rider') : t('Rider & stage');
  // Scrolled, the page keeps its name small beside Back, as the other pages do.
  const foldLayout = laptop && !instead;
  // On the open Duo, Back is in the rail and the row goes away (ScreenHeader does the same).
  const smallTitle = !useRailOwnsChrome() && !foldLayout;
  const { rowRef, titleRef, collapsed } = useCollapsingHeader(smallTitle);
  const controls = (
    <div className="flex items-center gap-3 min-h-11 empty:hidden">
      <NavBackButton pane onClick={() => runGuarded(onClose)} />
      {smallTitle && (
        <HeadName shown={collapsed}>{pageName}</HeadName>
      )}
      {/* Nothing to share before there is a rider: creating it is the page's one next step. */}
      {!props.template && state.rider && <IconButton
        label={isAdmin && state.rider ? t('Share rider link') : t('Share rider PDF')}
        icon={<Share2 />}
        variant="outline"
        className="ml-auto"
        disabled={busy}
        onClick={share}
      />}
    </div>
  );
  const head = (
    <div className="flex flex-col gap-1">
      <span className="bw-label-sm text-muted-foreground [overflow-wrap:anywhere]">
        {[eventTitle.toUpperCase(), dateLabel].filter(Boolean).join(' · ')}
      </span>
      {/* The Display is half the height: a smaller title leaves room for the plot. */}
      <h1 ref={titleRef} className={laptop ? 'bw-h1' : 'bw-display-lg'}>{heading ?? t('RIDER & STAGE')}</h1>
      {props.template && <p className="mt-1 bw-body-md text-muted-foreground">{t('Every new gig starts from this one.')}</p>}
    </div>
  );
  if (foldLayout) return <RiderStageContent {...props} layout="stack" fold={{ zIndex, head, controls }} />;
  return (
    <motion.div
      initial={{ opacity: 0, x: 32 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 32 }}
      transition={springs.smooth}
      className="bw-rail-sheet bw-picker bw-rider-stage fixed top-0 bottom-0 left-0 right-0 bg-background text-foreground flex flex-col"
      style={{ zIndex }}
      data-state="open"
      role="dialog"
      aria-modal="true"
      aria-label={pageName}
    >
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        <div
          className="max-w-[640px] min-h-full mx-auto w-full px-4 flex flex-col gap-6"
        >
          {/* Back and Share stay at the top, and the page scrolls under them,
              not under the status bar. */}
          <div
            ref={rowRef}
            data-collapsed={collapsed}
            className="bw-rider-top sticky top-0 z-10 -mx-4 -mb-3 px-4 pb-2 bg-background"
            style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}
          >
            {controls}
          </div>
          {head}
          {instead ?? <RiderStageContent {...props} layout="stack" foot={foot} />}
          <PageAction wholeScreen ref={setFoot} />
        </div>
      </div>
    </motion.div>
  );
};


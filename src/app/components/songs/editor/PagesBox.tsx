import React from 'react';
import { DndContext, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type Announcements, type DragEndEvent, type Modifier } from '@dnd-kit/core';
import { SortableContext, arrayMove, horizontalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { IconButton } from '@/app/components/bw/Screen';
import { ActionSheet, type SheetAction } from '@/app/components/bw/Sheets';
import { PillButton } from '@/app/components/bw';
import { ArrowLeft, ArrowRight, FileMusic, Loader2, Plus, RefreshCw, RotateCw, Sun, Trash2 } from '@/app/components/icons';
import { PlaceStarts, usePartNames } from '@/app/components/pages/PlaceStarts';
import { useOnline } from '@/lib/offline/useOnline';
import { troubleOf, usePageFiles, type FileTrouble } from '@/app/components/pages/usePageFiles';
import { cn } from '@/app/components/ui/utils';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { lookAt, type Looked } from '@/lib/pages/draw';
import { draftOfPaper, firstPicked, pagesOf, withPages, withPicked, type PagesDraft } from '@/lib/pages/draft';
import { missing, MOST_PAGES, ownPages, runOf, startsOn, turnedPage, type Page } from '@/lib/pages/paper';
import { readPicked } from '@/lib/pages/pick';
import { useSongPaper } from '@/lib/pages/store';
import type { SongDraft } from '@/lib/songDraft';
import { UserError } from '@/lib/userError';
import type { SongEdit } from '../useSongEdit';
import { EditorNote, OpenRow, SideRow } from './parts';
import { pickerAccept } from '@/lib/filePick';

const TILE = 'relative shrink-0 w-[88px] h-[116px] rounded-[12px] overflow-hidden flex items-center justify-center active:scale-[var(--press-scale,0.97)] transition-transform';

const sideways: Modifier = ({ transform }) => ({ ...transform, y: 0 });
/** A click this soon after a drop is the drop itself, not a tap. */
const CLICK_AFTER_DROP_MS = 350;
/** A page and how it is shown: whiter, it is looked at again. */
const lookOf = (p: Page) => (p.white ? `${p.id}:white` : p.id);

/** One small page: a tap opens what can be done with it; held and dragged, it goes to another place. */
const PageTile: React.FC<{ id: string; label: string; onOpen: () => void; fixed: boolean; children: React.ReactNode }> = ({ id, label, onOpen, fixed, children }) => {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id, disabled: fixed });
  return (
    <span ref={setNodeRef} role="listitem" data-page-at={id} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn('shrink-0', isDragging && 'relative z-10')}>
      <button
        type="button"
        data-page={id}
        onClick={onOpen}
        aria-label={label}
        {...listeners}
        className={cn(TILE, 'bg-white text-black select-none [-webkit-touch-callout:none]', !fixed && 'cursor-grab', isDragging && 'cursor-grabbing outline-2 outline-foreground')}
      >
        {children}
      </button>
    </span>
  );
};

/** The page as it was seen: its true size, and its margins to leave out. */
const asLooked = (p: Page, l: Looked | undefined): Page => {
  if (!l) return p;
  const { box: _, ...rest } = p;
  const next = { ...rest, w: l.w, h: l.h, ...(l.box ? { box: l.box } : {}) };
  return JSON.stringify([p.w, p.h, p.box]) === JSON.stringify([next.w, next.h, l.box]) ? p : next;
};

/**
 * The score on paper in the song's editor: its pages in order, small, with
 * "Add pages" at the end; a tap on one turns, moves or removes it. Under them,
 * where each part starts, so that they move with the song.
 * Nothing is sent before Save (useSongEdit).
 */
export const PagesBox: React.FC<{ edit: Pick<SongEdit, 'draft' | 'setDraft' | 'loaded' | 'userId'> & { persist: { saving: boolean } }; /** To the song's words: pages follow by its parts. */ onWords?: () => void }> = ({ edit, onWords }) => {
  const t = useT();
  const { draft, setDraft, loaded, userId } = edit;
  const score = draft.score;
  const first = score.file ?? score.ref;
  const files = usePageFiles(userId, loaded.id || null, first, draft.pages?.adds);
  const { paper, ready } = useSongPaper(loaded.id || null, score.file ? null : score.ref);

  // ── The pages there are ──
  const [own, setOwn] = React.useState<{ of: string | File; pages: Page[] } | null>(null);
  const [trouble, setTrouble] = React.useState<FileTrouble | null>(null);
  const [again, setAgain] = React.useState(0);
  /** Asked for again by hand: the button stays while it opens. */
  const [retried, setRetried] = React.useState<string | File | null>(null);
  const online = useOnline();
  const asItIs = !!first && !pagesOf(draft) && ready && !paper?.pages;
  React.useEffect(() => {
    setTrouble(null);
    if (!asItIs || !first) return;
    let live = true;
    files.open(undefined).then(
      (f) => live && setOwn({ of: first, pages: ownPages(f.count, f.w, f.h) }),
      (e) => live && setTrouble(troubleOf(e)),
    );
    const on = () => setAgain((n) => n + 1);
    window.addEventListener('online', on);
    return () => {
      live = false;
      window.removeEventListener('online', on);
    };
  }, [asItIs, files, first, again]);
  const stored = paper?.pages ?? (own && own.of === first ? own.pages : null);
  const songId = loaded.id;
  /** What the pages are in this draft: as touched, or as the song has them. */
  const nowIn = React.useCallback((d: SongDraft): PagesDraft | null => pagesOf(d) ?? (stored && (d.score.file ?? d.score.ref) === first ? draftOfPaper(d.score, paper, stored, songId) : null), [stored, first, paper, songId]);
  const now = first ? nowIn(draft) : null;

  // ── Small pictures of them, one at a time ──
  const [looks, setLooks] = React.useState<{ of: typeof files; by: Record<string, Looked | null> }>({ of: files, by: {} });
  const by = looks.of === files ? looks.by : {};
  const asked = React.useRef<{ of: typeof files; ids: Set<string> }>({ of: files, ids: new Set() });
  const pages = now?.pages;
  const here = React.useRef(true);
  React.useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  React.useEffect(() => {
    if (asked.current.of !== files) asked.current = { of: files, ids: new Set() };
    const { ids } = asked.current;
    for (const p of pages ?? []) {
      const look = lookOf(p);
      if (ids.has(look)) continue;
      ids.add(look);
      void files
        .open(p.file)
        .then((f) => lookAt(f, p, () => here.current && asked.current.of === files))
        .catch(() => null)
        .then((l) => here.current && setLooks((was) => ({ of: files, by: { ...(was.of === files ? was.by : {}), [look]: l } })));
    }
  }, [files, pages]);

  const change = (how: (d: PagesDraft) => PagesDraft) =>
    setDraft((d) => {
      const at = nowIn(d);
      return at ? { ...d, pages: how({ ...at, pages: (at.pages ?? []).map((p) => asLooked(p, by[lookOf(p)] ?? undefined)) }) } : d;
    });
  // Pages just added are saved with their true size and margins, once seen. Never while a save is under way.
  const saving = edit.persist.saving;
  const touched = pagesOf(draft)?.pages;
  React.useEffect(() => {
    if (saving || !touched) return;
    const next = touched.map((p) => asLooked(p, by[lookOf(p)] ?? undefined));
    if (next.some((p, i) => p !== touched[i])) setDraft((d) => (d.pages?.pages === touched ? { ...d, pages: { ...d.pages, pages: next } } : d));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `by` is in `looks`
  }, [looks, touched, saving]);

  // ── Adding ──
  const input = React.useRef<HTMLInputElement>(null);
  const [reading, setReading] = React.useState<{ n: number; of: number } | null>(null);
  const [problem, setProblem] = React.useState<string | null>(null);
  const add = async (picked: File[]) => {
    if (!picked.length || reading) return;
    setProblem(null);
    try {
      const count = now?.pages?.length ?? 0;
      const got = await readPicked(picked, (n, of) => here.current && setReading({ n, of }), first ? MOST_PAGES - count : picked.length > 1 ? MOST_PAGES : null);
      if (first) change((d) => withPicked(d, got));
      else setDraft((d) => ({ ...d, score: { ref: null, link: '', file: got[0].file }, pages: firstPicked(got) }));
    } catch (e) {
      setProblem(e instanceof UserError ? e.message : t('Couldn’t open these files.'));
    } finally {
      if (here.current) setReading(null);
    }
  };
  const pick = () => input.current?.click();
  const removeAll = () => setDraft((d) => ({ ...d, score: { ...d.score, file: null, ref: null }, pages: null }));

  // ── One page ──
  const [open, setOpen] = React.useState<string | null>(null);
  const at = pages?.findIndex((p) => p.id === open) ?? -1;
  const [shown, setShown] = React.useState(1);
  React.useEffect(() => {
    if (at >= 0) setShown(at + 1);
  }, [at]);
  const total = pages?.length ?? 0;
  const move = (by: 1 | -1) =>
    change((d) => {
      const list = [...(d.pages ?? [])];
      const i = list.findIndex((p) => p.id === open);
      if (i < 0 || !list[i + by]) return d;
      [list[i], list[i + by]] = [list[i + by], list[i]];
      return withPages(d, list);
    });
  // ── Dragged ──
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 4 } }), useSensor(TouchSensor, { activationConstraint: { delay: 400, tolerance: 8 } }));
  const dropped = React.useRef(0);
  const placeOf = (id: string | number) => (pages?.findIndex((p) => p.id === id) ?? -1) + 1;
  const drop = ({ active, over }: DragEndEvent) => {
    dropped.current = Date.now();
    if (!over || over.id === active.id) return;
    haptic.selection();
    change((d) => {
      const list = d.pages ?? [];
      const [from, to] = [active.id, over.id].map((id) => list.findIndex((p) => p.id === id));
      return from < 0 || to < 0 ? d : withPages(d, arrayMove(list, from, to));
    });
  };
  const announcements: Announcements = {
    onDragStart: ({ active }) => t('Page {n} of {total}', { n: placeOf(active.id), total }),
    onDragOver: ({ over }) => (over ? t('Page {n} of {total}', { n: placeOf(over.id), total }) : undefined),
    onDragEnd: ({ over }) => (over ? t('Page {n} of {total}', { n: placeOf(over.id), total }) : undefined),
    onDragCancel: ({ active }) => t('Page {n} of {total}', { n: placeOf(active.id), total }),
  };
  const opened = pages?.[at];
  const seen = opened && by[lookOf(opened)];
  /** From the page as it was taken, or back to it. Where the parts start stays: they are placed on the whole photo. */
  const setWhite = (white: boolean) =>
    change((d) => ({
      ...d,
      pages: (d.pages ?? []).map((p) => {
        if (p.id !== open) return p;
        const { white: _, box: __, ...rest } = p;
        return white ? { ...rest, white: true as const } : rest;
      }),
    }));
  const actions: SheetAction[] = [
    { key: 'turn', label: t('Turn right'), icon: <RotateCw />, onSelect: () => change((d) => withPages(d, (d.pages ?? []).map((p) => (p.id === open ? turnedPage(p) : p)))) },
    ...(opened?.white
      ? [{ key: 'white', label: t('Photo as taken'), icon: <Sun />, onSelect: () => setWhite(false) }]
      : seen?.photo
        ? [{ key: 'white', label: t('Whiter paper'), hint: t('Takes shadows away, ink stays'), icon: <Sun />, onSelect: () => setWhite(true) }]
        : []),
    ...(total > 1
      ? [
          { key: 'before', label: t('Move before'), icon: <ArrowLeft />, disabled: shown === 1, onSelect: () => move(-1) },
          { key: 'after', label: t('Move after'), icon: <ArrowRight />, disabled: shown === total, onSelect: () => move(1) },
        ]
      : []),
    { key: 'remove', label: t('Remove page'), icon: <Trash2 />, danger: true, onSelect: () => (total > 1 ? change((d) => withPages(d, (d.pages ?? []).filter((p) => p.id !== open))) : removeAll()) },
  ];

  // ── With the music ──
  const run = React.useMemo(() => runOf({ chart: draft.chart, lyrics: draft.lyrics }), [draft.chart, draft.lyrics]);
  const partOf = usePartNames(run);
  const starts = now && pages ? startsOn(pages, now.starts) : [];
  const left = missing(run, starts);
  const [placing, setPlacing] = React.useState(false);

  const picker = (
    <input ref={input} type="file" multiple accept={pickerAccept('application/pdf,image/*')} className="hidden" aria-hidden tabIndex={-1} data-pages-input onChange={(e) => {
      const list = [...(e.target.files ?? [])];
      e.target.value = '';
      void add(list);
    }} />
  );
  const says = (
    <>
      {reading && (
        <p role="status" className="bw-body-sm text-muted-foreground flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
          {reading.of > 1 ? t('Opening file {n} of {total}…', { n: reading.n, total: reading.of }) : t('Opening…')}
        </p>
      )}
      {problem && (
        <p role="alert" className="bw-body-sm text-destructive">
          {problem}
        </p>
      )}
    </>
  );
  if (!first)
    return (
      <>
        <OpenRow icon={<FileMusic />} label={t('Score', { context: 'song' })} hint={t('PDF or photos · max 20 MB each')} disabled={!!reading} onClick={pick} />
        {picker}
        {says}
      </>
    );
  return (
    <div className="flex flex-col gap-2" data-testid="slot-score">
      <div className="flex flex-col gap-3 py-3 rounded-[16px] bg-card text-card-foreground">
        <div className="flex items-center gap-3 pl-4 pr-2">
          <FileMusic className="w-5 h-5 shrink-0" aria-hidden />
          <span className="flex-1 min-w-0 flex flex-col gap-0.5">
            <span className="bw-body-lg">{t('Score', { context: 'song' })}</span>
            <span className="bw-body-sm text-muted-foreground">
              {total ? (total === 1 ? t('1 page') : `${t('{n} pages', { n: total })} · ${t('hold and drag to change the order')}`) : trouble === 'missing' ? (online ? t('Could not open the score.') : t('Its pages show when you’re online.')) : trouble === 'password' ? t('This PDF has a password. Save a copy without it.') : trouble ? t('Its pages can’t be shown here.') : t('Opening…')}
            </span>
          </span>
          <IconButton label={t('Remove the score')} icon={<Trash2 />} variant="ghost" size="sm" onClick={removeAll} />
        </div>
        {!total && online && (trouble === 'missing' || (!trouble && !!first && retried === first)) && (
          <PillButton
            size="md"
            variant="outline"
            fullWidth={false}
            className="self-start ml-4"
            icon={<RefreshCw className="w-4 h-4" />}
            onClick={() => {
              setRetried(first);
              setAgain((n) => n + 1);
            }}
          >
            {t('Try again')}
          </PillButton>
        )}
        {!!total && (
          <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[sideways]} autoScroll={{ threshold: { x: 0.15, y: 0 } }} accessibility={{ announcements, screenReaderInstructions: { draggable: '' } }} onDragStart={() => haptic.tap()} onDragEnd={drop} onDragCancel={() => void (dropped.current = Date.now())}>
            <SortableContext items={pages!.map((p) => p.id)} strategy={horizontalListSortingStrategy}>
              <SideRow role="list" aria-label={t('Pages')} className="px-4">
                {pages!.map((p, i) => {
                  const l = by[lookOf(p)];
                  return (
                    <PageTile
                      key={p.id}
                      id={p.id}
                      fixed={total < 2}
                      label={t('Page {n} of {total}', { n: i + 1, total })}
                      onOpen={() => {
                        if (Date.now() - dropped.current > CLICK_AFTER_DROP_MS) setOpen(p.id);
                      }}
                    >
                      {l ? <img src={l.thumb} alt="" draggable={false} className="w-full h-full object-contain pointer-events-none" /> : l === undefined && <Loader2 className="w-5 h-5 animate-spin opacity-50" aria-hidden />}
                      <span aria-hidden className="absolute left-1.5 bottom-1.5 min-w-6 h-6 px-1.5 rounded-full bg-black text-white bw-label-sm flex items-center justify-center">
                        {i + 1}
                      </span>
                    </PageTile>
                  );
                })}
                {total < MOST_PAGES && (
                  <span role="listitem" className="shrink-0">
                    <button type="button" onClick={pick} disabled={!!reading} className={`${TILE} flex-col gap-2 px-2 border border-foreground/40 bw-label-sm normal-case text-center disabled:opacity-60`}>
                      <Plus className="w-5 h-5" aria-hidden />
                      {t('Add pages')}
                    </button>
                  </span>
                )}
              </SideRow>
            </SortableContext>
          </DndContext>
        )}
      </div>
      {says}
      {!!total && run.names.length > 0 && (
        <OpenRow
          label={t('Follow Play')}
          hint={
            !starts.length
              ? t('Show once where each part starts')
              : left.length
                ? t('Still to show: {parts}', { parts: left.map(partOf).join(', ') })
                : t('Every part has its place on the pages')
          }
          onClick={() => setPlacing(true)}
        />
      )}
      {/* Neither words nor chart: no part to place on them. Said where the row above would be. */}
      {!!total && !run.names.length && (
        <EditorNote
          icon={<FileMusic />}
          action={
            onWords && (
              <PillButton size="sm" variant="outline" fullWidth={false} onClick={onWords}>
                {t('Add lyrics & chords')}
              </PillButton>
            )
          }
        >
          {t('These pages stay still while it plays.')} {t('They can follow the music once the song has its words or a chart.')}
        </EditorNote>
      )}
      {picker}
      <ActionSheet open={at >= 0} onClose={() => setOpen(null)} title={t('Page {n} of {total}', { n: shown, total })} actions={actions} tone="light" zIndex={170} />
      {pages && <PlaceStarts open={placing} onClose={() => setPlacing(false)} title={draft.title} pages={pages} files={files} run={run} starts={starts} onChange={(s) => change((d) => ({ ...d, starts: s }))} />}
    </div>
  );
};

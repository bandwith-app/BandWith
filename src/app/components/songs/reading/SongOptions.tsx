import React from 'react';
import { ChevronDown, FileMusic, Lock, MoreHorizontal, StickyNote } from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { MyPencilIcon } from '@/app/components/songs/pencil/ink';
import { OptionsSheet, type SheetAction } from '@/app/components/bw/Sheets';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';

export type OptionsPage = 'options' | 'notes' | 'more';
export type SongStatus = 'suggested' | 'learning' | 'ready';

export interface SongOptionsProps {
  overline: string;
  title: string;
  /** Key, BPM, meter, length. */
  facts: string[];
  /** `set` undefined: this person reads it, and can't change it. */
  status: { now: SongStatus; set?: (s: 'learning' | 'ready') => void };
  /** The first rows, each one tap away: editing, or what a member does about something wrong. */
  main: SheetAction[];
  /** What each says: the band's note (null: none), how many notes of mine the song has. */
  /** `onlyMine`: a private song has no note for a band, so the row opens mine. */
  notes: { onlyMine?: boolean; band: string | null; mine: string | null; count: number; onBand?: () => void; onMine: () => void };
  files: { hint: string; onOpen: () => void } | null;
  /** Everything rare, behind one row; the dangerous one last. */
  more: SheetAction[];
}

const useStatusName = () => {
  const t = useT();
  return (s: SongStatus) => (s === 'ready' ? t('Ready') : s === 'learning' ? t('Learning') : t('Suggested'));
};

const STATUS = 'min-h-9 px-3 rounded-full border-[1.5px] text-foreground bw-label-sm normal-case flex items-center gap-1.5';

/** One of the two notes: who sees it is its title. */
const NoteGroup: React.FC<{ icon: React.ReactNode; who: string; what: string; text: string | null; add: string; edit: string; onOpen?: () => void; id: string }> = ({ icon, who, what, text, add, edit, onOpen, id }) => (
  <section data-notes={id} aria-label={who} className="flex flex-col gap-3 rounded-[20px] bg-card p-4">
    <h3 className="flex items-center gap-2 bw-body-lg font-medium">
      <span className="shrink-0 [&_svg]:w-5 [&_svg]:h-5" aria-hidden>
        {icon}
      </span>
      {who}
    </h3>
    <p className={cn('bw-body-md whitespace-pre-wrap [overflow-wrap:anywhere] max-h-[30vh] overflow-y-auto', !text && 'text-muted-foreground')}>{text || what}</p>
    {onOpen && (
      <button type="button" onClick={onOpen} className="self-start h-11 px-4 rounded-full border border-border bw-label-sm active:scale-[var(--press-scale,0.97)] transition-transform">
        {text ? edit : add}
      </button>
    )}
  </section>
);

/**
 * Options of the song page, short: what is done often is a row, the two notes are one, the rare
 * things are behind More, and the status is changed where it is read.
 */
export const SongOptions: React.FC<SongOptionsProps & { page: OptionsPage | null; go: (page: OptionsPage | null) => void; /** Null: nothing here can be written on. `band`: an admin's, what is written for everyone. */ pencil?: { count: number; band?: number; onlyHere: number; onTake: () => void } | null }> = ({ page, go, pencil, overline, title, facts, status, main, notes, files, more }) => {
  const t = useT();
  const nameOf = useStatusName();
  const [changing, setChanging] = React.useState(false);
  const pick = React.useId();
  React.useEffect(() => {
    if (page !== 'options') setChanging(false);
  }, [page]);
  const has = [...(notes.band ? [t('Band note')] : []), ...(notes.count === 1 ? [t('My note')] : notes.count > 1 ? [t('{n} notes of mine', { n: notes.count })] : [])];
  const bands = pencil?.band;
  const counted = !pencil ? [] : [
    ...(bands ? [bands === 1 ? t('1 mark for the band') : t('{n} marks for the band', { n: bands })] : []),
    ...(pencil.count === 1 ? [t('1 mark, only you see it')] : pencil.count ? [t('{n} marks, only you see them', { n: pencil.count })] : []),
    ...(pencil.onlyHere ? [t('{n} only on this device', { n: pencil.onlyHere })] : []),
  ];
  const written = !pencil ? '' : counted.length ? counted.join(' · ') : bands === undefined ? t('Write on the song. Only you see it') : t('For the band, or only for you');
  const rows: SheetAction[] = [
    ...(pencil ? [{ key: 'pencil', label: t('My pencil'), hint: written, icon: <MyPencilIcon />, more: true, onSelect: pencil.onTake }] : []),
    ...main,
    notes.onlyMine
      ? { key: 'notes', label: t('My note'), hint: notes.mine ? <span className="line-clamp-1">{notes.mine}</span> : (has.join(' · ') || t('Nothing yet')), icon: <StickyNote />, more: true, onSelect: notes.onMine }
      : { key: 'notes', label: t('Notes'), hint: has.join(' · ') || t('Nothing yet'), icon: <StickyNote />, more: true, onSelect: () => go('notes') },
    ...(files ? [{ key: 'files', label: t('Files'), hint: files.hint, icon: <FileMusic />, more: true, onSelect: files.onOpen }] : []),
    { key: 'more', label: t('More', { context: 'song' }), hint: more.map((a) => a.label).filter((x) => typeof x === 'string').slice(0, 3).join(' · '), icon: <MoreHorizontal />, more: true, onSelect: () => go('more') },
  ];
  return (
    <>
      <OptionsSheet open={page === 'options'} onClose={() => go(null)} overline={overline} title={title} actions={rows} tone="light" zIndex={110}>
        <div className="flex flex-col gap-3 pb-4">
          {/* Facts are words on one line; only the status, where it can be changed, is a button. */}
          <ul className="flex flex-wrap items-center gap-y-2 bw-label-sm normal-case text-foreground" aria-label={t('Song details')}>
            {facts.map((c, i) => (
              // The space before the status is after the last fact: on a line of its own the status starts at the left.
              <li key={c} className={cn(status.set && i === facts.length - 1 && 'mr-3')}>
                <span>{c}</span>
                {(i < facts.length - 1 || !status.set) && <span aria-hidden className="px-2 text-muted-foreground">·</span>}
              </li>
            ))}
            <li className="flex">
              {status.set ? (
                <button
                  type="button"
                  data-status-chip
                  aria-label={t('{status}: change the status', { status: nameOf(status.now) })}
                  aria-expanded={changing}
                  aria-controls={pick}
                  onClick={() => setChanging((x) => !x)}
                  className={cn(STATUS, "relative border-foreground/60 after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-['']")}
                >
                  {nameOf(status.now)}
                  <span className="opacity-70">{t('Change', { context: 'status' })}</span>
                  <ChevronDown aria-hidden className={cn('w-3.5 h-3.5 transition-transform', changing && 'rotate-180')} />
                </button>
              ) : (
                <span>{nameOf(status.now)}</span>
              )}
            </li>
          </ul>
          <div id={pick} hidden={!changing}>
            {changing && status.set && (
              <SegmentedTabs
                label={t('Status')}
                value={status.now as 'learning' | 'ready'}
                onChange={(s) => {
                  if (s !== status.now) status.set!(s);
                }}
                tabs={(['learning', 'ready'] as const).map((value) => ({ value, label: nameOf(value) }))}
              />
            )}
            {changing && status.now === 'suggested' && <p className="pt-2 bw-body-sm text-muted-foreground">{t('Pick one to approve it for the band.')}</p>}
          </div>
        </div>
      </OptionsSheet>
      <BwSheet open={page === 'notes'} onClose={() => go(null)} overline={title} title={t('Notes')} tone="light" zIndex={110}>
        <div className="flex flex-col gap-3 pb-2">
          <NoteGroup
            id="band"
            icon={<StickyNote />}
            who={t('Everyone in the band')}
            what={t('No band note yet.')}
            text={notes.band}
            add={t('Write the band note')}
            edit={t('Edit the band note')}
            onOpen={
              notes.onBand &&
              (() => {
                go(null);
                notes.onBand!();
              })
            }
          />
          <NoteGroup
            id="mine"
            icon={<Lock />}
            who={t('Only you')}
            what={notes.count > 0 ? t('Your notes are on the lines of the song.') : t('No note of yours yet.')}
            text={notes.mine}
            add={t('Write my note')}
            edit={t('Edit my note')}
            onOpen={() => {
              go(null);
              notes.onMine();
            }}
          />
        </div>
      </BwSheet>
      <OptionsSheet open={page === 'more'} onClose={() => go(null)} overline={title} title={t('More', { context: 'song' })} actions={more} tone="light" zIndex={110} />
    </>
  );
};

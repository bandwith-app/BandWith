import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, FileText, ScrollText } from '@/app/components/icons';
import { ScreenHeader, SearchField } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { cn } from '@/app/components/ui/utils';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { useRailLayout } from '@/lib/deviceRegions';
import { useFocusTrap } from '@/lib/focusTrap';
import { usePaneFocus } from '@/lib/paneFocus';
import { useT, dateName } from '@/lib/i18n';
import { contractClient } from '@/lib/contractForm';
import { parseLocalDate, showsYear } from '@/lib/dates';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';
import { type LinkableEvent } from '@/lib/services/contracts';
import { SkeletonRows } from '@/app/components/ui/EmptyState';

/**
 * Dec 22: a new contract starts with one choice, the gig: its client, date and (from the accepted
 * quote) its money fill the document in. A gig that has its contract opens it, so nobody writes a second one.
 */

/** A document typed and not saved, on this device, that no gig in the list stands for. */
export interface UnfinishedDraft {
  slot: string;
  title: string;
  savedAt: string;
}

export interface PickableGig extends LinkableEvent {
  /** The gig's own document (contract or rider, whichever is being made). */
  has: boolean;
  /** Its accepted quote's terms go in. */
  quoted: boolean;
  /** One was started here and not saved. */
  unfinished: boolean;
}

export interface ContractGigPickerProps {
  kind: 'contract' | 'rider';
  gigs: PickableGig[];
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  drafts: UnfinishedDraft[];
  onDraft: (slot: string) => void;
  onPick: (gig: PickableGig) => void;
  onNoGig: () => void;
  onRider: () => void;
  onBlank: () => void;
  onBack: () => void;
  /** Back from the document: the focus returns to what opened it (a gig's id, or a draft's slot). */
  returnTo?: string | null;
}

/** "Fri, Nov 20", with the year only when it helps. */
const pickerDate = (iso: string) => {
  const d = parseLocalDate(iso.slice(0, 10));
  return Number.isNaN(d.getTime()) ? '' : dateName(d, { weekday: 'short', day: 'numeric', month: 'short', ...(showsYear(d) ? { year: 'numeric' as const } : {}) });
};

/** From this many gigs on, a search finds one faster than scrolling. */
const SEARCH_FROM = 9;

const Row: React.FC<{ id: string; title: string; meta: string; tag?: string | null; onClick: () => void }> = ({ id, title, meta, tag, onClick }) => (
  <li>
    <button
      type="button"
      data-pick={id}
      onClick={onClick}
      className="w-full min-h-14 flex items-center gap-3 px-4 py-3 rounded-[20px] bg-card text-card-foreground text-left active:scale-[0.99] motion-reduce:active:scale-100 transition-transform outline-none focus-visible:ring-2 focus-visible:ring-foreground"
    >
      <span className="flex-1 min-w-0 flex flex-col gap-1">
        <span className={ROW_TITLE}>{title}</span>
        {meta && <span className="bw-label-sm text-muted-foreground [overflow-wrap:anywhere]">{meta}</span>}
        {tag && <span className="bw-label-xs [overflow-wrap:anywhere]">{tag}</span>}
      </span>
      <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />
    </button>
  </li>
);

export const ContractGigPicker: React.FC<ContractGigPickerProps> = ({ kind, gigs, loading, failed, onRetry, drafts, onDraft, onPick, onNoGig, onRider, onBlank, onBack, returnTo }) => {
  const t = useT();
  const rider = kind === 'rider';
  const [query, setQuery] = useState('');
  const { twoPane } = useRailLayout();
  const laptop = useLaptopPose();
  const pageRef = useRef<HTMLDivElement | null>(null);
  const stays = React.useRef(false);
  stays.current = twoPane;
  useFocusTrap(pageRef, !twoPane, { stays });
  usePaneFocus(pageRef, true, twoPane);

  // Once the rows are there: back where the person was.
  const returned = useRef(false);
  useEffect(() => {
    if (returned.current || !returnTo || loading) return;
    returned.current = true;
    const id = window.requestAnimationFrame(() => {
      const row = [...(pageRef.current?.querySelectorAll<HTMLElement>('[data-pick]') ?? [])].find((el) => el.dataset.pick === returnTo);
      row?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [returnTo, loading]);

  const q = query.trim().toLowerCase();
  const shown = q ? gigs.filter((g) => [g.title, g.client_company, g.client_name, g.venue_name].some((v) => (v ?? '').toLowerCase().includes(q))) : gigs;
  const heading = rider ? t('Which gig is the rider for?') : t('Which gig is it for?');

  const unfinished = drafts.length > 0 && (
    <section aria-label={t('Not finished')} className="flex flex-col gap-2">
      <h2 className="bw-label-sm text-muted-foreground">{t('Not finished')}</h2>
      <ul className="flex flex-col gap-2">
        {drafts.map((d) => (
          <Row
            key={d.slot}
            id={d.slot}
            title={d.title || t('Untitled document')}
            meta={t('Kept on this device since {date}', { date: dateName(new Date(d.savedAt), { day: 'numeric', month: 'short' }) })}
            onClick={() => onDraft(d.slot)}
          />
        ))}
      </ul>
    </section>
  );
  const others = (
    <div className={cn('w-full flex flex-wrap gap-2', !laptop && 'max-w-[544px]')}>
      <PillButton size="md" variant="outline" fullWidth={false} className={OTHER} data-pick={rider ? 'rider' : 'nogig'} onClick={onNoGig}>
        {t('Without a gig')}
      </PillButton>
      {!rider && (
        <>
          <PillButton size="md" variant="outline" fullWidth={false} className={OTHER} icon={<ScrollText className="w-4 h-4 shrink-0" />} onClick={onRider}>
            {t('Rider')}
          </PillButton>
          <PillButton size="md" variant="outline" fullWidth={false} className={OTHER} data-pick="other" icon={<FileText className="w-4 h-4 shrink-0" />} onClick={onBlank}>
            {t('Blank document')}
          </PillButton>
        </>
      )}
    </div>
  );

  return (
    <div
      ref={pageRef}
      tabIndex={-1}
      role={twoPane ? 'region' : 'dialog'}
      aria-modal={twoPane ? undefined : 'true'}
      aria-label={heading}
      data-testid="contract-gig-picker"
      data-bw-composer=""
      className="bw-pane-detail bw-fold-form fixed inset-0 z-[100] flex flex-col bg-background text-foreground outline-none"
    >
      {/* On the Duo as a laptop: the question, what was started and the ways without a gig over the fold; the gigs under it. */}
      <div className={cn('shrink-0 flex flex-col', laptop && 'max-h-[var(--bw-display-h)]')}>
        <ScreenHeader pane onBack={onBack} overline={rider ? t('New rider') : t('New contract')} title={heading} titleSize="h1" />
        {laptop && (
          <>
            <div className="flex-1 min-h-0 overflow-y-auto px-4 pt-4 w-full">{unfinished}</div>
            <div className="shrink-0 px-4 py-3">{others}</div>
          </>
        )}
      </div>

      <div className={cn('flex-1 overflow-y-auto px-4 pt-4 pb-8 w-full flex flex-col gap-5', !laptop && 'max-w-xl')}>
        {!laptop && unfinished}

        {failed ? (
          <LoadFailed message={t('Couldn’t load your gigs')} onRetry={onRetry} />
        ) : loading ? (
          <SkeletonRows label={t('Loading your gigs')} lead="date" />
        ) : gigs.length === 0 ? (
          <p className="bw-body-md text-muted-foreground">{t('No gigs coming up. You can still write one without a gig.')}</p>
        ) : (
          <>
            {gigs.length >= SEARCH_FROM && <SearchField inline value={query} onChange={setQuery} label={t('Search gigs')} placeholder={t('Search gigs')} />}
            <p role="status" className="sr-only">{q && shown.length === 0 ? t('No gig matches') : ''}</p>
            {shown.length === 0 ? (
              <p className="bw-body-md text-muted-foreground">{t('No gig matches')}</p>
            ) : (
              <ul className="flex flex-col gap-2" aria-label={t('Upcoming gigs')}>
                {shown.map((g) => (
                  <Row
                    key={g.id}
                    id={g.id}
                    title={g.title}
                    meta={[g.event_date ? pickerDate(g.event_date) : '', contractClient(g) || g.venue_name || ''].filter(Boolean).join(' · ')}
                    tag={g.has ? (rider ? t('Has a rider') : t('Has a contract')) : g.unfinished ? t('Not finished') : g.quoted && !rider ? t('From the quote') : null}
                    onClick={() => onPick(g)}
                  />
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      {!laptop && (
        <div className="shrink-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
          {others}
        </div>
      )}
    </div>
  );
};

/** The other ways to start, side by side; a long label takes a row of its own. */
const OTHER = 'flex-1 basis-auto min-w-0 h-auto min-h-11 py-2 whitespace-normal leading-tight text-center';

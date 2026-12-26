import React, { useEffect, useId, useRef, useState } from 'react';
import { PERSON_NAME } from '@/app/components/home/HomeLabel';
import { cn } from '@/app/components/ui/utils';
import { PillButton } from '@/app/components/bw';
import { SelectPill } from '@/app/components/bw/SelectPill';
import { t, intlLocale } from '@/lib/i18n';
import { personInitials } from '@/lib/personName';
import { listGigSubsForRehearsal, listUpcomingGigs, type GigSub, type UpcomingGig } from '@/lib/services/rehearsalSubs';

/**
 * New rehearsal: the gig it prepares, and that gig's subs (block 4-5 H1,
 * cases 189 and 190; migration 291). Picking a gig ticks every sub booked
 * for it; "Create and invite" then asks them (push on BandWith, email
 * otherwise). One rehearsal or every date of a repeating one: the request
 * covers the series.
 */
export interface RehearsalSubsCardProps {
  bandId: string | null | undefined;
  /** A gig the wizard was opened from (always listed, even if not loaded). */
  fixedGig?: { id: string; title: string; date: string } | null;
  forEventId: string | undefined;
  /** Unset: every booked sub of the gig. */
  subIds: string[] | undefined;
  onChange: (next: { forEventId: string | undefined; subIds: string[] | undefined }) => void;
  /** A poll: every booked sub is asked for dates, so there is nothing to tick. */
  askAll?: boolean;
  className?: string;
}

const dayLabel = (iso: string) => {
  if (!/^\d{4}-\d{2}-\d{2}/.test(iso)) return '';
  return new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString(intlLocale(), { weekday: 'short', month: 'short', day: 'numeric' });
};

/** The same 4×4 dot tick as the band roster rows. */
const DotTick: React.FC<{ on: boolean }> = ({ on }) => (
  <span aria-hidden className={cn('grid grid-cols-4 gap-[2.67px] w-6 h-6 shrink-0', on ? 'text-foreground' : 'text-muted-foreground')}>
    {Array.from({ length: 16 }).map((_, i) => {
      const r = Math.floor(i / 4);
      const c = i % 4;
      const edge = r === 0 || r === 3 || c === 0 || c === 3;
      return <span key={i} className={cn('w-1 h-1 rounded-full bg-current', !on && (edge ? 'opacity-35' : 'opacity-0'))} />;
    })}
  </span>
);

export const RehearsalSubsCard: React.FC<RehearsalSubsCardProps> = ({ bandId, fixedGig, forEventId, subIds, onChange, askAll, className }) => {
  const selectId = useId();
  const [gigs, setGigs] = useState<UpcomingGig[] | null>(null);
  const [gigsFailed, setGigsFailed] = useState(false);
  const [gigsTick, setGigsTick] = useState(0);
  const [subs, setSubs] = useState<GigSub[] | null>(null);
  const [subsFailed, setSubsFailed] = useState(false);
  const [subsTick, setSubsTick] = useState(0);
  const latest = useRef({ forEventId, subIds, onChange });
  latest.current = { forEventId, subIds, onChange };

  useEffect(() => {
    if (!bandId) return;
    let live = true;
    listUpcomingGigs(bandId)
      .then(({ data, error }) => {
        if (!live) return;
        setGigsFailed(!!error);
        setGigs(error ? [] : data);
      })
      .catch(() => {
        if (!live) return;
        setGigsFailed(true);
        setGigs([]);
      });
    return () => {
      live = false;
    };
  }, [bandId, gigsTick]);

  useEffect(() => {
    setSubs(null);
    setSubsFailed(false);
    if (!forEventId) return;
    let live = true;
    listGigSubsForRehearsal(forEventId)
      .then(({ data, error }) => {
        if (!live) return;
        if (error) {
          setSubsFailed(true);
          return;
        }
        setSubs(data);
        // First time for this gig: every booked sub is ticked.
        const cur = latest.current;
        if (cur.forEventId === forEventId && cur.subIds === undefined && !askAll) {
          cur.onChange({ forEventId, subIds: data.map((s) => s.deputy_id) });
        }
      })
      .catch(() => live && setSubsFailed(true));
    return () => {
      live = false;
    };
  }, [forEventId, subsTick]);

  const options = [...(gigs ?? [])];
  if (fixedGig && !options.some((g) => g.id === fixedGig.id)) options.unshift(fixedGig);
  const picked = new Set(subIds ?? []);

  const toggle = (id: string) => {
    const next = picked.has(id) ? [...picked].filter((x) => x !== id) : [...picked, id];
    onChange({ forEventId, subIds: next });
  };

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={selectId} className="bw-label-sm text-muted-foreground">
          {t('For a gig (optional)')}
        </label>
        {gigs === null && !fixedGig ? (
          <p className="bw-body-sm text-muted-foreground h-12 flex items-center">{t('Loading…')}</p>
        ) : (
        <SelectPill
          size="md"
          id={selectId}
          value={forEventId ?? ''}
          onChange={(e) => onChange({ forEventId: e.target.value || undefined, subIds: undefined })}
        >
          <option value="">{t('No gig')}</option>
          {options.map((g) => (
            <option key={g.id} value={g.id}>
              {[g.title || t('Gig'), dayLabel(g.date)].filter(Boolean).join(' · ')}
            </option>
          ))}
        </SelectPill>
        )}
        {gigsFailed && (
          <p className="bw-body-sm text-muted-foreground flex items-center gap-2 flex-wrap">
            {t('Couldn’t load your gigs.')}
            <button type="button" className="bw-label-sm underline" onClick={() => setGigsTick((n) => n + 1)}>
              {t('Try again')}
            </button>
          </p>
        )}
      </div>

      {forEventId && (
        <div role="group" aria-label={t('Subs')} className="flex flex-col gap-1">
          <span className="bw-label-sm text-muted-foreground">{t('Subs')}</span>
          {subsFailed ? (
            <div className="flex items-center gap-2 flex-wrap">
              <p className="bw-body-sm text-muted-foreground">
                {t('Couldn’t load the gig’s subs.')}
                {!askAll && ` ${t('You can also ask them later from the rehearsal’s page.')}`}
              </p>
              <PillButton variant="ghost" size="sm" fullWidth={false} onClick={() => setSubsTick((n) => n + 1)}>
                {t('Try again')}
              </PillButton>
            </div>
          ) : subs === null ? (
            <p className="bw-body-sm text-muted-foreground">{t('Loading…')}</p>
          ) : subs.length === 0 ? (
            <p className="bw-body-sm text-muted-foreground">{t('No sub is booked for this gig yet.')}</p>
          ) : askAll ? (
            <p className="bw-body-sm">{subs.length === 1 ? t('{name} is asked for dates too.', { name: subs[0].name }) : t('{names} are asked for dates too.', { names: subs.map((s) => s.name).join(', ') })}</p>
          ) : (
            <ul className="flex flex-col">
              {subs.map((s) => {
                const on = picked.has(s.deputy_id);
                const how = s.account ? t('told in the app') : s.reach === 'link' ? t('send them the link') : t('told by email');
                return (
                  <li key={s.deputy_id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      aria-label={`${s.name} · ${how}`}
                      onClick={() => toggle(s.deputy_id)}
                      className="w-full flex items-center gap-3 py-2 text-left cursor-pointer"
                    >
                      <DotTick on={on} />
                      <span className="w-7 h-7 rounded-full bg-field border border-foreground/20 text-foreground bw-label-xs flex items-center justify-center shrink-0">
                        {personInitials({ full_name: s.name })}
                      </span>
                      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                        <span className={cn(PERSON_NAME, !on && 'text-muted-foreground')}>{s.name}</span>
                        <span className="bw-body-sm text-muted-foreground truncate">
                          {s.role ? t('{role} · booked for the gig', { role: s.role }) : t('Booked for the gig')}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};

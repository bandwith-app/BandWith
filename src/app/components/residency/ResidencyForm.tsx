/**
 * "Residency" in gig creation (migration 250): the same venue, days of the
 * week, times, from/until or "after N nights", who plays and their fee per
 * night. A live summary says what one tap makes ("29 nights · every Fri & Sat
 * · Dec 19 – Mar 27 · Blue Note"); bw_create_gig_series then makes every
 * night as a real gig in one call (all or nothing).
 *
 * It needs the network: there is no offline queue for 30 gigs at once. With
 * no connection the form says so and keeps everything typed.
 */
import { PERSON_NAME } from '@/app/components/home/HomeLabel';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Repeat } from '@/app/components/icons';
import { PillButton, PillField, Selector } from '@/app/components/bw/Form';
import { Segmented } from '@/app/components/composer/Composer';
import { todayLocal } from '@/lib/dates';
import { DotCheckbox } from '@/app/components/ui/DotCheckbox';
import { DatePicker } from '@/app/components/ui/DatePicker';
import { TimePicker } from '@/app/components/ui/TimePicker';
import { KeepAddress, useVenueRetype } from '@/app/components/ui/KeepAddress';
import { VenueAutocomplete } from '@/app/components/ui/VenueAutocomplete';
import { venueFields } from '@/lib/services/location';
import { createResidency, type CreatedResidency } from '@/lib/services/residency';
import { setNightsNeeds } from '@/lib/services/nightsNeeds';
import type { ReadinessKey } from '@/lib/readiness';
import { useRequestId } from '@/lib/useRequestId';
import { residencyDates, residencyErrorText, residencySummary } from '@/lib/residency';
import { getIsNetworkOnline, isOfflineError } from '@/lib/offline/useNetworkStatus';
import { currencySymbol } from '@/lib/currency';
import { forBandNewRow, type ForBandValues } from '@/lib/forBand';
import { instrumentText } from '@/lib/instruments';
import { shortWeekday, useT } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { cn } from '@/app/components/ui/utils';

export interface ResidencyMember {
  user_id: string;
  name: string;
  initials: string;
  instrument?: string | null;
  role?: string | null;
}

export interface ResidencyFormProps {
  bandId: string;
  members: ResidencyMember[];
  currentUserId?: string;
  /** The band's currency (pricing settings), e.g. "USD". */
  currency?: string | null;
  /** The band's usual lineup (user ids); everyone when not given. */
  defaultMemberIds?: string[];
  /** Usual fee per member (user id → amount). */
  defaultFees?: Record<string, string>;
  /** Admins see and set fees. */
  isAdmin?: boolean;
  /** "What does this gig need?" (307), as the gig wizard asks it: the same answer for every night. */
  needs?: React.ReactNode;
  /** What was left out, in one line right above Create. */
  leftOut?: React.ReactNode;
  /** The answer, saved on every night; null when nobody chose. */
  notNeeded?: readonly ReadinessKey[] | null;
  /** "For the band" as typed in New gig (359): every night is made with it, its note too. */
  forBand?: ForBandValues;
  /** Every night is created; `lineup` is who plays them (user ids). `needsNotSaved`: some still ask for everything. */
  onCreated: (created: CreatedResidency, lineup: string[], needsNotSaved?: boolean) => void;
  /** What one tap will create, as it is typed: the wizard's live preview shows it (Duo, Laptop pose). */
  onPreview?: (preview: ResidencyPreview) => void;
  /** What was typed before (the form closed with "One night" or Back, or a gig draft): the form opens with it. */
  initial?: ResidencyFormValue | null;
  /** What New gig already says (venue, day, times): a form nothing was typed in opens with it. */
  seed?: Partial<ResidencyFormValue>;
  /** What is typed, as it changes; null while nothing differs from a new form (Dec 20 feedback 98). */
  onChange?: (value: ResidencyFormValue | null) => void;
  /** The nights are being created; false only if they were not (created, the form closes). */
  onSaving?: (saving: boolean) => void;
}

/** Everything typed in the residency form, kept by the gig wizard and in its draft (Dec 20 feedback 98). */
export interface ResidencyFormValue {
  venue: string;
  venueAddress: string | null;
  venueCity: string | null;
  weekdays: number[];
  startTime: string;
  endTime: string;
  from: string;
  untilMode: 'date' | 'count';
  until: string;
  count: string;
  selected: string[];
  fees: Record<string, string>;
  nightFee: string;
}

/** The residency as typed so far, for a live preview beside the form. */
export interface ResidencyPreview {
  venue: string;
  city: string | null;
  /** "29 nights · every Fri & Sat · Dec 19 – Mar 27", or null while the nights are not set. */
  datesLabel: string | null;
  startTime: string;
  endTime: string;
  memberIds: string[];
}

/** Monday first, as the calendars in the app. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];

/** What New gig says for the band, as the series keeps it; nothing typed: nothing sent. */
const forSeries = (v: ForBandValues | undefined) => {
  if (!v) return {};
  const row = forBandNewRow(v);
  return {
    ...(v.notes.trim() ? { notes: v.notes.trim() } : {}),
    ...(Object.values(row).some((x) => x != null) ? { for_band: row } : {}),
  };
};

/** New gig's card: a white panel, a line between one field and the next. */
const CARD = 'rounded-[24px] bg-card text-card-foreground flex flex-col divide-y divide-border [&>*]:p-4';

const Section: React.FC<{ label: string; htmlFor?: string; children: React.ReactNode; hint?: string }> = ({ label, htmlFor, children, hint }) => (
  <div className="flex flex-col gap-2">
    <label htmlFor={htmlFor} className="bw-label-sm text-muted-foreground">
      {label}
    </label>
    {children}
    {hint && <p className="bw-body-sm text-muted-foreground">{hint}</p>}
  </div>
);

export const ResidencyForm: React.FC<ResidencyFormProps> = ({
  bandId,
  members,
  currentUserId,
  currency,
  defaultMemberIds,
  defaultFees,
  isAdmin = true,
  onCreated,
  onPreview,
  initial,
  seed,
  onChange,
  onSaving,
  needs,
  leftOut,
  notNeeded,
  forBand,
}) => {
  const t = useT();
  const sym = currencySymbol(currency || 'USD');
  // A new form, as it opens with nothing typed: what counts as a change.
  const [fresh] = useState<ResidencyFormValue>(() => ({
    venue: '',
    venueAddress: null,
    venueCity: null,
    weekdays: [],
    startTime: '21:00',
    endTime: '',
    // Starts today: the first matching weekday from here is the first night.
    from: todayLocal(),
    untilMode: 'date',
    until: '',
    count: '',
    selected:
      defaultMemberIds && defaultMemberIds.length ? defaultMemberIds.filter((id) => members.some((m) => m.user_id === id)) : members.map((m) => m.user_id),
    fees: { ...(defaultFees || {}) },
    nightFee: '',
    ...seed,
  }));
  const start = initial ?? fresh;
  const [venue, setVenue] = useState(start.venue);
  const [venueAddress, setVenueAddress] = useState<string | null>(start.venueAddress);
  const [venueCity, setVenueCity] = useState<string | null>(start.venueCity);
  const [weekdays, setWeekdays] = useState<number[]>(start.weekdays);
  const [startTime, setStartTime] = useState(start.startTime);
  const [endTime, setEndTime] = useState(start.endTime);
  const [from, setFrom] = useState(start.from);
  const [untilMode, setUntilMode] = useState<'date' | 'count'>(start.untilMode);
  const [until, setUntil] = useState(start.until);
  const [count, setCount] = useState(start.count);
  const [selected, setSelected] = useState<string[]>(start.selected);
  const [fees, setFees] = useState<Record<string, string>>(start.fees);
  const [nightFee, setNightFee] = useState(start.nightFee);
  // Walk 7, F2: the address a venue's name came with.
  const venuePlace = useVenueRetype({ venue, address: venueAddress ?? '', city: venueCity ?? '' });
  const setPlace = (next: { address: string; city: string }) => {
    setVenueAddress(next.address || null);
    setVenueCity(next.city || null);
  };
  // Dec 20 feedback 98: what is typed goes back to the gig wizard as it
  // changes, so "One night", Back or a reload never empty the form.
  const value: ResidencyFormValue = { venue, venueAddress, venueCity, weekdays, startTime, endTime, from, untilMode, until, count, selected, fees, nightFee };
  const valueKey = JSON.stringify(value);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  useEffect(() => {
    changeRef.current?.(valueKey === JSON.stringify(fresh) ? null : (JSON.parse(valueKey) as ResidencyFormValue));
  }, [valueKey, fresh]);
  const [saving, setSaving] = useState(false);
  const requestId = useRequestId();
  const [error, setError] = useState<string | null>(null);

  const pattern = useMemo(
    () =>
      residencyDates({
        weekdays,
        startDate: from,
        endDate: untilMode === 'date' ? until || null : null,
        count: untilMode === 'count' ? (count.trim() ? Number(count) : null) : null,
      }),
    [weekdays, from, untilMode, until, count],
  );
  const nights = pattern.dates.length;
  const ready = !!venue.trim() && !!startTime && nights > 0 && !pattern.error && selected.length > 0;
  // The wizard's live preview follows the form (Laptop pose shows it above the fields).
  const datesLabel = nights > 0 && !pattern.error ? residencySummary(pattern.dates, weekdays) : null;
  const previewRef = useRef(onPreview);
  previewRef.current = onPreview;
  const selectedKey = selected.join(',');
  useEffect(() => {
    previewRef.current?.({ venue, city: venueCity, datesLabel, startTime, endTime, memberIds: selectedKey ? selectedKey.split(',') : [] });
  }, [venue, venueCity, datesLabel, startTime, endTime, selectedKey]);
  // Say what is missing only once the person has started on the period.
  const patternHint = from && weekdays.length && (untilMode === 'date' ? until : count) && pattern.error ? residencyErrorText(pattern.error) : null;

  const toggleDay = (d: number) => {
    haptic.selection();
    setWeekdays((w) => (w.includes(d) ? w.filter((x) => x !== d) : [...w, d]));
  };
  const toggleMember = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const create = async () => {
    if (!ready || saving) return;
    setError(null);
    if (!getIsNetworkOnline()) {
      setError(t("Creating a residency needs an internet connection. Everything you typed is kept: try again once you're back online."));
      return;
    }
    setSaving(true);
    onSaving?.(true);
    const amount = (v: string | undefined) => {
      const n = Number(String(v ?? '').replace(',', '.'));
      return Number.isFinite(n) && n > 0 ? n : null;
    };
    const series = {
      title: venue.trim(),
      venue_name: venue.trim(),
      venue_address: venueAddress,
      venue_city: venueCity,
      weekdays,
      start_time: startTime || null,
      end_time: endTime || null,
      start_date: from,
      end_date: untilMode === 'date' ? until : null,
      count: untilMode === 'count' ? Number(count) : null,
      night_fee: isAdmin ? amount(nightFee) : null,
      currency: currency || 'USD',
      ...forSeries(forBand),
    };
    const lineup = selected.map((id) => ({
      user_id: id,
      role: members.find((m) => m.user_id === id)?.instrument ?? null,
      fee: isAdmin ? amount(fees[id]) : null,
    }));
    // 260: the same request on a retry (a lost answer), so the nights are made once.
    const { data, error: err } = await createResidency(bandId, series, lineup, requestId(JSON.stringify([bandId, series, lineup]))).catch((e: Error) => ({ data: null, error: e }));
    if (err || !data) {
      setSaving(false);
      onSaving?.(false);
      setError(
        isOfflineError(err)
          ? t("Creating a residency needs an internet connection. Everything you typed is kept: try again once you're back online.")
          : residencyErrorText(err?.message),
      );
      return;
    }
    // The nights are there now, whatever happens here: one that can't be saved asks for everything.
    const unsaved = notNeeded ? (await setNightsNeeds(data.event_ids, notNeeded)).failed.length : 0;
    setSaving(false);
    haptic.confirm();
    // Everything needed is what they ask for anyway: nothing to say then.
    if (unsaved > 0 && notNeeded && notNeeded.length > 0) onCreated(data, selected, true);
    else onCreated(data, selected);
  };

  return (
    <div className="flex flex-col gap-6" data-testid="residency-form">
      <p className="bw-body-md text-muted-foreground">
        {t('Same venue, same days, for weeks or months. Every night becomes its own gig: a sub, a fee or a setlist can change on any night.')}
      </p>

      {/* One card with its lines, as New gig: the basics read as fields, not as loose words. */}
      <div className={CARD} data-testid="residency-basics">
        <Section label={t('Venue')} htmlFor="residency-venue">
          <VenueAutocomplete
            inputId="residency-venue"
            below={<KeepAddress offer={venuePlace.offer} onKeep={() => setPlace(venuePlace.keep())} />}
            value={venue}
            onChange={(v) => {
              setVenue(v);
              setPlace(venuePlace.retype({ venue, address: venueAddress ?? '', city: venueCity ?? '' }, v));
            }}
            onSelect={(place) => {
              const f = venueFields(place);
              const came = { venue: f.location, address: f.address || '', city: place.city?.trim() || '' };
              venuePlace.came(came);
              setVenue(came.venue);
              setPlace(came);
            }}
            placeholder={t('e.g. Blue Note')}
          />
        </Section>
        <Section label={t('Days of the week')}>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('Days of the week')}>
            {WEEK.map((d) => (
              <Selector key={d} size="md" selected={weekdays.includes(d)} onClick={() => toggleDay(d)}>
                {shortWeekday(d)}
              </Selector>
            ))}
          </div>
        </Section>
        <div className="grid grid-cols-2 gap-3">
          <Section label={t('Starts at')} htmlFor="residency-start">
            <TimePicker id="residency-start" value={startTime} onChange={setStartTime} />
          </Section>
          <Section label={t('Ends at')} htmlFor="residency-end">
            <TimePicker id="residency-end" value={endTime} onChange={setEndTime} allowEmpty emptyLabel={t('Not set')} />
          </Section>
        </div>
        <Section label={t('First night from')} htmlFor="residency-from">
          <DatePicker id="residency-from" value={from} onChange={setFrom} placeholder={t('Pick the first date')} showShortcuts={false} />
        </Section>
        <Section label={t('Until')}>
          <Segmented
            label={t('Until')}
            value={untilMode}
            onChange={setUntilMode}
            options={[
              { value: 'date', label: t('A last date') },
              { value: 'count', label: t('A number of nights') },
            ]}
          />
          {untilMode === 'date' ? (
            <DatePicker id="residency-until" min={from || undefined} value={until} onChange={setUntil} placeholder={t('Pick the last date')} showShortcuts={false} />
          ) : (
            <PillField
              label={t('Number of nights')}
              hideLabel
              type="number"
              inputMode="numeric"
              min={1}
              max={104}
              value={count}
              onChange={(e) => setCount(e.target.value)}
              placeholder={t('e.g. 12')}
            />
          )}
          {patternHint && (
            <p role="alert" className="bw-body-sm text-destructive">
              {patternHint}
            </p>
          )}
        </Section>
      </div>

      {needs}

      <Section label={t("Who's playing")} hint={isAdmin ? t('Fee per night. Each musician sees only their own.') : undefined}>
        <div className={CARD}>
          {members.map((m) => {
            const on = selected.includes(m.user_id);
            const role = m.instrument ? instrumentText(m.instrument) : m.role === 'admin' ? t('Admin') : t('Member');
            return (
              <div key={m.user_id} className="flex items-center gap-3 !py-2 min-h-[60px]">
                <div
                  role="checkbox"
                  aria-checked={on}
                  aria-label={m.name}
                  tabIndex={0}
                  onClick={() => toggleMember(m.user_id)}
                  onKeyDown={(e) => {
                    if (e.key !== ' ' && e.key !== 'Enter') return;
                    e.preventDefault();
                    toggleMember(m.user_id);
                  }}
                  className="flex items-center gap-3 min-w-0 flex-1 rounded-[12px] outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  <DotCheckbox checked={on} inactiveColor="var(--dot-mid)" />
                  <div className="min-w-0 flex flex-col">
                    <span className={cn(PERSON_NAME, on ? 'text-foreground' : 'text-muted-foreground')}>{m.name}</span>
                    <span className="bw-body-sm text-muted-foreground truncate">
                      {m.user_id === currentUserId ? t('You · {role}', { role }) : role}
                    </span>
                  </div>
                </div>
                {on && isAdmin && (
                  <label className="flex items-center gap-1 h-10 px-3 rounded-full bg-field border border-border focus-within:border-foreground shrink-0 cursor-text">
                    <span className="bw-body-md text-muted-foreground">{sym}</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      aria-label={t('Fee per night for {name}', { name: m.name })}
                      value={fees[m.user_id] || ''}
                      onChange={(e) => setFees((f) => ({ ...f, [m.user_id]: e.target.value }))}
                      placeholder="0"
                      className="w-14 bg-transparent text-right bw-label-md text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
                    />
                  </label>
                )}
              </div>
            );
          })}
        </div>
      </Section>

      {isAdmin && (
        <PillField
          label={t('The venue pays per night')}
          hint={t('Only admins see it.')}
          type="number"
          inputMode="decimal"
          value={nightFee}
          onChange={(e) => setNightFee(e.target.value)}
          icon={<span className="bw-body-lg text-muted-foreground w-5 text-center">{sym}</span>}
          placeholder="0"
        />
      )}

      <div className="flex flex-col gap-3 pt-2 border-t border-border">
        <div className="flex items-start gap-2" aria-live="polite">
          <Repeat className="w-4 h-4 mt-1 shrink-0 text-muted-foreground" aria-hidden />
          <p className="bw-label-md text-foreground" data-testid="residency-summary">
            {nights > 0 && !pattern.error ? residencySummary(pattern.dates, weekdays, venue) : t('Pick the venue, the days and the period to see the nights.')}
          </p>
        </div>
        {nights > 0 && !pattern.error && (
          <p className="bw-body-sm text-muted-foreground">
            {t('Each musician on the lineup gets one invite for all the nights, and answers once.')}
          </p>
        )}
        {error && (
          <p role="alert" className="bw-body-sm text-destructive">
            {error}
          </p>
        )}
        {leftOut}
        <PillButton spoken={nights > 0 && !pattern.error ? t('Create {n} nights', { n: nights }) : t('Create residency')} variant="primary" disabled={!ready} loading={saving} onClick={create}>
          {t('Create')}
        </PillButton>
      </div>
    </div>
  );
};

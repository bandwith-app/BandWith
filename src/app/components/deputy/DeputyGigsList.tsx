import { LinkedText } from '@/app/components/ui/LinkedText';
import { watchSize } from '@/lib/watchSize';
import { TravelLine } from '@/app/components/travel/Travel';
import { placeToReach } from '@/lib/placeToReach';
import React from 'react';
import { subForBandRows } from '@/lib/forBand';
import { subClashes, subWaits } from '@/lib/subHome';
import { spot } from '@/lib/spotlight';
import { ArrowRight, CalendarPlus, MapPin } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { AlsoOn, type TakenDate } from '@/app/components/event/AlsoThatDay';
import { GigDayCard } from '@/app/components/event/GigDayCard';
import { BigDate } from '@/app/components/strong/BigDate';
import { SongWords } from '@/app/components/strong/SongRows';
import { keyLabel } from '@/lib/ireal';
import { dayMoment, daySteps } from '@/lib/gigDaySteps';
import { runsLate } from '@/lib/gigTiming';
import { rowTimes } from '@/lib/upcomingList';
import { StatusDot, type StatusTone } from '@/app/components/bw/StatusDot';
import { cn } from '@/app/components/ui/utils';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { SkeletonRows } from '@/app/components/ui/EmptyState';
import { dateName, getLocale, intlLocale, useT } from '@/lib/i18n';
import { parseLocalDate } from '@/lib/dates';
import { addressWithoutCity } from '@/lib/eventAddress';
import { deputyCalendarUrl, GIG_LABELS, googleCalendarUrl } from '@/lib/deputyCalendar';
import { googleSubscribeUrl, opensWebcal, webcalUrl } from '@/lib/memberCalendar';
import { openExternal } from '@/lib/nativeFiles';
import { mapsUrls } from '@/app/components/ui/MapsLink';
import {
  answerDeputyGig,
  type DeputyAnswer,
  type DeputyChangeKey,
  type DeputyGig,
  type DeputySetlistSong,
} from '@/lib/services/deputies';
import { sendOrKeep, waitingAction } from '@/lib/offline/keptActions';
import { subscribeToSyncQueue } from '@/lib/offline/syncQueue';
import { clockLabel, clockRange } from '@/lib/clock';
import { isPollDatePassed } from '@/lib/pollDates';
import { answerSubPoll, getRehearsalExtras, listSubPolls, type SubPoll } from '@/lib/services/rehearsalSubs';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;

/** "Friday 14 November" in the app language. */
export function deputyGigDate(v?: string | null, long = true): string {
  if (!v) return '';
  const d = parseLocalDate(v);
  if (Number.isNaN(d.getTime())) return v;
  return dateName(d, long ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'short', day: 'numeric', month: 'short' });
}

const money = (n: number, currency?: string | null) => {
  try {
    return new Intl.NumberFormat(intlLocale(), { style: 'currency', currency: currency || 'EUR', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
  } catch {
    return `${n} ${currency || ''}`.trim();
  }
};

/**
 * The deputy's calendar file / subscription for this request (edge function
 * deputy-calendar): by its read-only keys (182), never the reply token,
 * which shows the fee and changes the answer.
 */
const feedUrl = (key: string | null | undefined, kind: 'gig' | 'feed') =>
  deputyCalendarUrl(SUPABASE_URL, key, getLocale(), kind);


/**
 * One deputy request, as the deputy sees it in the app: the gig (their own
 * fee and logistics only; the address after a yes), the three answers with
 * a note, "Still OK?" when the gig changed after their answer, and address,
 * map and calendar once they said yes. Same data and RPC as /deputy.html.
 */
/**
 * Walk 3-T T3: stuck to the bottom only while it takes a third of the screen at most. A phone on its
 * side with large text had the three answers over half of it: there they scroll with the card.
 */
function useTall(): [React.RefCallback<HTMLElement>, boolean] {
  const [el, setEl] = React.useState<HTMLElement | null>(null);
  const [tall, setTall] = React.useState(false);
  React.useLayoutEffect(() => {
    if (!el) return;
    const look = () => setTall(el.offsetHeight > window.innerHeight / 3);
    const stop = watchSize(el, look);
    window.addEventListener('resize', look);
    look();
    return () => {
      stop();
      window.removeEventListener('resize', look);
    };
  }, [el]);
  return [setEl, tall];
}

export const DeputyGigCard: React.FC<{
  gig: DeputyGig;
  onChanged: (gig: DeputyGig) => void;
  /** The one to answer now: its button is the page's lime. */
  lead?: boolean;
  /** The other gigs they said yes to as a sub, for an account with no band (the app's own dates otherwise). */
  mine?: readonly TakenDate[];
}> = ({ gig, onChanged, lead = false, mine }) => {
  const t = useT();
  const rehearsal = gig.event_type === 'rehearsal';
  // 191: the gig a rehearsal is for and its songs (the list may not carry them).
  const [extras, setExtras] = React.useState<{ for_title: string | null; songs: DeputySetlistSong[] } | null>(null);
  React.useEffect(() => {
    if (!rehearsal || gig.for_title !== undefined || gig.setlist !== undefined || gig.closed) return;
    let live = true;
    void getRehearsalExtras(gig.token).then(({ data }) => {
      if (live && data) setExtras({ for_title: data.for_title, songs: data.songs.map((x) => ({ ...x, set: x.set ?? 1 })) });
    });
    return () => {
      live = false;
    };
  }, [rehearsal, gig.token, gig.for_title, gig.setlist, gig.closed]);
  const forTitle = gig.for_title ?? extras?.for_title ?? null;
  const songs = gig.setlist ?? extras?.songs ?? [];
  const [editing, setEditing] = React.useState(false);
  const [note, setNote] = React.useState(gig.reply_note ?? '');
  /** The message field has focus (keyboard up): the answer bar stops sticking. */
  const [typing, setTyping] = React.useState(false);
  /** The bar sticks again a moment after the focus left: at once, it moved from under the finger on its way to it. */
  const unstick = React.useRef<number | undefined>(undefined);
  React.useEffect(() => () => window.clearTimeout(unstick.current), []);
  const [answersRef, tall] = useTall();
  /** Out of the way of what it would cover: in the flow while typing, and on a screen too low for it. */
  const inFlow = typing || tall;
  const [busy, setBusy] = React.useState<DeputyAnswer | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const noteId = `deputy-note-${gig.id}`;

  const answered = gig.status === 'available' || gig.status === 'maybe' || gig.status === 'unavailable';
  const changed = (gig.status === 'available' || gig.status === 'maybe') && gig.changes.length > 0;
  const answersNeeded = !gig.closed && (!answered || editing);

  // Given with no signal: kept on this device, sent when the signal is back (walk 2-L1).
  const [keptHere, setKeptHere] = React.useState<DeputyAnswer | null>(null);
  const waiting = gig.waiting ?? keptHere;
  React.useEffect(() => {
    if (!keptHere) return;
    return subscribeToSyncQueue(() => {
      void waitingAction('sub_answer', { requestId: gig.id }).then((w) => !w && setKeptHere(null));
    });
  }, [keptHere, gig.id]);

  const reply = async (a: DeputyAnswer, keepNote = true) => {
    if (busy) return;
    setBusy(a);
    setError(null);
    const written = keepNote ? note : gig.reply_note;
    const said = written?.trim() || null;
    let out;
    try {
      out = await sendOrKeep('sub_answer', { requestId: gig.id, token: gig.token, answer: a, note: said, title: gig.event_title || '', date: gig.event_date }, async () => {
        const { data, error: e } = await answerDeputyGig(gig.token, a, written);
        if (e || !data) throw e ?? new Error('BW_SUB_NO_REPLY');
        return data;
      });
    } catch {
      setBusy(null);
      setError(t('Something went wrong. Please try again in a moment.'));
      return;
    }
    setBusy(null);
    setEditing(false);
    if ('kept' in out) {
      setKeptHere(a);
      return;
    }
    setKeptHere(null);
    const data = out.sent;
    onChanged({ ...gig, ...data, id: gig.id, token: gig.token, calendar_token: data.calendar_token ?? gig.calendar_token,
      gig_calendar_token: data.gig_calendar_token ?? gig.gig_calendar_token });
  };

  const showAnswers = answersNeeded && (!waiting || editing);
  const answerWords: Record<DeputyAnswer, string> = { available: t("I'm in"), maybe: t('Not sure yet'), unavailable: t("I can't") };
  // Beside the buttons: under the sticky answer bar nobody saw it (Duo closed).
  const problem = error && (
    <p role="alert" className="basis-full bw-body-sm text-destructive">
      {error}
    </p>
  );

  const serverStatus: { label: string; tone: StatusTone } = rehearsal
    ? gig.event_cancelled
      ? { label: t('Rehearsal canceled'), tone: 'off' }
      : gig.status === 'cancelled'
        ? { label: t('Request withdrawn'), tone: 'off' }
        : gig.closed
          ? { label: t('Rehearsal over'), tone: 'off' }
          : gig.status === 'available'
            ? { label: t("You'll be there"), tone: 'yes' }
            : gig.status === 'unavailable'
              ? { label: t("You said you can't"), tone: 'no' }
              : { label: t('Waiting for your answer'), tone: 'wait' }
    : gig.event_cancelled
    ? { label: t('Gig canceled'), tone: 'off' }
    : gig.status === 'cancelled' && gig.covered
      ? { label: t('Already covered'), tone: 'off' }
      : gig.status === 'cancelled'
      ? { label: t('Request withdrawn'), tone: 'off' }
      : gig.closed
        ? { label: t('Gig over'), tone: 'off' }
        : gig.status === 'available'
          ? { label: t("You're booked"), tone: 'yes' }
          : gig.status === 'maybe'
            ? { label: t("You'll confirm later"), tone: 'wait' }
            : gig.status === 'unavailable'
              ? { label: t("You said you can't"), tone: 'no' }
              : { label: t('Waiting for your answer'), tone: 'wait' };
  // An answer still on this device: the card doesn't say it waits for one (walk 2-L1).
  const status: { label: string; tone: StatusTone } =
    waiting && !gig.closed && !gig.event_cancelled && gig.status !== 'cancelled' ? { label: t('Not sent yet'), tone: 'wait' } : serverStatus;

  // Older saves repeated the city in the address: show the street once.
  const street = addressWithoutCity(gig.venue_address, gig.venue_city) || null;
  const address = street && street.toLocaleLowerCase() !== (gig.venue_city ?? '').toLocaleLowerCase() ? street : null;

  const label: Record<DeputyChangeKey, string> = {
    date: t('Date'),
    load_in: t('Load-in'),
    soundcheck: t('Soundcheck'),
    start: rehearsal ? t('Time') : t('Show'),
    end: rehearsal ? t('Time') : t('Show'),
    venue: t('Venue'),
    city: t('City'),
    address: t('Address'),
  };
  const nowValue: Record<DeputyChangeKey, string> = {
    date: deputyGigDate(gig.event_date),
    load_in: clockLabel(gig.load_in_time),
    soundcheck: clockLabel(gig.soundcheck_time),
    start: clockLabel(gig.start_time),
    end: clockLabel(gig.end_time),
    venue: gig.venue_name ?? '',
    city: gig.venue_city ?? '',
    address: gig.venue_address ?? '',
  };
  const beforeValue = (k: DeputyChangeKey) => {
    const was = gig.before?.[k];
    if (!was) return '';
    return k === 'date' ? deputyGigDate(was) : ['venue', 'city', 'address'].includes(k) ? was : clockLabel(was);
  };

  // The booked sub on the day (2.0), as the band's own gig page: the next step big, then the way there.
  // Past midnight it is still that night until its end.
  const dayTimes = dayTimesOf(gig);
  const onDay = playsToday(gig);

  const rows: [string, string, DeputyChangeKey | null][] = [];
  // The day and its time come first, large; a closed one is a line among the others.
  const bigDay = !gig.closed && !onDay && !!gig.event_date;
  if (gig.event_date && !bigDay) rows.push([t('Date'), deputyGigDate(gig.event_date), 'date']);
  if (gig.repeats) {
    const n = gig.repeats.every > 1 ? gig.repeats.every : 1;
    const often = gig.repeats.freq === 'monthly'
      ? (n > 1 ? t('Every {n} months', { n }) : t('Every month'))
      : n > 1 ? t('Every {n} weeks', { n }) : t('Every week');
    rows.push([t('Repeats'), gig.repeats.until ? t('{repeats} until {day}', { repeats: often, day: deputyGigDate(gig.repeats.until) }) : often, null]);
  }
  if (!onDay) {
    if (gig.load_in_time) rows.push([t('Load-in'), clockLabel(gig.load_in_time), 'load_in']);
    if (gig.soundcheck_time) rows.push([t('Soundcheck'), clockLabel(gig.soundcheck_time), 'soundcheck']);
    if (gig.start_time && !bigDay) rows.push([rehearsal ? t('Time') : t('Show'), clockRange(gig.start_time, gig.end_time), 'start']);
    // One line for the place: the answers stay in sight without a scroll.
    if (gig.venue_name) rows.push([t('Venue'), [gig.venue_name, gig.venue_city].filter(Boolean).join(', '), 'venue']);
    else if (gig.venue_city) rows.push([t('City'), gig.venue_city, 'city']);
    if (address) rows.push([t('Address'), address, 'address']);
  }
  if (gig.role) rows.push([t('Role'), gig.role, null]);
  if (gig.fee != null && !rehearsal) rows.push([t('Fee offered'), money(gig.fee, gig.currency), null]);

  const bandRows = subForBandRows(gig.for_band, t);

  const place = [gig.venue_name, address, gig.venue_city].filter(Boolean).join(', ');
  const openMaps = () => void openExternal(mapsUrls(place).google);
  const confirmed = gig.status === 'available' && !gig.closed;
  const calendarGig = gig.event_date
    ? {
        title: gig.event_title || t('Gig'),
        bandName: gig.band_name,
        date: gig.event_date,
        loadIn: gig.load_in_time,
        soundcheck: gig.soundcheck_time,
        start: gig.start_time,
        end: gig.end_time,
        venue: gig.venue_name,
        city: gig.venue_city,
        address,
        role: gig.role,
      }
    : null;
  const oneOff = feedUrl(gig.gig_calendar_token, 'gig');
  const subscription = feedUrl(gig.calendar_token, 'feed');

  return (
    <article
      {...spot('request', gig.id)}
      aria-label={`${gig.event_title || t('Gig')} · ${gig.band_name}`}
      className={cn(
        '@container rounded-[24px] p-5 flex flex-col gap-4 min-w-0',
        gig.closed ? 'bg-foreground/[0.05] text-foreground' : 'bg-card text-card-foreground dark:bg-sheet dark:text-sheet-foreground',
      )}
    >
      {/* A div, not <header>: the Laptop pose pads every header for the clock. */}
      <div className="flex flex-col gap-1 min-w-0">
        <p className="bw-label-sm text-muted-foreground truncate">{gig.band_name}</p>
        <h2 className="bw-h2 [overflow-wrap:anywhere]">
          {rehearsal ? (answered || gig.closed ? gig.event_title || t('Rehearsal') : t('New rehearsal')) : gig.event_title || t('Gig')}
        </h2>
        {rehearsal && forTitle && <p className="bw-body-sm text-muted-foreground">{t('For {gig}', { gig: forTitle })}</p>}
        <p className="flex items-center gap-2 bw-label-sm" role="status">
          <StatusDot tone={status.tone} />
          {status.label}
        </p>
      </div>

      {bigDay && (
        <div className="flex flex-col gap-3">
          <BigDate date={gig.event_date} size={72} />
          {gig.start_time && <p className="bw-h2">{clockRange(gig.start_time, gig.end_time)}</p>}
        </div>
      )}

      {changed && !gig.closed && !waiting && (
        <section className="rounded-[16px] bg-surface-inverse text-surface-inverse-foreground p-4 flex flex-col gap-3" aria-label={t('Something changed')}>
          <p className="bw-label-md">{t('Something changed')}</p>
          <p className="bw-body-sm opacity-80">{t('Since your answer, {band} changed:', { band: gig.band_name })}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 bw-body-sm">
            {gig.changes.map((k) => (
              <React.Fragment key={k}>
                <dt className="opacity-85 inline-flex items-center gap-1">
                  {label[k]}
                  {k === 'end' && <ArrowRight className="w-3 h-3" aria-hidden="true" />}
                </dt>
                <dd className="min-w-0 [overflow-wrap:anywhere]">
                  {beforeValue(k) && <s className="opacity-60 mr-2">{beforeValue(k)}</s>}
                  <strong>{nowValue[k] || t('removed')}</strong>
                </dd>
              </React.Fragment>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2">
            <PillButton size="sm" variant={lead ? 'primary' : 'white'} fullWidth={false} loading={busy === gig.status} disabled={!!busy} onClick={() => void reply(gig.status as DeputyAnswer, false)}>
              {t('Still OK')}
            </PillButton>
            <PillButton size="sm" variant="white" fullWidth={false} loading={busy === 'unavailable'} disabled={!!busy} onClick={() => void reply('unavailable', false)}>
              {t("I can't anymore")}
            </PillButton>
          </div>
        </section>
      )}

      {onDay && (
        <GigDayCard
          bare
          date={gig.event_date ?? undefined}
          times={dayTimes}
          formatTime={(v) => clockLabel(v)}
          venue={place ? { name: gig.venue_name || address || gig.venue_city || '', address: [gig.venue_name ? address : null, gig.venue_name || address ? gig.venue_city : null].filter(Boolean).join(', ') || undefined } : null}
          onDirections={openMaps}
        />
      )}

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 bw-body-sm">
        {rows.map(([k, v, key]) => {
          const isChanged = !!key && (gig.changes.includes(key) || (key === 'start' && gig.changes.includes('end')) || (key === 'venue' && gig.changes.includes('city')));
          return (
            <React.Fragment key={k}>
              <dt className="text-muted-foreground">{k}</dt>
              <dd className={cn('min-w-0 [overflow-wrap:anywhere]', isChanged && !gig.closed && 'font-semibold')}>{v}</dd>
            </React.Fragment>
          );
        })}
      </dl>

      {!gig.closed && (gig.status === 'available' || gig.status === 'maybe') && (bandRows.length > 0 || gig.notes?.trim()) && (
        <section className="flex flex-col gap-2" aria-label={t('For the band')}>
          <h3 className="bw-label-md">{t('For the band')}</h3>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 bw-body-sm empty:hidden">
            {bandRows.map((r) => (
              <React.Fragment key={r.key}>
                <dt className="text-muted-foreground">{r.label}</dt>
                <dd className="min-w-0 [overflow-wrap:anywhere]">{r.value}</dd>
              </React.Fragment>
            ))}
          </dl>
          {gig.notes?.trim() && <p className="bw-body-sm whitespace-pre-wrap [overflow-wrap:anywhere]"><LinkedText text={gig.notes.trim()} /></p>}
        </section>
      )}

      {gig.reply_note && !showAnswers && <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">“<LinkedText text={gig.reply_note} />”</p>}

      {!showAnswers && problem}

      {waiting && !editing && !gig.closed && (
        <p role="status" className="bw-label-md">
          {`“${answerWords[waiting]}” · ${t('Saved on this device, sent when you’re back online.')}`}
        </p>
      )}

      {showAnswers ? (
        // `contents`: the answer bar below sticks within the whole card, not this block.
        <div className="contents">
          {!rehearsal && <TravelLine to={placeToReach({ venue: gig.venue_name, address: gig.venue_address, city: gig.venue_city })} className="-my-2" />}
          <p className="bw-label-md">{t('Can you make it?')}</p>
          <AlsoOn eventId={`sub-${gig.id}`} date={gig.event_date} bandName={gig.band_name} among={mine} />
          {(gig.new_date || gig.new_time) && !answered && (
            <p className="bw-body-sm">{gig.new_date ? t('This is a new date. Can you make this one?') : t('The time changed. Can you still make it?')}</p>
          )}
          {/* 253: several subs may be asked; the first yes is booked (audit 12-15 D-13). */}
          {!answered && !rehearsal && <p className="bw-body-sm text-muted-foreground">{t('The first sub to say yes gets the gig.')}</p>}
          <label htmlFor={noteId} className="flex flex-col gap-1.5">
            <span className="bw-label-sm text-muted-foreground">{t('Message to the band (optional)')}</span>
            <textarea
              id={noteId}
              value={note}
              maxLength={500}
              rows={2}
              onChange={(e) => setNote(e.target.value)}
              onFocus={() => {
                window.clearTimeout(unstick.current);
                setTyping(true);
              }}
              onBlur={() => {
                unstick.current = window.setTimeout(() => setTyping(false), 300);
              }}
              placeholder={t('e.g. I can bring my own amp')}
              className="w-full rounded-[16px] bg-foreground/[0.06] px-4 py-3 bw-body-md text-foreground placeholder:text-muted-foreground resize-none focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>
          {/* Part U · U1.8: the answers stay in reach at the bottom of the screen
              while the card is on it (the RSVP sheet's fixed footer, Q1). Not
              while typing the message: with the keyboard up the bar would sit
              on the field. */}
          <div
            data-deputy-answers
            ref={answersRef}
            // The first-run tour ends on these answers (src/lib/guidedTour.ts): a
            // real box (the block above is `contents`), small enough to leave
            // the tour card room on a phone; the whole card would not.
            data-tour="deputy-requests"
            className={cn(inFlow ? 'relative' : 'sticky', 'z-[1] -mx-2 px-2 py-2 rounded-[20px] bg-card dark:bg-sheet flex flex-wrap gap-2')}
            // Over the app's own bottom bar where one floats on the page (index.css sets the
            // clearance); in the flow while typing, where an offset would only shift it.
            style={inFlow ? undefined : { bottom: 'max(calc(var(--safe-bottom, 0px) + 8px), var(--bw-hub-pinned-clear, 0px))' }}
          >
            {problem}
            <PillButton size="md" className="flex-[1_1_100%] @min-[520px]:flex-[1_1_0]" loading={busy === 'available'} disabled={!!busy} onClick={() => void reply('available')}>
              {/* The gig page's two answers, in its words and its lime, on every card (12-26). */}
              {t("I'm in")}
            </PillButton>
            {!rehearsal && (
              <PillButton size="md" variant="outline" fullWidth={false} className="flex-auto @min-[520px]:flex-[1_1_0]" loading={busy === 'maybe'} disabled={!!busy} onClick={() => void reply('maybe')}>
                {t('Not sure yet')}
              </PillButton>
            )}
            <PillButton size="md" variant="outline" fullWidth={false} className="flex-auto @min-[520px]:flex-[1_1_0]" loading={busy === 'unavailable'} disabled={!!busy} onClick={() => void reply('unavailable')}>
              {t("I can't")}
            </PillButton>
          </div>
          {editing && (
            <button type="button" className="bw-label-sm underline underline-offset-2 min-h-[32px] self-start" onClick={() => setEditing(false)}>
              {t('Cancel')}
            </button>
          )}
        </div>
      ) : (
        !gig.closed && (
          <button
            type="button"
            className="bw-label-sm underline underline-offset-2 min-h-[32px] self-start"
            onClick={() => {
              setNote(gig.reply_note ?? '');
              setEditing(true);
            }}
          >
            {t('Change your answer')}
          </button>
        )
      )}

      {rehearsal
        ? !gig.closed && songs.length > 0 && <DeputySetlist songs={songs} title={t('Songs')} />
        : confirmed && !!gig.setlist?.length && <DeputySetlist songs={gig.setlist} />}

      {!rehearsal && confirmed && <SubPolls token={gig.token} />}

      {confirmed && (
        <div className="flex flex-wrap gap-2">
          {place && !onDay && (
            <PillButton
              size="sm"
              variant="outline"
              fullWidth={false}
              icon={<MapPin className="w-4 h-4" />}
              onClick={openMaps}
            >
              {t('Directions')}
            </PillButton>
          )}
          {oneOff && (
            <PillButton size="sm" variant="outline" fullWidth={false} icon={<CalendarPlus className="w-4 h-4" />} onClick={() => void openExternal(oneOff)}>
              {t('Add to calendar')}
            </PillButton>
          )}
          {/* One date only: a series has the file and the subscription. */}
          {calendarGig && !gig.repeats && (
            <PillButton
              size="sm"
              variant="ghost"
              fullWidth={false}
              onClick={() => void openExternal(googleCalendarUrl(calendarGig, GIG_LABELS[getLocale()] ?? GIG_LABELS.en))}
            >
              {t('Google Calendar')}
            </PillButton>
          )}
          {subscription && (
            <PillButton size="sm" variant="ghost" fullWidth={false} onClick={() => void openExternal(opensWebcal() ? webcalUrl(subscription) : googleSubscribeUrl(subscription))}>
              {t('Subscribe to my gigs')}
            </PillButton>
          )}
        </div>
      )}
    </article>
  );
};

const dayTimesOf = (gig: DeputyGig) => ({ loadIn: gig.load_in_time, soundcheck: gig.soundcheck_time, show: gig.start_time, end: gig.end_time });
/** A gig I'm booked on, on its day (past midnight it is still that night until its end, and while it runs late). */
function playsToday(gig: DeputyGig): boolean {
  if (gig.event_type === 'rehearsal' || gig.status !== 'available' || gig.closed) return false;
  const today = parseLocalDate(gig.event_date ?? '').toDateString() === new Date().toDateString();
  return today || dayMoment(daySteps(gig.event_date ?? undefined, dayTimesOf(gig)))?.kind === 'on' || runsLate(rowTimes(gig));
}

/** Upcoming first (tonight's gig on top, then open requests), then the closed ones. */
export function sortDeputyGigs(gigs: DeputyGig[]): { open: DeputyGig[]; closed: DeputyGig[] } {
  const upcoming = gigs.filter((g) => !g.closed);
  const open = [...upcoming.filter(playsToday), ...upcoming.filter((g) => !playsToday(g))];
  const closed = gigs.filter((g) => g.closed).reverse();
  return { open, closed };
}

export const DeputyGigsList: React.FC<{
  gigs: DeputyGig[] | null;
  onChanged: (gig: DeputyGig) => void;
  error?: boolean;
  onRetry?: () => void;
}> = ({ gigs, onChanged, error, onRetry }) => {
  const t = useT();
  if (gigs == null) {
    return error ? (
      <LoadFailed message={t('Couldn’t load your sub gigs')} onRetry={onRetry} />
    ) : (
      <SkeletonRows look="cards" lead="date" />
    );
  }
  const { open, closed } = sortDeputyGigs(gigs);
  const lead = open.find(subWaits);
  const mine = subClashes(gigs);
  if (open.length === 0 && closed.length === 0) {
    return <p data-tour="deputy-requests" className="bw-body-md text-muted-foreground py-6">{t('No requests right now. When a band asks you to play, it shows up here and you get a notification.')}</p>;
  }
  return (
    <div className="@container flex flex-col gap-6">
      {open.length > 0 && (
        <ul className="grid grid-cols-1 @min-[640px]:grid-cols-2 gap-3 items-start" aria-label={t('Upcoming')}>
          {open.map((g) => (
            <li key={g.id} className="min-w-0">
              <DeputyGigCard gig={g} onChanged={onChanged} lead={g === lead} mine={mine} />
            </li>
          ))}
        </ul>
      )}
      {closed.length > 0 && (
        <section className="flex flex-col gap-3" aria-label={t('Past and closed')}>
          <h2 className="bw-label-sm text-muted-foreground">{t('Past and closed')}</h2>
          <ul className="grid grid-cols-1 @min-[640px]:grid-cols-2 gap-3 items-start">
            {closed.map((g) => (
              <li key={g.id} className="min-w-0">
                <DeputyGigCard gig={g} onChanged={onChanged} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

/** The booked sub's setlist (253, audit 12-15 D-16): that gig only, nothing else of the band. */
function DeputySetlist({ songs, title }: { songs: DeputySetlistSong[]; title?: string }) {
  const t = useT();
  const many = new Set(songs.map((x) => x.set ?? 1)).size > 1;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="bw-label-md">{title ?? t('Setlist')}</h3>
      <ol className="flex flex-col gap-3" aria-label={title ?? t('Setlist')}>
        {songs.map((song, i) => {
          const n = song.set ?? 1;
          const head = many && (i === 0 || (songs[i - 1].set ?? 1) !== n);
          return (
            <React.Fragment key={`${i}-${song.title}`}>
              {head && <li className="bw-label-sm text-muted-foreground pt-1">{t('Set {n}', { n })}</li>}
              <li className="flex min-w-0">
                <SongWords title={song.title} artist={song.artist} songKey={song.key} own={keyLabel(song.own_key ?? undefined)} bpm={song.bpm} />
              </li>
            </React.Fragment>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * 285: a poll for the gig's rehearsal asks its booked subs too: tap the dates
 * you can make, send. Nothing shows when no poll is open or it can't be read.
 * A passed date is not offered; what was said of it stays in the answer.
 */
function SubPolls({ token }: { token: string }) {
  const t = useT();
  const [polls, setPolls] = React.useState<SubPoll[]>([]);
  React.useEffect(() => {
    let live = true;
    void listSubPolls(token).then(({ data }) => {
      if (live) setPolls(data.map((p) => ({ ...p, options: p.options.filter((o) => !isPollDatePassed({ proposed_date: o.date })) })).filter((p) => p.options.length > 0));
    });
    return () => {
      live = false;
    };
  }, [token]);
  if (polls.length === 0) return null;
  return (
    <>
      {polls.map((p) => (
        <SubPollCard key={p.poll_id} token={token} poll={p} t={t} />
      ))}
    </>
  );
}

function SubPollCard({ token, poll, t }: { token: string; poll: SubPoll; t: ReturnType<typeof useT> }) {
  const [picked, setPicked] = React.useState<string[]>(poll.my_option_ids);
  const [sent, setSent] = React.useState(poll.answered);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(false);
  const [kept, setKept] = React.useState(false);
  const requestId = `${token}:${poll.poll_id}`;
  React.useEffect(() => {
    void waitingAction('sub_dates', { requestId }).then((w) => {
      if (!w) return;
      setPicked(w.optionIds);
      setSent(true);
      setKept(true);
    });
  }, [requestId]);
  const toggle = (id: string) => {
    setSent(false);
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };
  const send = async () => {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      const out = await sendOrKeep('sub_dates', { requestId, token, pollId: poll.poll_id, optionIds: picked }, async () => {
        const { error: e } = await answerSubPoll(token, poll.poll_id, picked);
        if (e) throw e;
      });
      setKept('kept' in out);
      setSent(true);
    } catch {
      setError(true);
    }
    setBusy(false);
  };
  return (
    <section role="group" aria-label={t('When can you rehearse?')} className="flex flex-col gap-2">
      <h3 className="bw-label-md">{t('When can you rehearse?')}</h3>
      <div className="flex flex-col gap-2">
        {poll.options.map((o) => {
          const on = picked.includes(o.id);
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(o.id)}
              className={cn(
                'rounded-[16px] px-4 min-h-11 text-left bw-body-md cursor-pointer',
                on ? 'bg-foreground text-background' : 'bg-foreground/[0.06] text-foreground',
              )}
            >
              {[deputyGigDate(o.date, false), o.start ? clockRange(o.start, o.end) : ''].filter(Boolean).join(' · ')}
            </button>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="bw-body-sm text-destructive">
          {t('Something went wrong. Please try again in a moment.')}
        </p>
      )}
      {sent ? (
        <p role="status" className="bw-label-sm text-muted-foreground">{kept ? t('Saved on this device, sent when you’re back online.') : t('Sent')}</p>
      ) : (
        <PillButton size="sm" variant="primary" fullWidth={false} loading={busy} disabled={busy} onClick={() => void send()}>
          {t('Send my dates')}
        </PillButton>
      )}
    </section>
  );
}

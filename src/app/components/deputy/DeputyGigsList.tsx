import { LinkedText } from '@/app/components/ui/LinkedText';
import { watchSize } from '@/lib/watchSize';
import { TravelLine } from '@/app/components/travel/Travel';
import { placeToReach } from '@/lib/placeToReach';
import React from 'react';
import { createPortal } from 'react-dom';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { subForBandRows } from '@/lib/forBand';
import { subClashes, subWaits } from '@/lib/subHome';
import { spot, useSpotAsk } from '@/lib/spotlight';
import { ArrowRight, Calendar, CalendarPlus, Check, Clock, MapPin, Mic2, RefreshCw, Wallet } from '@/app/components/icons';
import { FactRow, FactRows } from '@/app/components/bw/FactRows';
import { InPageAction } from '@/app/components/bw/PageAction';
import { BesidePane } from '@/app/components/bw/BesidePane';
import { PaneHead } from '@/app/components/bw/PaneHead';
import { HubGroup, HubRow } from '@/app/components/band/hub/HubGroup';
import { useLeftOpen } from '@/app/nav/leftOpen';
import { useHubInFront, useHubWaits } from '@/lib/restingPane';
import { daysFromToday, relativeDays } from '@/app/components/duo/modes/shared';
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
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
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
import { knownSubPolls, readSubPolls, subDatesSent, useOpenPolls, useSubPolls, type OpenPolls } from './useOpenPolls';
import { useDeputyMemory, withGone, type DeputyMemory } from './deputyMemory';
import { answerSubPoll, getRehearsalExtras, type SubPoll } from '@/lib/services/rehearsalSubs';
import { subOver } from '@/lib/subOver';
import { instrumentText } from '@/lib/instruments';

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

/** A message typed and not sent: asked about before another row takes its place. */
const NoteGuard: React.FC<{ dirty: boolean; onDiscard: () => void }> = ({ dirty, onDiscard }) => useLeaveGuard({ dirty, onDiscard }).sheet;

/** How a request stands, in words. `waiting`: an answer still on this device. */
export function deputyStatus(gig: DeputyGig, waiting: DeputyAnswer | null | undefined, t: ReturnType<typeof useT>): { label: string; tone: StatusTone } {
  // An answer still on this device: it doesn't say it waits for one (walk 2-L1).
  if (waiting && !gig.closed && !gig.event_cancelled && gig.status !== 'cancelled') return { label: t('Not sent yet'), tone: 'wait' };
  if (gig.event_type === 'rehearsal') {
    return gig.event_cancelled
      ? { label: t('Rehearsal canceled'), tone: 'off' }
      : gig.status === 'cancelled'
        ? { label: t('Request withdrawn'), tone: 'off' }
        : gig.closed
          ? { label: t('Rehearsal over'), tone: 'off' }
          : gig.status === 'available'
            ? { label: t("You'll be there"), tone: 'yes' }
            : gig.status === 'unavailable'
              ? { label: t("You said you can't"), tone: 'no' }
              : { label: t('Waiting for your answer'), tone: 'wait' };
  }
  return gig.event_cancelled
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
}

/** Lit from Home, the frame is on the box's edge: room inside it, the words staying where they were. */
const LIT_ROOM = '-m-3 p-3 rounded-[24px]';

/** What a request is called. */
export const deputyGigTitle = (gig: DeputyGig, t: ReturnType<typeof useT>): string =>
  // Waiting for the first answer it is "Rehearsal", as on Home; answered or closed, by its own title.
  gig.event_type === 'rehearsal'
    ? (gig.status === 'available' || gig.status === 'maybe' || gig.status === 'unavailable' || gig.closed ? gig.event_title : null) || t('Rehearsal')
    : gig.event_title || t('Gig');

export const DeputyGigCard: React.FC<{
  gig: DeputyGig;
  onChanged: (gig: DeputyGig) => void;
  /** The one to answer now: its button is the page's lime. */
  lead?: boolean;
  /** The other gigs they said yes to as a sub, for an account with no band (the app's own dates otherwise). */
  mine?: readonly TakenDate[];
  /** Its day, name and band over it: on top of the list (a page has them in its head). */
  headed?: boolean;
  /** The page's bar, where the answers stand; without one they end these words, in reach at the bottom. */
  foot?: HTMLElement | null;
  /** A message typed and not sent, by request: kept while the card moves, and asked about before it goes. */
  drafts?: Map<string, string>;
  /** On a card over the list: where a poll read after it was drawn goes, so that nothing moves. */
  lateSlot?: HTMLElement | null;
}> = ({ gig, onChanged, lead = false, mine, headed = false, foot, drafts, lateSlot }) => {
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
  const [bookedBefore] = React.useState(() => gig.status === 'available');
  const ask = useSpotAsk('request');
  const pollAsked = ask && ask.id === gig.id && ask.parts?.some((p) => p.startsWith('poll:')) ? ask.at : 0;
  const [pollRead, setPollRead] = React.useState(0);
  React.useEffect(() => {
    if (!pollAsked) return;
    let live = true;
    void readSubPolls(gig.token).then(() => live && setPollRead(pollAsked));
    return () => {
      live = false;
    };
  }, [pollAsked, gig.token]);
  const songs = gig.setlist ?? extras?.songs ?? [];
  const saved = gig.reply_note ?? '';
  const [editing, setEditing] = React.useState(() => drafts?.has(gig.id) === true && gig.status !== 'pending');
  const [note, setNoteNow] = React.useState(() => drafts?.get(gig.id) ?? saved);
  const setNote = (v: string) => {
    setNoteNow(v);
    if (v === saved) drafts?.delete(gig.id);
    else drafts?.set(gig.id, v);
  };
  /** Back to what was sent. */
  const dropNote = () => {
    setNote(saved);
    setEditing(false);
  };
  /** The message field has focus (keyboard up): the answer bar stops sticking. */
  const [typing, setTyping] = React.useState(false);
  /** The bar sticks again a moment after the focus left: at once, it moved from under the finger on its way to it. */
  const unstick = React.useRef<number | undefined>(undefined);
  React.useEffect(() => () => window.clearTimeout(unstick.current), []);
  const [answersRef, tall] = useTall();
  /** On a low screen, and on the Duo as a laptop, the answers are one small row: they stay in reach and cover little. */
  const laptop = useLaptopPose();
  const low = laptop || window.innerHeight < 560;
  /** Out of the way of what it would cover: in the flow while typing, and on a screen too low for it. */
  const inFlow = typing || tall;
  const [busy, setBusy] = React.useState<DeputyAnswer | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const noteId = React.useId();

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
    // Left open until after the gig: it turns past, and nothing is sent.
    if (subOver(gig)) return onChanged({ ...gig, closed: true });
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
      drafts?.delete(gig.id);
      setKeptHere(a);
      return;
    }
    setKeptHere(null);
    drafts?.delete(gig.id);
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

  const status = deputyStatus(gig, waiting, t);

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

  const often = () => {
    if (!gig.repeats) return null;
    const n = gig.repeats.every > 1 ? gig.repeats.every : 1;
    const words = gig.repeats.freq === 'monthly'
      ? (n > 1 ? t('Every {n} months', { n }) : t('Every month'))
      : n > 1 ? t('Every {n} weeks', { n }) : t('Every week');
    return gig.repeats.until ? t('{repeats} until {day}', { repeats: words, day: deputyGigDate(gig.repeats.until) }) : words;
  };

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
        role: instrumentText(gig.role) || gig.role,
      }
    : null;
  const oneOff = feedUrl(gig.gig_calendar_token, 'gig');
  const subscription = feedUrl(gig.calendar_token, 'feed');

  const changedBox = (
    changed && !gig.closed && !waiting && (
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
      )
  );
  const dayCard = (
    onDay && (
        <GigDayCard
          bare
          date={gig.event_date ?? undefined}
          times={dayTimes}
          formatTime={(v) => clockLabel(v)}
          venue={place ? { name: gig.venue_name || address || gig.venue_city || '', address: [gig.venue_name ? address : null, gig.venue_name || address ? gig.venue_city : null].filter(Boolean).join(', ') || undefined } : null}
          onDirections={openMaps}
        />
      )
  );
  const bandSection = (
    !gig.closed && (gig.status === 'available' || gig.status === 'maybe') && (bandRows.length > 0 || gig.notes?.trim()) && (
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
      )
  );
  const said = (
    <>
      {gig.reply_note && !showAnswers && <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">“<LinkedText text={gig.reply_note} />”</p>}

      {!showAnswers && problem}

      {waiting && !editing && !gig.closed && (
        <p role="status" className="bw-label-md">
          {`“${answerWords[waiting]}” · ${t('Saved on this device, sent when you’re back online.')}`}
        </p>
      )}

    </>
  );
  const noteField = (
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
  );
  const below = (
    <>
      {rehearsal
        ? !gig.closed && songs.length > 0 && <DeputySetlist songs={songs} title={t('Songs')} />
        : confirmed && !!gig.setlist?.length && <DeputySetlist songs={gig.setlist} />}

      {!rehearsal && confirmed && <SubPolls gig={gig} quiet={lead && changed} late={headed && bookedBefore ? lateSlot : undefined} />}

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
              variant="outline"
              fullWidth={false}
              onClick={() => void openExternal(googleCalendarUrl(calendarGig, GIG_LABELS[getLocale()] ?? GIG_LABELS.en))}
            >
              {t('Google Calendar')}
            </PillButton>
          )}
          {subscription && (
            <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => void openExternal(opensWebcal() ? webcalUrl(subscription) : googleSubscribeUrl(subscription))}>
              {t('Subscribe to my gigs')}
            </PillButton>
          )}
        </div>
      )}
    </>
  );
  const cancel = editing && (
    <button type="button" className="bw-label-sm underline underline-offset-2 min-h-11 self-start" onClick={dropNote}>
      {t('Cancel')}
    </button>
  );
  const change = !gig.closed && (
    <button
      type="button"
      className="bw-label-sm underline underline-offset-2 min-h-11 self-start"
      onClick={() => {
        setNote(gig.reply_note ?? '');
        setEditing(true);
      }}
    >
      {t('Change your answer')}
    </button>
  );

  // The times, the place, what is played and paid: one row each.
  const times = onDay
    ? []
    : [
        gig.start_time ? <span key="t">{clockRange(gig.start_time, gig.end_time)}</span> : null,
        gig.load_in_time ? <span key="l">{t('Load-in')} <span>{clockLabel(gig.load_in_time)}</span></span> : null,
        gig.soundcheck_time ? <span key="s">{t('Soundcheck')} <span>{clockLabel(gig.soundcheck_time)}</span></span> : null,
      ].filter(Boolean);
  const where = onDay ? '' : [gig.venue_name, gig.venue_city].filter(Boolean).join(', ');
  const shownStreet = onDay ? null : address;
  const repeats = often();
  const toReach = placeToReach({ venue: gig.venue_name, address: gig.venue_address, city: gig.venue_city });
  const hint = !answered && !rehearsal && <p className="bw-body-md text-center text-balance text-muted-foreground">{t('The first sub to say yes gets the gig.')}</p>;
  const size = low ? 'md' : 'main';
  const yes = (
    <PillButton size={size} fullWidth={!low} className={low ? 'flex-[2_1_8rem]' : undefined} icon={<Check />} loading={busy === 'available'} disabled={!!busy} onClick={() => void reply('available')}>
      {t("I'm in")}
    </PillButton>
  );
  const others = (
    <>
      {!rehearsal && (
        <PillButton size={size} variant="outline" fullWidth={false} className={low ? 'flex-[1_1_6rem]' : 'flex-[1_1_0] min-w-[8rem]'} loading={busy === 'maybe'} disabled={!!busy} onClick={() => void reply('maybe')}>
          {t('Not sure yet')}
        </PillButton>
      )}
      <PillButton size={size} variant="outline" fullWidth={false} className={low ? 'flex-[1_1_6rem]' : 'flex-[1_1_0] min-w-[8rem]'} loading={busy === 'unavailable'} disabled={!!busy} onClick={() => void reply('unavailable')}>
        {t("I can't")}
      </PillButton>
    </>
  );
  const answers = showAnswers && (
    <div
      data-deputy-answers
      data-tour="deputy-requests"
      ref={answersRef}
      className={cn('w-full flex flex-col gap-2', foot === undefined && !inFlow && 'sticky z-[1] bg-background pt-2')}
      style={foot === undefined && !inFlow ? { bottom: 'var(--bw-hub-pinned-clear, 0px)', paddingBottom: 'calc(var(--safe-bottom, 0px) + 8px)' } : undefined}
    >
      {!low && hint}
      {problem}
      {low ? (
        <div className="flex flex-wrap gap-2">
          {yes}
          {others}
        </div>
      ) : (
        <>
          {yes}
          <div className="flex flex-wrap gap-2">{others}</div>
        </>
      )}
    </div>
  );
  return (
    // A notification about its poll: the card isn't lit in the poll's place while that is read.
    <article {...(pollAsked > pollRead ? {} : spot('request', gig.id))} aria-label={`${gig.event_title || t('Gig')} · ${gig.band_name}`} className={cn('flex flex-col gap-6 min-w-0', LIT_ROOM)}>
      {headed && (
        <div className="flex flex-wrap items-start gap-3 min-w-0">
          {gig.event_date && <div className="shrink-0"><BigDate date={gig.event_date} size={56} plain /></div>}
          <div className="flex-1 min-w-[12rem] flex flex-col gap-1">
            <h2 className="bw-h2 [overflow-wrap:anywhere]">{deputyGigTitle(gig, t)}</h2>
            <p className="bw-label-sm text-muted-foreground">{deputyGigFacts(gig)}</p>
          </div>
        </div>
      )}
      {changedBox}
      {/* Still to answer for the first time: the list says it. */}
      {(gig.status !== 'pending' || waiting || gig.closed || gig.event_cancelled) && (
        <p className="flex items-center gap-2 bw-label-sm" role="status">
          <StatusDot tone={status.tone} />
          {status.label}
        </p>
      )}
      {rehearsal && forTitle && <p className="bw-body-md">{t('For {gig}', { gig: forTitle })}</p>}
      {dayCard}
      {(times.length > 0 || repeats || where || shownStreet || gig.role || (gig.fee != null && !rehearsal)) && (
        <FactRows>
          {times.length > 0 && <FactRow icon={<Clock />} label={t('When')} value={times.flatMap((x, i) => (i ? [' · ', x] : [x]))} />}
          {repeats && <FactRow icon={<RefreshCw />} label={t('Repeats')} value={repeats} />}
          {(where || shownStreet) && (
            <FactRow
              icon={<MapPin />}
              label={t('Where')}
              value={
                <>
                  {where}
                  {shownStreet && <span className="block bw-body-md font-normal">{shownStreet}</span>}
                </>
              }
              trailing={!rehearsal && showAnswers && <TravelLine to={toReach} className="!self-center px-4 rounded-full border-[1.5px] border-foreground [&_span]:no-underline" />}
            />
          )}
          {gig.role && <FactRow icon={<Mic2 />} label={t('You play')} value={instrumentText(gig.role)} />}
          {gig.fee != null && !rehearsal && <FactRow icon={<Wallet />} label={t('Fee offered')} value={money(gig.fee, gig.currency)} />}
        </FactRows>
      )}
      {bandSection}
      {said}
      {showAnswers && (
        <>
          {!rehearsal && !where && !shownStreet && <TravelLine to={toReach} />}
          <AlsoOn eventId={`sub-${gig.id}`} date={gig.event_date} bandName={gig.band_name} among={mine} />
          {(gig.new_date || gig.new_time) && !answered && (
            <p className="bw-body-md">{gig.new_date ? t('This is a new date. Can you make this one?') : t('The time changed. Can you still make it?')}</p>
          )}
          {noteField}
          {cancel}
          {low && hint}
        </>
      )}
      {!showAnswers && change}
      {below}
      {/* With the keyboard up, or where they would take a third of the screen, they end the words instead of standing over them. */}
      {foot === undefined || inFlow ? answers : <InPageAction slot={foot}>{answers}</InPageAction>}
      <NoteGuard dirty={showAnswers && note.trim() !== saved.trim()} onDiscard={dropNote} />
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

/** The band and how far off the day is. */
export const deputyGigFacts = (gig: DeputyGig) =>
  [gig.band_name, gig.closed ? null : relativeDays(daysFromToday(gig.event_date))].filter(Boolean).join(' · ');

/**
 * What opens first, on one column and on two: a request waiting for an answer, then one that changed, then a
 * booked gig whose rehearsal date poll still waits (`polls`).
 */
export function leadDeputyGig(gigs: DeputyGig[], polls?: ReadonlySet<string> | null): DeputyGig | undefined {
  const { open } = sortDeputyGigs(gigs);
  return open.find((g) => subWaits(g) === 'answer') ?? open.find(subWaits) ?? open.find((g) => polls?.has(g.id));
}

/** The rows, in the order they are read: what waits for an answer first, what is over last. */
export function groupDeputyGigs(gigs: DeputyGig[], polls?: ReadonlySet<string> | null) {
  const { open, closed } = sortDeputyGigs(gigs);
  const waiting = open.filter((g) => subWaits(g) === 'answer');
  const rank = (g: DeputyGig) => (subWaits(g) === 'confirm' ? 0 : polls?.has(g.id) ? 1 : 2);
  const booked = open.filter((g) => !waiting.includes(g) && g.status === 'available').sort((a, b) => rank(a) - rank(b));
  const other = open.filter((g) => !waiting.includes(g) && !booked.includes(g));
  return { waiting, booked, other, closed };
}

const Asks: React.FC<{ words: string; held?: boolean }> = ({ words, held }) => (
  <span className={cn('flex items-center gap-2', held && 'invisible')} aria-hidden={held || undefined}>
    <span aria-hidden className="w-2 h-2 rounded-full shrink-0 bg-destructive-solid" />
    {words}
  </span>
);

/** The requests as rows, grouped by how they stand. */
export const DeputyGigRows: React.FC<{
  groups: ReturnType<typeof groupDeputyGigs>;
  onPick: (id: string) => void;
  /** The one beside the list. */
  lit?: string;
  /** The booked gigs' rehearsal date polls. */
  polls?: OpenPolls | null;
}> = ({ groups, onPick, lit, polls }) => {
  const t = useT();
  const group = (title: string, list: DeputyGig[], said = false) =>
    list.length > 0 && (
      <HubGroup title={title}>
        {list.map((g) => (
          <HubRow
            key={g.id}
            icon={<Calendar />}
            title={deputyGigTitle(g, t)}
            line={
              <>
                {[deputyGigDate(g.event_date, false), g.band_name, g.waiting ? t('Not sent yet') : said ? deputyStatus(g, null, t).label : null].filter(Boolean).join(' · ')}
                {!g.waiting && subWaits(g) === 'confirm' && <Asks words={t('Something changed')} />}
                {/* Read late: its line was held, so the rows under it don't move. */}
                {(polls?.open.has(g.id) || polls?.late.has(g.id)) && <Asks words={t('When can you rehearse?')} held={!polls.open.has(g.id)} />}
              </>
            }
            open={lit === g.id}
            onClick={() => onPick(g.id)}
          />
        ))}
      </HubGroup>
    );
  return (
    <div className="flex flex-col gap-8 empty:hidden">
      {group(t('Waiting for your answer'), groups.waiting)}
      {group(t('Booked'), groups.booked)}
      {group(t('Other answers'), groups.other, true)}
      {group(t('Past and closed'), groups.closed, true)}
    </div>
  );
};

/** The page of one request: beside the list, or over it (`onClose`). */
export const DeputyGigPage: React.FC<{
  gig: DeputyGig;
  onChanged: (gig: DeputyGig) => void;
  mine: readonly TakenDate[];
  drafts: Map<string, string>;
  onClose?: () => void;
  waits?: boolean;
}> = ({ gig, onChanged, mine, drafts, onClose, waits }) => {
  const t = useT();
  const [foot, setFoot] = React.useState<HTMLElement | null>(null);
  const title = deputyGigTitle(gig, t);
  return (
    <BesidePane
      label={title}
      head={<PaneHead title={title} facts={deputyGigFacts(gig)} leading={gig.event_date ? <BigDate date={gig.event_date} size={56} plain /> : undefined} stacks={!!gig.event_date} collapses />}
      foot={setFoot}
      testId="deputy-pane"
      onClose={onClose}
      waits={waits}
    >
      <DeputyGigCard gig={gig} onChanged={onChanged} lead={!!subWaits(gig)} mine={mine} foot={foot} drafts={drafts} />
    </BesidePane>
  );
};

/** The requests on one column: what is for now stands whole on top, the others are rows that open their page. */
export const DeputyGigsList: React.FC<{
  gigs: DeputyGig[] | null;
  onChanged: (gig: DeputyGig) => void;
  error?: boolean;
  onRetry?: () => void;
  /** The page open, held by who draws the list (the shell dims behind it). */
  pick?: [string | null, (id: string | null) => void];
  /** Held by who draws the list, so that it outlives it (another layout). */
  memory?: DeputyMemory;
}> = ({ gigs, onChanged, error, onRetry, pick, memory: given }) => {
  const t = useT();
  const own = React.useState<string | null>(null);
  const [picked, setPicked] = pick ?? own;
  const inFront = useHubInFront();
  const waits = useHubWaits('deputy');
  const ownMemory = useDeputyMemory();
  const memory = given ?? ownMemory;
  useLeftOpen('deputy', 'picked', picked, setPicked, { ready: !!gigs, inList: true });
  const polls = useOpenPolls(gigs);
  const [lateSlot, setLateSlot] = React.useState<HTMLDivElement | null>(null);
  // Chosen as the list first shows, and then held: only opening another lets go of it.
  if (picked && !memory.top?.includes(picked)) memory.opened = true;
  else if (memory.opened) {
    memory.opened = false;
    memory.top = null;
  }
  const all = gigs ? withGone(gigs, memory, [...(memory.top ?? []), picked]) : [];
  if (polls && all.length > 0 && !memory.top) {
    // Tonight's gig, and the first request waiting: both without a tap.
    const open = sortDeputyGigs(all).open;
    const first = leadDeputyGig(all, polls.first);
    memory.top = [...open.filter(playsToday), ...(first && !playsToday(first) ? [first] : [])].map((g) => g.id);
    withGone(all, memory, memory.top);
    if (picked && memory.top.includes(picked)) memory.opened = false;
  }
  const whole = (memory.top ?? []).flatMap((id) => all.find((g) => g.id === id) ?? []);
  const lead = whole.find(subWaits) ?? whole[0];
  // The request a notification is about: on top already, or its own page (one Back, never two cards of it).
  const ask = useSpotAsk('request');
  const asked = polls && ask?.id && gigs?.some((g) => g.id === ask.id) ? ask : null;
  // Standing on top already, it has no page too: one card of each request, with one message.
  const onTop = !!picked && whole.some((g) => g.id === picked);
  React.useEffect(() => {
    if (onTop) setPicked(null);
  }, [onTop]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    if (asked?.id && whole.some((g) => g.id === asked.id)) {
      // What is on top stays as chosen: it is there to be lit.
      memory.opened = false;
      setPicked(null);
    } else if (asked?.id) setPicked(asked.id);
    // Once for each tap on a notification, when its request is in the list.
  }, [asked?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  if (gigs == null || (all.length > 0 && !polls)) {
    return error && gigs == null ? (
      <LoadFailed message={t('Couldn’t load your sub gigs')} onRetry={onRetry} />
    ) : (
      <SkeletonRows lead="date" />
    );
  }
  if (all.length === 0) {
    return <p data-tour="deputy-requests" className="bw-body-md text-muted-foreground py-6">{t('No requests right now. When a band asks you to play, it shows up here and you get a notification.')}</p>;
  }
  const mine = subClashes(all);
  const current = inFront || onTop ? undefined : all.find((g) => g.id === picked);
  return (
    <div className="flex flex-col gap-8">
      {whole.map((g) => (
        <DeputyGigCard key={g.id} gig={g} onChanged={onChanged} lead={g === lead} mine={mine} drafts={memory.drafts} lateSlot={lateSlot} headed />
      ))}
      <DeputyGigRows groups={groupDeputyGigs(all.filter((g) => !whole.includes(g)), polls?.first)} polls={polls} onPick={setPicked} />
      {/* A poll of a card above, read after it was drawn: under everything, where it moves nothing. */}
      <div ref={setLateSlot} className="flex flex-col gap-6 empty:hidden" />
      {current && <DeputyGigPage key={current.id} gig={current} onChanged={onChanged} mine={mine} drafts={memory.drafts} onClose={() => setPicked(null)} waits={waits} />}
    </div>
  );
};

/** The booked sub's setlist (253, audit 12-15 D-16): that gig only, nothing else of the band. */
function DeputySetlist({ songs, title }: { songs: DeputySetlistSong[]; title?: string }) {
  const t = useT();
  const many = new Set(songs.map((x) => x.set ?? 1)).size > 1;
  /** A set's number, the Spares aside. */
  const nth = (n: number) => 1 + new Set(songs.filter((x) => !x.spare && (x.set ?? 1) < n).map((x) => x.set ?? 1)).size;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="bw-label-md">{title ?? t('Setlist')}</h3>
      <ol className="flex flex-col gap-3" aria-label={title ?? t('Setlist')}>
        {songs.map((song, i) => {
          const n = song.set ?? 1;
          // One set has a head only when it has a name; the Spares are always said (366).
          const said = song.spare ? t('Spares') : song.set_name || (many ? t('Set {n}', { n: nth(n) }) : '');
          const head = !!said && (i === 0 || (songs[i - 1].set ?? 1) !== n);
          return (
            <React.Fragment key={`${i}-${song.title}`}>
              {head && <li className="bw-label-sm text-muted-foreground pt-1">{said}</li>}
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
function SubPolls({ gig, quiet, late }: { gig: DeputyGig; /** Another button of the card is the lime one. */ quiet?: boolean; /** Where one read after the card was drawn goes; undefined: under the card's buttons. */ late: HTMLElement | null | undefined }) {
  const t = useT();
  const token = gig.token;
  const polls = useSubPolls(token) ?? [];
  const [atFirst] = React.useState(() => new Set((knownSubPolls(token) ?? []).map((p) => p.poll_id)));
  React.useEffect(() => {
    void readSubPolls(token);
  }, [token]);
  const cards = (list: SubPoll[]) => list.map((p) => <SubPollCard key={p.poll_id} token={token} poll={p} t={t} quiet={quiet} spotId={gig.id} />);
  const first = polls.filter((p) => atFirst.has(p.poll_id));
  const after = polls.filter((p) => !atFirst.has(p.poll_id));
  return (
    <>
      {first.length > 0 && <div className="flex flex-col gap-6">{cards(first)}</div>}
      {after.length > 0 &&
        (late === undefined ? (
          <div className="order-last flex flex-col gap-6">{cards(after)}</div>
        ) : (
          late &&
          createPortal(
            <div className="flex flex-col gap-3" data-testid="late-poll">
              {/* Under everything: it says whose it is. */}
              <div>
                <h3 className="bw-h3 [overflow-wrap:anywhere]">{deputyGigTitle(gig, t)}</h3>
                <p className="bw-label-sm text-muted-foreground [overflow-wrap:anywhere]">{[deputyGigDate(gig.event_date, false), gig.band_name].filter(Boolean).join(' · ')}</p>
              </div>
              {cards(after)}
            </div>,
            late,
          )
        ))}
    </>
  );
}

function SubPollCard({ token, poll, t, quiet, spotId }: { token: string; poll: SubPoll; t: ReturnType<typeof useT>; quiet?: boolean; spotId: string }) {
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
      subDatesSent(token, poll.poll_id, picked, !('kept' in out));
    } catch {
      setError(true);
    }
    setBusy(false);
  };
  return (
    <section {...spot('request', spotId, `poll:${poll.poll_id}`)} role="group" aria-label={t('When can you rehearse?')} className={cn('flex flex-col gap-2', LIT_ROOM)}>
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
        <PillButton size="sm" variant={quiet ? 'outline' : 'primary'} fullWidth={false} loading={busy} disabled={busy} onClick={() => void send()}>
          {t('Send my dates')}
        </PillButton>
      )}
    </section>
  );
}

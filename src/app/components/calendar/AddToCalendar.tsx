import React from 'react';
import { Capacitor } from '@capacitor/core';
import { CalendarPlus } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { OptionsSheet, type SheetAction } from '@/app/components/bw/Sheets';
import { cn } from '@/app/components/ui/utils';
import { getLocale, useT } from '@/lib/i18n';
import { GIG_LABELS, calendarFile, gigEvent, googleCalendarUrl, type DeputyGig } from '@/lib/deputyCalendar';
import { downloadBlobOnWeb, openExternal, shareFile } from '@/lib/nativeFiles';
import {
  eventCalendarLinksMissing,
  memberEventCalendarUrl,
  myEventCalendarToken,
  useCalendarLinkReview,
  useEventCalendarToken,
} from '@/lib/memberCalendar';
import { CalendarLinkNotice } from './CalendarLinkNotice';

export interface CalendarEventInfo {
  eventId: string;
  title: string;
  bandName?: string | null;
  rehearsal?: boolean;
  /** YYYY-MM-DD */
  date: string;
  loadIn?: string | null;
  soundcheck?: string | null;
  start?: string | null;
  end?: string | null;
  venue?: string | null;
  city?: string | null;
  address?: string | null;
}

/**
 * "Add to calendar" for one event: the .ics file from member-calendar (Apple
 * Calendar on iPhone / iPad / Mac, Outlook) and Google Calendar. Logistics
 * only, never fees. Settings → Calendar sync keeps every event in sync.
 *
 * The file link carries a token bound to this event and this date (182),
 * never the account's feed token: forwarding the link shares this event
 * only. One date of a repeating rehearsal comes alone, not the series.
 */
export function useAddToCalendar(event: CalendarEventInfo) {
  const t = useT();
  // Opening the event only reads its link; the first tap makes it (Claude
  // review of #285, round 5: an open writes nothing on the server).
  // The file is only ever the hook's current link: a link made on a tap
  // comes back through the hook, and "Make a new link" ends it there (Codex
  // review #285 round 5).
  const { token, loading, legacy } = useEventCalendarToken(event.eventId, event.date);
  const file = token ? memberEventCalendarUrl(token) : null;
  const labels = GIG_LABELS[getLocale()] ?? GIG_LABELS.en;
  const gig: DeputyGig = {
    title: event.title || (event.rehearsal ? t('Rehearsal') : t('Gig')),
    bandName: event.bandName ?? '',
    kind: event.rehearsal ? 'rehearsal' : 'gig',
    date: event.date,
    loadIn: event.loadIn,
    soundcheck: event.soundcheck,
    start: event.start,
    end: event.end,
    venue: event.venue,
    city: event.city,
    address: event.address,
  };
  // A database without 182 (PGRST202: the functions are not deployed yet;
  // Claude review #285 r5 M4, Codex B2): this event's .ics, made here and
  // handed to the system. No link, so no token: the account's feed token
  // never goes into a one-event link. It doesn't follow later changes.
  const handOver = async (): Promise<string | null> => {
    const ics = calendarFile(
      [gigEvent(gig, labels, `event-${event.eventId}-${event.date.replace(/-/g, '')}`)],
      undefined,
      'Member',
    );
    const blob = new Blob([ics], { type: 'text/calendar' });
    try {
      // The web: a plain download. Found missing only after the tap's await,
      // the tap no longer counts as a user action and Web Share would refuse
      // (Claude review #285 r7). The app: the system share sheet.
      if (Capacitor.isNativePlatform()) await shareFile(blob, 'bandwith-event.ics', { title: gig.title });
      else downloadBlobOnWeb(blob, 'bandwith-event.ics');
      return null;
    } catch {
      return t("Couldn't make the calendar file. Try again.");
    }
  };

  /** The file, opened by the device's calendar. Null, or the words that say what went wrong (Claude r7). */
  const add = async (): Promise<string | null> => {
    if (file) {
      void openExternal(file);
      return null;
    }
    if (legacy) return handOver();
    // On the web the window opens in the tap (a window opened after an await
    // is a blocked pop-up); the app hands the link to the system afterwards.
    const w = Capacitor.isNativePlatform() ? null : window.open('', '_blank');
    const next = await myEventCalendarToken(event.eventId, event.date, { create: true }).catch(() => null);
    const url = next ? memberEventCalendarUrl(next) : null;
    if (!url) {
      w?.close();
      return eventCalendarLinksMissing() ? handOver() : t('Could not create the link.');
    }
    if (w) {
      try {
        w.opener = null;
      } catch {
        /* cross-origin */
      }
      w.location.href = url;
    } else void openExternal(url);
    return null;
  };
  return { add, addGoogle: () => void openExternal(googleCalendarUrl(gig, labels)), ready: !!file || !loading };
}

/** The two choices as buttons. `named`: under a title that already says "Add to calendar". */
export const AddToCalendar: React.FC<{ event: CalendarEventInfo; named?: boolean; className?: string }> = ({ event, named, className }) => {
  const t = useT();
  const { add, addGoogle, ready } = useAddToCalendar(event);
  const [failed, setFailed] = React.useState<string | null>(null);
  const [making, setMaking] = React.useState(false);
  const tap = async () => {
    setFailed(null);
    setMaking(true);
    const why = await add();
    setMaking(false);
    setFailed(why);
  };
  return (
    <div className={cn('flex flex-col gap-3 min-w-0', className)} data-testid="add-to-calendar">
      <CalendarLinkNotice />
      <div className="flex flex-wrap gap-2">
        <PillButton size="sm" variant="outline" fullWidth={false} disabled={!ready} loading={making} icon={<CalendarPlus className="w-4 h-4" aria-hidden />} onClick={() => void tap()}>
          {named ? t("This device's calendar") : t('Add to calendar')}
        </PillButton>
        <PillButton size="sm" variant="ghost" fullWidth={false} onClick={addGoogle}>
          {t('Google Calendar')}
        </PillButton>
      </div>
      {failed && (
        <p role="alert" className="bw-body-sm text-destructive">
          {failed}
        </p>
      )}
    </div>
  );
};

type OptionsProps = React.ComponentProps<typeof OptionsSheet>;

/**
 * An event's Options with the calendar's two choices in it (walk C11: the row opened a second sheet with the same
 * words). They take the place of the row `calendar`, which stays, and opens its sheet, only while an old link is
 * still to check (`CalendarLinkNotice`). Mounted when Options opens: until then nothing is read.
 */
export const OptionsWithCalendar: React.FC<OptionsProps & { event: CalendarEventInfo }> = ({ event, actions, ...sheet }) => {
  const t = useT();
  const { add, addGoogle, ready } = useAddToCalendar(event);
  const toCheck = useCalendarLinkReview();
  const rows = toCheck
    ? actions
    : actions.flatMap((a): SheetAction[] =>
        a.key !== 'calendar'
          ? [a]
          : [
              { key: 'calendar', label: t("Add to this device's calendar"), icon: <CalendarPlus />, disabled: !ready, onSelect: () => {}, work: add },
              { key: 'calendar-google', label: t('Add to Google Calendar'), icon: <CalendarPlus />, onSelect: addGoogle },
            ],
      );
  return <OptionsSheet {...sheet} actions={rows} />;
};

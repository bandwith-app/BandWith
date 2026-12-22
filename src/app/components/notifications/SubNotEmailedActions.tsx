import React from 'react';
import { PillButton } from '@/app/components/bw/Form';
import { TellSubButtons } from '@/app/components/band/TellSubButtons';
import { deputyUpdateText, deputyWithdrawnText } from '@/lib/services/deputies';
import { intlLocale, useT } from '@/lib/i18n';

/**
 * Security review of #736, M2: our email to a sub was queued and never went.
 * The admin's notice (292: 'system' + data.kind 'sub_not_emailed') opens the
 * message ready for that sub.
 */
// 'system' only (L4): a member can write an event_update to an admin, never this.
export const isSubNotEmailed = (n: { type?: string | null; data?: Record<string, unknown> }): boolean =>
  n.type === 'system' && n.data?.kind === 'sub_not_emailed';

interface Gig {
  title?: string | null;
  date?: string | null;
  venue?: string | null;
  rehearsals?: boolean;
}

export const SubNotEmailedActions: React.FC<{
  notification: { data?: Record<string, unknown> };
  onLater: () => void;
  laterLabel: string;
}> = ({ notification, onLater, laterLabel }) => {
  const t = useT();
  const d = notification.data ?? {};
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const name = str(d.deputy_name);
  const band = str(d.band_name);
  const dayLabel = (v: unknown) =>
    /^\d{4}-\d{2}-\d{2}/.test(str(v))
      ? new Date(`${str(v).slice(0, 10)}T00:00:00`).toLocaleDateString(intlLocale(), { weekday: 'short', month: 'short', day: 'numeric' })
      : t('Date to be confirmed');
  const listed = Array.isArray(d.gigs) && d.gigs.length > 0 ? (d.gigs as Gig[]) : [{ title: str(d.event_title), date: str(d.event_date), venue: str(d.venue) }];
  const gigs = listed.map((g) => ({ title: g.title || t('Gig'), dateLabel: dayLabel(g.date), venue: g.venue ?? null, rehearsals: g.rehearsals === true }));
  const event = gigs[0].title;
  const kind = str(d.email_kind);
  const off = kind === 'cancelled' || kind === 'withdrawn';
  // A rehearsal for the gig (291): invited, a date off or a poll. The notice does not say which.
  const rehearsal = kind === 'rehearsal';
  const subject = rehearsal
    ? t('{band}: rehearsals for {gig}', { band, gig: event })
    : off
    ? t('{band}: {event} is off', { band, event })
    : kind === 'changed'
      ? t('{band}: {event} has changed', { band, event })
      : `${band}: ${event}`;
  const text = rehearsal
    ? t('Hi {name}, it\'s {band}: there is news about our rehearsals for "{event}". Write back and I\'ll send you the details.', { name: name.split(' ')[0], band, event })
    : off
    ? deputyWithdrawnText({ deputyName: name, bandName: band, gigs })
    : kind === 'changed'
      ? gigs.map((g) => deputyUpdateText({ deputyName: name, bandName: band, eventTitle: g.title, dateLabel: g.dateLabel, venue: g.venue, role: str(d.role) || null })).join('\n\n')
      : t('Hi {name}, it\'s {band}: a reminder about "{event}" ({date}).', { name: name.split(' ')[0], band, event, date: gigs[0].dateLabel });

  return (
    <div className="flex flex-col gap-3">
      <TellSubButtons name={name} phone={str(d.phone) || null} email={str(d.email) || null} subject={subject} text={text} tone="page" />
      <PillButton variant="outline" onClick={onLater}>
        {laterLabel}
      </PillButton>
    </div>
  );
};

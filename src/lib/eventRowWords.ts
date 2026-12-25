/** The words for an event's own fields changed on both sides (eventRowChange.ts): what it is, and each version. */
import { clockRange, clockLabel } from '@/lib/clock';
import { parseLocalDate } from '@/lib/dates';
import { intlLocale } from '@/lib/i18n';
import { readSeriesEnd } from '@/lib/seriesEnds';
import { recurrenceOf, type EditableEvent } from '@/lib/eventOverviewEdit';
import type { EventRow, RowClash } from '@/lib/eventRowChange';
import { notNeededWords } from '@/lib/readiness';

type T = (key: string, vars?: Record<string, string | number>) => string;

const LABELS: Record<string, string> = {
  when: 'Date & time',
  place: 'Venue & location',
  repeat: 'Recurrence',
  title: 'Title',
  event_type: 'Event type',
  load_in_time: 'Load-in',
  soundcheck_time: 'Soundcheck',
  indoor_outdoor: 'Setting',
  notes: 'Notes',
  estimated_guests: 'Estimated guests',
  performance_minutes: 'Performance duration',
  dress_code: 'Dress code',
  client_name: 'Client name',
  client_phone: 'Client phone',
  client_email: 'Client email',
  fee: 'Fee',
  not_needed: 'Not needed',
  venue_city: 'City',
};
const TYPES: Record<string, string> = {
  wedding: 'Wedding', corporate: 'Corporate', private: 'Private party', festival: 'Festival', club: 'Club', pub: 'Pub', other: 'Other',
};
const REPEATS = { once: 'One time', weekly: 'Weekly', biweekly: 'Biweekly', monthly: 'Monthly' } as const;

export const unitLabel = (unit: string, t: T): string =>
  unit === 'series' ? `${t(LABELS.when)} · ${t(LABELS.repeat)}` : t(LABELS[unit] ?? 'Details');

/** What a clash is about. A series opened on a later date shows its first one: said so. */
export const clashLabel = ({ unit, series }: RowClash, t: T): string =>
  !series ? unitLabel(unit, t) : unit === 'series' ? `${t('First date & time')} · ${t(LABELS.repeat)}` : t('First date & time');

const day = (v: unknown): string => {
  const d = v ? parseLocalDate(String(v).slice(0, 10)) : null;
  return d && !isNaN(d.getTime()) ? d.toLocaleDateString(intlLocale(), { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : '';
};

function repeat(row: EventRow, t: T): string {
  const rule = row.recurrence_rule as EditableEvent['recurrence_rule'];
  const how = recurrenceOf(!!row.is_recurring, rule);
  if (how === 'once') return t(REPEATS.once);
  const end = readSeriesEnd(rule as Parameters<typeof readSeriesEnd>[0]);
  const until = end.mode === 'on' ? `${t('Ends')} ${day(end.until)}` : end.mode === 'after' ? `${end.times} ${t('times')}` : '';
  return [t(REPEATS[how]), until].filter(Boolean).join(' · ');
}

/** One version, in words. */
export function unitText(unit: string, row: EventRow, t: T): string {
  const plain = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
  const words = ((): string => {
    switch (unit) {
      case 'when':
        return [day(row.event_date), clockRange(plain(row.start_time), plain(row.end_time)) || t('Time TBD')].filter(Boolean).join(' · ');
      case 'repeat':
        return repeat(row, t);
      case 'series':
        return `${unitText('when', row, t)} · ${repeat(row, t)}`;
      case 'place': {
        // The full address ends with the city already.
        const address = plain(row.venue_address);
        const city = plain(row.venue_city);
        return [plain(row.venue_name), address, address.toLowerCase().includes(city.toLowerCase()) ? '' : city].filter(Boolean).join(', ');
      }
      case 'load_in_time':
      case 'soundcheck_time':
        return clockLabel(plain(row[unit]));
      case 'indoor_outdoor':
        return row[unit] === 'indoor' ? t('Indoor') : row[unit] === 'outdoor' ? t('Outdoor') : plain(row[unit]);
      case 'event_type':
        return TYPES[plain(row[unit]).toLowerCase()] ? t(TYPES[plain(row[unit]).toLowerCase()]) : plain(row[unit]);
      case 'performance_minutes':
        return plain(row[unit]) ? `${plain(row[unit])} min` : '';
      case 'not_needed':
        return notNeededWords(row[unit], t);
      default:
        return plain(row[unit]);
    }
  })();
  return words || t('Empty');
}

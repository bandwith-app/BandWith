/**
 * The Edit page's (and the New gig / New rehearsal page's) values as the event's
 * own fields. Pure: an edit builds it twice, from the form as it opened and as it
 * is, and writes only what differs (eventRowChange.ts, second audit E1).
 */
import { t } from '@/lib/i18n';
import { forBandNewRow } from '@/lib/forBand';
import { addressWithoutCity } from '@/lib/eventAddress';
import { occurrenceStart, type EditableEvent } from '@/lib/eventOverviewEdit';
import { mergeRecurrenceRule } from '@/lib/recurrenceSkips';
import { withSeriesEnd } from '@/lib/seriesEnds';

/** `editing`: the event as the page opened with it; null for a new one. */
export function editPageRow(
  data: any,
  { bandId, editing, rehearsal }: { bandId: string; editing: EditableEvent | null; rehearsal: boolean },
): Record<string, any> {
  const title = rehearsal ? data.title : data.details?.title;
  const date = rehearsal ? data.date : data.details?.date;
  const time = rehearsal ? data.time : data.details?.time;
  const endTime = rehearsal ? data.endTime : data.details?.endTime;
  const location = rehearsal ? data.location : data.details?.venue;
  const price = rehearsal ? data.totalCost : data.details?.pay || '0';
  const eventType = rehearsal ? 'rehearsal' : (data._originalEventType || data.eventType || 'other');
  const venueAddress = rehearsal ? data.address : data.details?.address;
  const venueCity = rehearsal ? data.city : data.details?.city;
  const clientName = data.details?.clientName || data.clientName;

  // The wizard's address field may still end with the city (older saves
  // appended it on every edit): keep the street part once, then the city.
  const street = addressWithoutCity(venueAddress, venueCity);
  const sameAsCity = !!venueCity && street.toLocaleLowerCase() === String(venueCity).trim().toLocaleLowerCase();
  const fullAddress = [sameAsCity ? '' : street, venueCity].filter(Boolean).join(', ') || null;
  // No venue yet: stored empty (the app shows a translated "TBD"), so
  // calendar feeds and other languages never get the English word.
  const venueFinal = location || null;
  // Urgent 12-20 #73 (second review): a gig with no start time keeps
  // none; 20:00 here asked its lineup's yes again (258).
  const timeFinal = time || null;
  const eventData: Record<string, any> = {
    band_id: bandId,
    title: title || t('Untitled Event'),
    event_type: eventType,
    status: rehearsal ? (data.status === 'draft' ? 'confirmed' : (data.status || 'confirmed')) : (data.status || 'confirmed'),
    event_date: date,
    start_time: timeFinal,
    end_time: endTime || null,
    ...(!rehearsal
      ? {
          load_in_time: data.details?.loadInTime || null,
          soundcheck_time: data.details?.soundcheckTime || null,
        }
      : {}),
    venue_name: venueFinal,
    venue: venueFinal,
    venue_address: fullAddress,
    // The rehearsal wizard has no city, client, notes or setting fields:
    // it must not blank them when it edits a rehearsal (CR-2).
    ...(!rehearsal || venueCity !== undefined ? { venue_city: venueCity || null } : {}),
    ...(!rehearsal || clientName !== undefined ? { client_name: clientName || null } : {}),
    fee: parseFloat(price) || 0,
    // "Fee TBD" (wizard toggle): confirmed date, money still to agree.
    ...(!rehearsal && data.feeTbd
      ? { payment_status: 'tbd' }
      : !rehearsal && data._wasFeeTbd
        ? { payment_status: 'pending' }
        : {}),
    // 190/189: a rehearsal made for a gig is linked to it (migration 291).
    ...(rehearsal && data.forEventId && !editing ? { for_event_id: data.forEventId } : {}),
    ...(!rehearsal || data.notes !== undefined ? { notes: data.notes || null } : {}),
    ...(!rehearsal || data.setting !== undefined ? { indoor_outdoor: data.setting || null } : {}),
    // 247: gigs only; the rehearsal wizard has neither field and never blanks them.
    ...(!rehearsal
      ? {
          estimated_guests: Number(data.details?.guests) > 0 ? Math.round(Number(data.details.guests)) : null,
          performance_minutes:
            data.details?.duration != null && Number(data.details.duration) >= 0 ? Math.round(Number(data.details.duration)) : null,
        }
      : {}),
    // 307: only a new gig says it here; later it's on the gig's own page.
    ...(!rehearsal && !editing && Array.isArray(data.notNeeded) ? { not_needed: data.notNeeded } : {}),
    // 359: written with a new gig; later on its own page. Over the times and the notes above.
    ...(!rehearsal && !editing && data.forBand ? forBandNewRow(data.forBand) : {}),
    is_recurring: rehearsal
      ? Boolean(data.recurrence && data.recurrence !== 'once')
      : Boolean(data.is_recurring || (data.recurrence && data.recurrence !== 'once')),
    // On top of the rule it edits: dates deleted on their own stay deleted
    // (Codex #297 B2; updateEvent merges the stored rule too).
    recurrence_rule: (data.recurrence && data.recurrence !== 'once')
      ? mergeRecurrenceRule(
          editing ? (editing.recurrence_rule ?? data.recurrence_rule) : null,
          { frequency: data.recurrence === 'biweekly' ? 'weekly' : data.recurrence, interval: data.recurrence === 'biweekly' ? 2 : 1 },
        )
      : (data.recurrence_rule || null),
  };

  // One later date of a series edited here: the series start is written
  // only when the date moved (the whole series, by the same days); a
  // switch to "once" keeps the date on screen (Codex / Claude #297 round 3).
  const moveOnly = !!editing && data._moveScope === 'date';
  const seriesStart = editing && !moveOnly
    ? occurrenceStart(editing, date, !!eventData.is_recurring, 'series')
    : undefined;
  if (seriesStart === null) delete eventData.event_date;
  else if (seriesStart !== undefined) eventData.event_date = seriesStart;
  // "Ends: never / on a date / after N times" (owner request Dec 15),
  // counted from the series' first date.
  if (rehearsal && !moveOnly && eventData.recurrence_rule && data.seriesEnd) {
    const seriesFirst = String(eventData.event_date || editing?.seriesDate || editing?.date || date).slice(0, 10);
    const ruled = withSeriesEnd(eventData.recurrence_rule, data.seriesEnd, seriesFirst);
    // A new series stores no empty end keys (null only tells an edit to take one out).
    if (!editing) for (const k of ['until', 'count'] as const) if (ruled[k] == null) delete ruled[k];
    eventData.recurrence_rule = ruled;
  }
  return eventData;
}

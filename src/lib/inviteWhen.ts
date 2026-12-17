/**
 * The day and start time an invite sheet shows, and the answer is given for (Codex delta 12-17 H12).
 *
 * The invite notification keeps the date it was sent with: after the admin moves the gig, it
 * still says Friday. The sheet showed that copy while an answer kept offline was checked against
 * the calendar's date, so a yes given for Friday could confirm Saturday. One version now, used
 * for both: the event as the member's calendar has it (refreshed from the server), else as read
 * from the server, else the notification's copy. The queued answer carries exactly this.
 *
 * `time` null: the event has no start time; undefined: not known (the time is not checked).
 */
export interface InviteWhen {
  date?: string;
  time?: string | null;
}

export const inviteWhen = (
  data: Record<string, unknown> | null | undefined,
  live?: { date?: string | null; time?: string | null; timeSet?: boolean } | null,
  fetched?: { date?: string | null; time?: string | null } | null,
): InviteWhen => {
  if (live?.date) return { date: live.date, time: live.timeSet === false ? null : live.time || null };
  if (fetched?.date) return { date: fetched.date, time: fetched.time || null };
  const date = typeof data?.event_date === 'string' && data.event_date ? data.event_date : undefined;
  // null: the event has no start time (265 refreshes an open invitation that way).
  const time = typeof data?.event_time === 'string' && data.event_time ? data.event_time : data?.event_time === null ? null : undefined;
  return { date, time };
};

/**
 * The day an answer from Event Detail is checked against (M4): on a later date of a repeating
 * rehearsal (`seriesDate` set), the series' first date, which is the one the server keeps, as
 * `date`, and the date answered on as `occurrence` (checked to be still on).
 */
export const answerDay = (ev: { date: string; seriesDate?: string }): { date: string; occurrence?: string } =>
  ev.seriesDate && ev.seriesDate !== ev.date ? { date: ev.seriesDate, occurrence: ev.date } : { date: ev.date };

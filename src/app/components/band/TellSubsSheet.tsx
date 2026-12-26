import React from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { deputyBackOnText, deputyRehearsalOffText, deputyReplyUrl, deputyUpdateText, deputyWithdrawnText, emailedRequests, gigSavedAt, latestSubEmails, listDeputies, oldOffEmails, type Deputy, type DeputyRequest } from '@/lib/services/deputies';
import { intlLocale, useT } from '@/lib/i18n';
import { currencySymbol, getActiveSymbol } from '@/lib/currency';
import { moneyWithCents } from '@/lib/gigExpenses';
import { subRehearsalsOfGigs } from '@/lib/services/rehearsalSubs';
import type { DeputyRequestContext } from './AskDeputySheet';
import { TellSubButtons } from './TellSubButtons';

/** A booked sub with no BandWith account: only the admin's message tells them. */
export interface SubToTell {
  deputy: Deputy;
  request: DeputyRequest;
  /** Several nights called off together (End a residency early): one message names them all. */
  gigs?: { title: string; dateLabel: string; eventId?: string; rehearsals?: boolean }[];
  /** Called off: they were asked to rehearsals for it, which go with it (291). */
  rehearsals?: boolean;
  /** An "off" email of theirs that is not about this time (oldOffEmails). Null: unread. */
  offBefore?: string | null;
  /** They have an email address, but our email about this change does not go to them. */
  notEmailed?: boolean;
}

const CHANGE_KEY = /date|time|venue|address|city|location/i;

/** Did this save change what a booked sub needs to know (the day, the times, the place)? */
export const gigChangeForSubs = (patch: Record<string, unknown> | null | undefined): boolean =>
  !!patch && Object.keys(patch).some((k) => CHANGE_KEY.test(k));

/** Why the subs are told: the gig changed (date, times, place), is called off (deleted or cancelled) or is on again. */
export type TellReason = 'changed' | 'called_off' | 'back_on';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Case 194: the subs booked for a gig (a yes, or "will confirm") that have no
 * account. Subs on BandWith hear of a change in the app (`linked` counts
 * them for "Saved. N people told"); these do not. Called off: the server
 * emails the ones with an email (292), so only the others are listed. An
 * unreadable subs list is an error, never "nobody to tell".
 */
export async function subsToTell(
  bandId: string,
  requests: DeputyRequest[],
  reason: TellReason = 'changed',
): Promise<{ data: SubToTell[]; linked: number; error: unknown; byEmail?: SubToTell[] }> {
  // An asked sub counts too (security review of #736, M3): a moved "will
  // confirm later" is asked again.
  const booked = requests.filter((r) => r.status === 'available' || r.status === 'maybe' || (r.status === 'pending' && !r.closed_reason));
  if (booked.length === 0) return { data: [], linked: 0, error: null };
  const { data, error } = await listDeputies(bandId);
  if (error) return { data: [], linked: 0, error };
  const out: SubToTell[] = [];
  let linked = 0;
  // Called off: those our email should reach, checked after the deletion (M3).
  const byEmail: SubToTell[] = [];
  for (const request of booked) {
    const deputy = data.find((d) => d.id === request.deputy_id);
    if (!deputy) continue;
    if (deputy.user_id) linked += 1;
    // Our email about a called-off gig goes to a sub still asked too (298), within its limits.
    else if (reason !== 'called_off' || !EMAIL_RE.test(String(deputy.email ?? '').trim())) out.push({ deputy, request });
    else byEmail.push({ deputy, request });
  }
  // Read before the gig is off: its rehearsals close with it.
  if (reason === 'called_off') {
    await Promise.all([...out, ...byEmail].map(async (s) => {
      if ((await subRehearsalsOfGigs(s.deputy.id, [s.request.event_id])).size > 0) s.rehearsals = true;
    }));
  }
  if (byEmail.length > 0) {
    // Unread never stops the gig from being called off: they are listed after it.
    const old = await oldOffEmails(byEmail.map((s) => s.request.id));
    for (const s of byEmail) s.offBefore = old ? old.get(s.request.id) : null;
  }
  return { data: out, linked, error: null, byEmail };
}

/** Called off already: the subs with no account our email did not go to. */
export async function subsNotEmailed(subs: { data: SubToTell[]; byEmail?: SubToTell[] }): Promise<SubToTell[]> {
  return [...subs.data, ...(await notEmailed(subs.byEmail ?? []))];
}
/** Of these, those our email about the gig just called off did not go to. */
export async function notEmailed(subs: SubToTell[]): Promise<SubToTell[]> {
  const ask = subs.filter((s) => s.offBefore !== null);
  if (ask.length === 0) return subs;
  const told = await emailedRequests(ask.map((s) => s.request.id), new Map(ask.flatMap((s) => (s.offBefore ? [[s.request.id, s.offBefore] as const] : []))));
  return subs.filter((s) => !told.has(s.request.id));
}

/** An email of this save: just asked for, or one still waiting (2 minutes) that the change joined. */
const CHANGE_EMAIL_MS = 5 * 60 * 1000;

/**
 * A gig or a rehearsal changed, and the server emails its subs with no account (298). Read
 * after the save: only those our email does not go to are left to `tell` (no
 * address, refused, stopped, or no email for this save). The admins get no
 * notice of a refused change, so any doubt lists them.
 */
export async function changeByEmail(
  subs: SubToTell[],
  patch: Record<string, unknown> | null | undefined,
  now: number = Date.now(),
): Promise<{ tell: SubToTell[]; emailed: SubToTell[] }> {
  const ask = subs.filter((s) => EMAIL_RE.test(String(s.deputy.email ?? '').trim()));
  if (ask.length === 0) return { tell: subs, emailed: [] };
  const eventId = ask[0].request.event_id;
  // The email's time is the server's, so the save's is too: this device's clock may be wrong.
  const [rows, savedAt] = await Promise.all([
    latestSubEmails(ask.map((s) => s.request.id), ['changed']),
    eventId ? gigSavedAt(eventId) : null,
  ]);
  const at = savedAt ?? now;
  // Unread: they are listed, with no word about an email.
  if (!rows) return { tell: subs, emailed: [] };
  // A new address alone is told only to a sub who said yes.
  const told = Object.keys(patch ?? {}).filter((k) => CHANGE_KEY.test(k));
  const addressOnly = told.length > 0 && told.every((k) => /address/i.test(k));
  const tell: SubToTell[] = [];
  const emailed: SubToTell[] = [];
  for (const s of subs) {
    if (!ask.includes(s)) {
      tell.push(s);
      continue;
    }
    const row = rows.get(s.request.id);
    const ours = !!row?.emailed && at - Date.parse(row.at) < CHANGE_EMAIL_MS && !(addressOnly && s.request.status !== 'available');
    if (ours) emailed.push(s);
    else tell.push({ ...s, notEmailed: true });
  }
  return { tell, emailed };
}

type Tr = (key: string, vars?: Record<string, string | number>) => string;

/** "We’re emailing Ivo M. about the change.": the email leaves 2 minutes after the save. */
export const emailingSubs = (emailed: SubToTell[], tr: Tr): string | null => {
  const names = new Map(emailed.map((s) => [s.deputy.id, s.deputy.name]));
  if (names.size === 0) return null;
  return names.size === 1
    ? tr('We’re emailing {name} about the change.', { name: [...names.values()][0] })
    : tr('We’re emailing {count} subs about the change.', { count: names.size });
};

/** The save's toast, with the subs our email tells. */
export const savedAndEmailed = (saved: string, emailed: SubToTell[], tr: Tr): string => {
  const line = emailingSubs(emailed, tr);
  return line ? `${saved}${/[.!]$/.test(saved) ? '' : '.'} ${line}` : saved;
};

/**
 * Who hears of a change in the app: the lineup but the one saving, those
 * who said no and those no longer in the band, plus the subs on BandWith.
 */
export const peopleToldCount = (
  members: ReadonlyArray<{ userId?: string | null; status: string; leftBand?: boolean }> | null | undefined,
  currentUserId: string | null | undefined,
  linkedSubs: number,
): number =>
  (members ?? []).filter((m) => !!m.userId && m.userId !== currentUserId && m.status !== 'declined' && !m.leftBand).length + linkedSubs;

/** "Saved. 4 people told" (case 194, as drawn); nobody told: "Event updated!". */
export const savedToldMessage = (count: number, tr: (key: string, vars?: Record<string, string | number>) => string): string =>
  count <= 0 ? tr('Event updated!') : count === 1 ? tr('Saved. 1 person told') : tr('Saved. {count} people told', { count });

/** The server sends one change notice per gig in this window (046's bw_notify: 2 minutes). */
export const NOTICE_WINDOW_MS = 2 * 60 * 1000;

/**
 * The toast after saving a change the lineup is told of. A second save inside
 * the window told nobody (the server throttles it), so it says just "Saved"
 * (re-review of #736, N3). `lastNoticeAt`: when the last save that told people was made.
 */
export const savedAfterChange = (
  count: number,
  lastNoticeAt: number | null,
  now: number,
  tr: (key: string, vars?: Record<string, string | number>) => string,
): string => (lastNoticeAt != null && now - lastNoticeAt < NOTICE_WINDOW_MS ? tr('Saved') : savedToldMessage(count, tr));

/**
 * After the gig's date, times or place changed: "Sam has no account. Send
 * them the change." with the message ready (Email, WhatsApp, Text message).
 * reason 'called_off' (the gig deleted or cancelled): "Tell them the gig is
 * off.", with the next step (Confirm delete) as `action`.
 *
 * Any screen can open it with a gig's context and its booked subs:
 *   const { data } = await subsToTell(bandId, (await listDeputyRequests(eventId)).data, 'called_off');
 *   <TellSubsSheet open onClose={...} ctx={deputyCtx} subs={data} reason="called_off" action={{ label, danger: true, onClick }} />
 */
export const TellSubsSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  ctx: DeputyRequestContext;
  subs: SubToTell[];
  reason?: TellReason;
  /** The step after telling them (deleting the gig): its button, under the list; Cancel closes. */
  action?: { label: string; onClick: () => void; danger?: boolean; busy?: boolean };
  /** Above the list: what the next step does (deleting: what goes too, who is told). */
  note?: string;
  /** M3: after the gig is deleted, the subs our email did not go to. */
  notEmailed?: boolean;
  /** The gig changed: the subs our email tells (changeByEmail). Said above the list. */
  emailed?: SubToTell[];
}> = ({ open, onClose, ctx, subs, reason = 'changed', action, note, notEmailed, emailed = [] }) => {
  const t = useT();
  const emailing = emailingSubs(emailed, t);
  const off = reason === 'called_off';
  // As "Find a sub" writes it: the request's own currency, with cents when there are any.
  const money = (n: number, currency?: string | null) => moneyWithCents(n, currency ? currencySymbol(currency) : getActiveSymbol(), intlLocale());
  return (
    <BwSheet
      tone="light"
      open={open}
      onClose={onClose}
      overline={`${ctx.eventTitle} · ${ctx.dateLabel}`}
      title={subs.length === 1 ? t('Tell {name}', { name: subs[0].deputy.name }) : subs.some((s) => s.request.status === 'pending') ? t('Tell the subs') : t('Tell the booked subs')}
      zIndex={120}
      footer={
        action ? (
          // A long label gets the whole width (phone), above Cancel.
          <div className="flex flex-col-reverse gap-2">
            <PillButton variant="outline" onClick={onClose} disabled={action.busy}>
              {t('Cancel')}
            </PillButton>
            <PillButton variant={action.danger ? 'danger' : 'primary'} loading={action.busy} onClick={action.onClick}>
              {action.label}
            </PillButton>
          </div>
        ) : (
          <PillButton variant="outline" onClick={onClose}>
            {t('Done')}
          </PillButton>
        )
      }
    >
      {note && <p className="bw-body-md text-muted-foreground mb-3">{note}</p>}
      {emailing && <p className="bw-body-md text-muted-foreground mb-3">{emailing}</p>}
      <ul className="flex flex-col gap-3" aria-label={t('Subs to tell')}>
        {subs.map(({ deputy, request, gigs, rehearsals, notEmailed: changeNotEmailed }) => (
          <li key={request.id} className="rounded-[16px] bg-card p-3 flex flex-col gap-3">
            <p className="bw-body-md text-foreground">
              {ctx.rehearsal && reason !== 'back_on'
                ? off
                  ? ctx.series
                    ? notEmailed
                      ? t('We didn’t email {name}. Tell them the rehearsals are off.', { name: deputy.name })
                      : t('{name} has no account. Tell them the rehearsals are off.', { name: deputy.name })
                    : notEmailed
                    ? t('We didn’t email {name}. Tell them the rehearsal is off.', { name: deputy.name })
                    : t('{name} has no account. Tell them the rehearsal is off.', { name: deputy.name })
                  : changeNotEmailed || !deputy.email
                  ? t('We didn’t email {name}. Send them the change.', { name: deputy.name })
                  : t('{name} has no account. Send them the change.', { name: deputy.name })
                : reason === 'back_on'
                ? t('We didn’t email {name}. Tell them the gig is back on.', { name: deputy.name })
                : gigs && gigs.length > 1
                ? t('We didn’t email {name}. Tell them {n} nights are off.', { name: deputy.name, n: gigs.length })
                : notEmailed
                ? t('We didn’t email {name}. Tell them the gig is off.', { name: deputy.name })
                : off
                ? t('{name} has no account. Tell them the gig is off.', { name: deputy.name })
                : changeNotEmailed
                ? t('We didn’t email {name}. Send them the change.', { name: deputy.name })
                : t('{name} has no account. Send them the change.', { name: deputy.name })}
            </p>
            <TellSubButtons
              name={deputy.name}
              phone={deputy.phone}
              bandId={deputy.band_id}
              email={deputy.email}
              subject={
                off
                  ? t('{band}: {event} is off', { band: ctx.bandName, event: ctx.eventTitle })
                  : reason === 'back_on'
                  ? t('{band}: {event} is back on', { band: ctx.bandName, event: ctx.eventTitle })
                  : t('{band}: {event} has changed', { band: ctx.bandName, event: ctx.eventTitle })
              }
              text={
                off && ctx.rehearsal
                  ? deputyRehearsalOffText({ deputyName: deputy.name, bandName: ctx.bandName, eventTitle: ctx.eventTitle, dateLabel: ctx.dateLabel, series: ctx.series })
                  : off
                  ? deputyWithdrawnText({ deputyName: deputy.name, bandName: ctx.bandName, gigs: gigs ?? [{ title: ctx.eventTitle, dateLabel: ctx.dateLabel, rehearsals }] })
                  : (reason === 'back_on' ? deputyBackOnText : deputyUpdateText)({
                      deputyName: deputy.name,
                      bandName: ctx.bandName,
                      eventTitle: ctx.eventTitle,
                      dateLabel: ctx.dateLabel,
                      timeLabel: ctx.timeLabel,
                      loadInLabel: ctx.loadInLabel,
                      venue: ctx.venueFull || ctx.venue,
                      role: request.role,
                      fee: request.fee_offered != null ? money(request.fee_offered, request.currency) : null,
                      link: request.token ? deputyReplyUrl(request.token) : null,
                    })
              }
            />
          </li>
        ))}
      </ul>
    </BwSheet>
  );
};

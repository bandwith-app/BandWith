import { t } from '@/lib/i18n';
import { everyDateBody } from '@/lib/everyDate';
import type { SpotFocus } from '@/lib/spotlight';
/**
 * Where a notification leads. Shared by push taps and the in-app inbox so both
 * open the same screen. The result is the `detail` of the `push-navigate`
 * window event handled in AuthenticatedApp.
 */
export type NotificationTarget = NotificationScreen & {
  /** The exact spot on that screen, lit once it is there (src/lib/spotlight.ts). */
  focus?: SpotFocus;
};

type NotificationScreen =
  | { screen: 'chat'; chatId: string }
  // livePack: open its "setlist without signal" consent sheet (170).
  // date: the date of a repeating rehearsal it is about (a session summary, 133).
  // gig: a money notice about a gig (fee changed, client paid): "Open gig".
  | { screen: 'event'; eventId?: string; livePack?: true; date?: string; gig?: true }
  // A rehearsal poll to vote on (its sheet, like the inbox).
  | { screen: 'poll'; pollId: string }
  // quoteId: the quote a client answered on its page (migration 099).
  | { screen: 'quotes'; quoteId?: string }
  | { screen: 'finance' }
  | { screen: 'invites' }
  | { screen: 'bandMembers' }
  | { screen: 'repertoire' }
  // A member's suggestion for a song (admins review it; the author sees the outcome, 108).
  | { screen: 'songSuggestions'; suggestionId?: string }
  // The account's requests as a deputy for other bands (migration 086).
  | { screen: 'deputyGigs'; requestId?: string; /** A rehearsal's date poll asks: it is what gets lit. */ pollId?: string }
  // A date on hold (178): its card on Home, where the member answers.
  // To-dos given on several events at once (308): all of them are on Home.
  | { screen: 'home'; holdEventId?: string; todos?: true }
  // New band files (b8 12-20 #292): the band's files page, for that band.
  | { screen: 'bandFiles' }
  // A note about the plan: it ends (164), or two admins pay for it (347).
  | { screen: 'plan' }
  // How a member plugs in, asked by an admin (349): the band's input list, their rows open.
  | { screen: 'plugIn' };

/**
 * Whether a target shows one band's own screen, so it needs that band to be one
 * of the reader's: after leaving it, the screen would be the current band's
 * (walk I5). A gig, a chat or a poll can also be opened from outside (a sub).
 */
export const opensInItsBand = (d: { screen?: string; todos?: boolean }): boolean =>
  ['quotes', 'finance', 'bandMembers', 'repertoire', 'songSuggestions', 'bandFiles', 'plugIn'].includes(d.screen ?? '') || (d.screen === 'home' && !!d.todos);

const str = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() ? v : typeof v === 'number' ? String(v) : undefined;

/** A list in the payload: an array in the Inbox and on iPhone, joined by commas on Android (send-push). */
const list = (v: unknown): string[] | undefined => {
  const items = Array.isArray(v) ? v.map(String) : typeof v === 'string' ? v.split(',') : [];
  const kept = items.map((x) => x.trim()).filter(Boolean);
  return kept.length ? kept : undefined;
};

/** The screen a notification opens and the spot on it, or null when it has no screen of its own. */
export function notificationTarget(
  type: string | undefined | null,
  data?: Record<string, unknown> | null
): NotificationTarget | null {
  const screen = notificationScreen(type, data);
  const focus = screen && notificationFocus(String(type || data?.type || ''), data || {}, screen);
  return screen && focus ? { ...screen, focus } : screen;
}

/** The spot to light, from what the payload already carries; undefined: the screen itself is the answer. */
const FOR_BAND_PARTS = ['notes', 'sets', 'dress', 'meal', 'arrival', 'there'];

function notificationFocus(kind: string, d: Record<string, unknown>, target: NotificationScreen): SpotFocus | undefined {
  const spotOf = (k: SpotFocus['kind'], id?: unknown, more: Partial<SpotFocus> = {}): SpotFocus => {
    const own = str(id);
    return { kind: k, ...(own ? { id: own } : {}), ...more };
  };
  if (target.screen === 'repertoire') {
    // Without its id (a row from before, a song not saved yet) the list opens as it always did.
    if (kind === 'setlist_updated') return str(d.setlist_id) ? spotOf('setlist', d.setlist_id, Number(d.added) > 0 ? { added: Number(d.added) } : {}) : undefined;
    const parts = list(d.fields);
    return str(d.song_id) ? spotOf('song', d.song_id, { ...(parts ? { parts } : {}), ...(String(d.practise) === 'true' ? { practise: true as const } : {}) }) : undefined;
  }
  if (target.screen === 'quotes' && target.quoteId) {
    if (kind === 'quote_accepted' || kind === 'quote_declined') return spotOf('quote', 'answer');
    // 342: their yes couldn't be taken, the gig has another date or time: the card with that step.
    if (d.kind === 'gig_apart') return spotOf('quote', 'match');
    if (kind === 'quote_message') return spotOf('quote', 'message');
    if (kind === 'quote_viewed') return spotOf('quote', 'viewed');
    return undefined;
  }
  if (target.screen === 'finance') return str(d.transaction_id) ? spotOf('transaction', d.transaction_id) : undefined;
  if (target.screen === 'bandFiles') {
    // 301: [{ id, name }].
    const parts = Array.isArray(d.files) ? d.files.map((f) => str((f as { id?: unknown } | null)?.id)).filter((id): id is string => !!id) : [];
    return parts.length ? spotOf('files', undefined, { parts }) : undefined;
  }
  if (target.screen === 'deputyGigs') return target.requestId ? spotOf('request', target.requestId, target.pollId ? { parts: [`poll:${target.pollId}`] } : {}) : undefined;
  if (target.screen === 'bandMembers') return kind === 'member_joined' && str(d.member_user_id) ? spotOf('member', d.member_user_id) : undefined;
  // On Home, their rows: every one it is about.
  if (target.screen === 'home' && target.todos) {
    const parts = list(d.task_ids) ?? list(d.task_id);
    return spotOf('todo', undefined, parts ? { parts } : {});
  }
  // A setlist ready for offline has its own sheet; the calendar has no spot.
  if (target.screen !== 'event' || !target.eventId || target.livePack) return undefined;

  if (d.kind === 'payout_flagged' || d.kind === 'payout_received') return spotOf('payout', d.user_id);
  if (kind === 'fee_changed' || kind.startsWith('payment_')) return spotOf('fee');
  if (kind === 'task_assigned' || kind === 'event_task_assigned') return spotOf('todo', (list(d.task_ids)?.length ?? 0) > 1 ? undefined : d.task_id);
  if (kind === 'setlist_updated') return spotOf('setlist');
  if (kind === 'event_invite' || d.kind === 'date_changed_declined') return spotOf('answer');
  if (kind === 'member_dropped_out' || (kind === 'event_confirmed' && !!d.response) || d.kind === 'answer_note') {
    // Rows written before Dec 22 have only the name: the lineup.
    return spotOf('lineup', d.member_user_id);
  }
  if (d.kind === 'schedule_conflict') return spotOf('lineup', d.conflict_user_id);
  if (kind === 'deputy_reply') return spotOf('sub', d.deputy_request_id);
  if (kind === 'deputy_joined' || d.kind === 'sub_booked') return spotOf('lineup');
  if (d.kind === 'stage_manager') return spotOf('stage');
  if (d.kind === 'rider_answer') return spotOf('rider');
  if (kind === 'rehearsal_notes_added') return spotOf('sessionNotes');
  if (kind === 'event_update') {
    const parts = list(d.details) ?? list(d.changes);
    if (!parts) return undefined;
    // 359: the sets, dress code, meal, parking and what is there are in the same place as the notes.
    return parts.every((p) => FOR_BAND_PARTS.includes(p)) ? spotOf('notes') : spotOf('details', undefined, { parts });
  }
  return undefined;
}

function notificationScreen(
  type: string | undefined | null,
  data?: Record<string, unknown> | null
): NotificationScreen | null {
  const kind = String(type || data?.type || '');
  const d = data || {};
  // A hold's push (178) travels as event_date_hold so old builds just open
  // the calendar; the real notice type and the event come along separately.
  if (kind === 'event_date_hold') {
    const holdType = str(d.hold_type) || 'date_hold';
    if (holdType === 'date_hold_released') return null;
    const holdEventId = str(d.hold_event_id);
    return holdEventId ? { screen: 'home', holdEventId } : { screen: 'home' };
  }
  const chatId = str(d.chatId) || str(d.chat_id);
  const eventId = str(d.eventId) || str(d.event_id);

  // A possible gig to keep free (178): the hold card on Home. Once the date
  // is free again there's nothing to open.
  if (kind === 'date_hold' || kind === 'date_hold_changed') {
    return eventId ? { screen: 'home', holdEventId: eventId } : { screen: 'home' };
  }
  if (kind === 'date_hold_released') return null;
  // b8 12-20: new band files open the band's files; a poll cancelled has nothing to open.
  if (kind === 'band_files_added') return { screen: 'bandFiles' };
  if (kind === 'rehearsal_poll_cancelled') return null;
  if (d.kind === 'two_payers' || d.kind === 'plan_ending') return { screen: 'plan' };
  // Pushes to a deputy: not their band, so they open their deputy gigs.
  if (kind === 'deputy_request' || kind === 'deputy_gig_changed') {
    const requestId = str(d.deputy_request_id) || str(d.deputyRequestId);
    const pollId = d.kind === 'poll' ? str(d.poll_id) : undefined;
    return requestId ? { screen: 'deputyGigs', requestId, ...(pollId ? { pollId } : {}) } : { screen: 'deputyGigs' };
  }
  // The setlist ready for offline (170): the event, with the consent sheet.
  if (kind === 'live_pack_ready') return eventId ? { screen: 'event', eventId, livePack: true } : { screen: 'event' };
  // Taken off a gig's lineup: it's no longer theirs to open.
  if (kind === 'event_update' && d.kind === 'lineup_removed') return null;
  if (kind === 'event_update' && d.kind === 'plug_in') return { screen: 'plugIn' };
  // UX audit B-17: "Your fee changed" opens its gig.
  if (kind === 'fee_changed') return eventId ? { screen: 'event', eventId, gig: true } : null;
  // "A task for you" (291): its gig or rehearsal, where it is ticked; on several of them (308), Home.
  if (kind === 'task_assigned') return eventId ? { screen: 'event', eventId } : { screen: 'home', todos: true };
  if (kind === 'chat_message' || kind === 'chat_mention') {
    return chatId ? { screen: 'chat', chatId } : null;
  }
  if (
    kind.startsWith('event_') ||
    kind.startsWith('gig_') ||
    kind === 'member_dropped_out' ||
    kind === 'deputy_reply' ||
    kind === 'deputy_joined' ||
    (kind === 'setlist_updated' && !!eventId) ||
    kind === 'rehearsal_reminder' ||
    // The summary when a rehearsal session ends: the rehearsal and its notes (133).
    kind === 'rehearsal_notes_added' ||
    kind === 'rehearsal_poll_finalized'
  ) {
    // One date of a repeating rehearsal opens on that date (Codex #297 B1).
    const date = str(d.occurrence_date) || str(d.occurrenceDate);
    return date && eventId ? { screen: 'event', eventId, date } : { screen: 'event', eventId };
  }
  if (kind === 'rehearsal_poll' || kind === 'rehearsal_proposal') {
    const pollId = str(d.poll_id) || str(d.pollId);
    return pollId ? { screen: 'poll', pollId } : { screen: 'event' };
  }
  if (kind.startsWith('quote_')) {
    // 352: the client wrote from the contract's page, and no quote carries the talk: the gig, where the contract is.
    if (d.kind === 'contract_message' && str(d.event_id)) return { screen: 'event', eventId: str(d.event_id), gig: true };
    const quoteId = str(d.quote_id) || str(d.quoteId);
    return quoteId ? { screen: 'quotes', quoteId } : { screen: 'quotes' };
  }
  // UX audit B-12: the lineup's copy of a payment opens the gig, never the
  // admins' finance card (a member would land on Home).
  // A flagged or received payout opens the gig, where that musician's payout is.
  if (d.kind === 'payout_flagged' || d.kind === 'payout_received') return eventId ? { screen: 'event', eventId, gig: true } : { screen: 'finance' };
  if (kind.startsWith('payment_')) return isLineupPaymentNotice(kind, d) ? (eventId ? { screen: 'event', eventId, gig: true } : null) : { screen: 'finance' };
  if (kind === 'invite_received' || kind === 'band_invite') return { screen: 'invites' };
  if (kind === 'song_suggestion' || kind === 'song_suggestion_reviewed') {
    const suggestionId = str(d.suggestion_id) || str(d.suggestionId);
    return suggestionId ? { screen: 'songSuggestions', suggestionId } : { screen: 'songSuggestions' };
  }
  // A song, or a setlist edited in the band's library (no gig): the repertoire.
  if (kind === 'song_added' || kind === 'song_updated' || kind === 'setlist_updated') return { screen: 'repertoire' };
  if (kind === 'member_joined' || kind === 'member_left') {
    // Someone removed from a band, or who left it (353), can no longer open its member list.
    return d.removed || d.left_self ? null : { screen: 'bandMembers' };
  }
  // "You're in {band}" (256, 349): that band's Home.
  if (d.kind === 'join_request_approved') return { screen: 'home' };
  // 368: many asked at once: they wait in Members.
  if (d.kind === 'join_requests_many') return { screen: 'bandMembers' };
  return null;
}

/**
 * Where a tap on a push leads: as its row in the inbox, but "We couldn't email Sam"
 * (292) opens the notice itself, which holds the message ready to send.
 */
export function pushTarget(
  type: string | undefined | null,
  data?: Record<string, unknown> | null,
): NotificationTarget | { screen: 'notice'; noticeId: string } | null {
  const noticeId = str(data?.notification_id);
  if (type === 'system' && data?.kind === 'sub_not_emailed' && noticeId) return { screen: 'notice', noticeId };
  return notificationTarget(type, data);
}

/** Button label for the detail page's "open" action. */
export function notificationTargetLabel(target: NotificationTarget): string {
  switch (target.screen) {
    case 'chat':
      return t('Open chat');
    case 'event':
      if (target.gig && target.eventId) return t('Open gig');
      return target.eventId ? t('Open event') : t('Open calendar');
    case 'poll':
      return t('Vote now');
    case 'quotes':
      return t('Open quotes');
    case 'finance':
      return t('Open finance');
    case 'invites':
      return t('View invite');
    case 'bandMembers':
      return t('Open members');
    case 'repertoire':
      return t('Open repertoire');
    case 'songSuggestions':
      return t('Open suggestion');
    case 'deputyGigs':
      return t('Open sub gigs');
    case 'home':
      return target.holdEventId ? t('Answer on Home') : t('Go to Home');
    case 'bandFiles':
      return t('Open band files');
    case 'plan':
      return t('See your plan');
    case 'plugIn':
      return t('Choose', { context: 'plug in' });
  }
}

/**
 * The lineup's copy of "Payment received" (175: data has only event_id). The
 * admins' copy carries the transaction and the amount.
 */
export function isLineupPaymentNotice(type: string | undefined | null, data?: Record<string, unknown> | null): boolean {
  const kind = String(type || '');
  const d = data || {};
  // 254: a musician's "my payout is missing" and "Marta received $200" go to
  // the admins (Codex audit 12-17 #1, 01 #6).
  if (d.kind === 'payout_flagged' || d.kind === 'payout_received') return false;
  return kind.startsWith('payment_') && !d.transaction_id && d.amount === undefined && !!(d.event_id || d.eventId);
}

/**
 * UX audit W-11: money news meant for the band's admins (quotes, the admins'
 * copy of a payment). Someone no longer admin of that band doesn't see it.
 */
export function isAdminOnlyNotice(type: string | undefined | null, data?: Record<string, unknown> | null): boolean {
  const kind = String(type || '');
  if (kind.startsWith('quote_') || kind.startsWith('finance')) return true;
  // 256's "Sam wants to join" card (type system) names an applicant's email:
  // the band's admins decide it (Codex rev 2 #5).
  if (data?.kind === 'join_request' || data?.kind === 'join_requests_many') return true;
  // 293's "Ana declined" (Dec 20 feedback 202) names who was invited: admins too.
  if (data?.kind === 'invite_declined') return true;
  // 292's "We couldn't email Sam" carries a sub's email and phone: admins too.
  if (data?.kind === 'sub_not_emailed') return true;
  return kind.startsWith('payment_') && !isLineupPaymentNotice(kind, data);
}

/**
 * Whether the signed-in user may see a notification now: an admin-only notice
 * only while they are admin of its band (W-11; Codex rev 2 #5 for an inbox
 * already open when the admin role was handed over).
 */
export function shownToReader(
  n: { type?: string | null; band_id?: string | null; data?: Record<string, unknown> | null },
  isAdminOfBand: (bandId?: string) => boolean,
): boolean {
  return !isAdminOnlyNotice(n.type, n.data) || isAdminOfBand(notificationBandId(n));
}

/**
 * Codex r3 #4: the role for an admin-only notice, strictly: a band named by
 * the notice must be one of the user's bands with the admin role. A band no
 * longer in the list (left, removed) is not admin, whatever the active band's
 * role. A notice that names no band keeps the active band's role.
 */
export function strictAdminOf(
  bands: ReadonlyArray<{ id: string; user_role?: string | null }> | null | undefined,
  activeIsAdmin: boolean,
): (bandId?: string | null) => boolean {
  return (bandId) => {
    if (!bandId) return activeIsAdmin;
    const band = (bands || []).find((b) => b.id === bandId);
    return !!band && band.user_role === 'admin';
  };
}

/** The band a notification belongs to (column or payload), if any. */
export function notificationBandId(n: { band_id?: string | null; data?: Record<string, unknown> | null }): string | undefined {
  return (n.band_id || str(n.data?.band_id) || str(n.data?.bandId)) ?? undefined;
}

/**
 * Opens the target. `bandId` is the band the notification belongs to: when it
 * isn't the active band, the app asks whether to switch first.
 * `notificationId`: an inbox row that goes away once its screen is open
 * (kept when the user cancels the band switch).
 */
export function navigateToNotificationTarget(target: ReturnType<typeof pushTarget>, bandId?: string, notificationId?: string, back?: boolean): void {
  const detail = {
    ...(target ?? { screen: 'home' }),
    ...(target && bandId ? { bandId } : {}),
    ...(notificationId ? { notificationId } : {}),
    // Opened by a card about this one thing: closed, the person is where they were.
    ...(back ? { back } : {}),
  };
  window.dispatchEvent(new CustomEvent('push-navigate', { detail }));
}

/**
 * Codex audit 12-17 #9: a poll voted on from Home (Your turn) instead of from
 * its notification. The unread notifications that asked for that vote, so
 * they leave "Needs your answer" too.
 */
export function unreadPollNotificationIds(
  rows: ReadonlyArray<{ id: string; type?: string | null; read?: boolean | null; data?: Record<string, unknown> | null }> | null | undefined,
  pollId: string,
): string[] {
  return (rows ?? [])
    .filter((n) => !n.read && (n.type === 'rehearsal_poll' || n.type === 'rehearsal_proposal'))
    .filter((n) => (str(n.data?.poll_id) || str(n.data?.pollId)) === pollId)
    .map((n) => n.id);
}

/** The note a member wrote with an answer (yes, no, dropped out) or added to it later, if this notice carries one. */
export function answerNote(data?: Record<string, unknown> | null): string | undefined {
  const answer = ['declined', 'confirmed', 'dropout'].includes(String(data?.response)) || data?.kind === 'answer_note';
  return answer ? str(data?.note)?.trim() || undefined : undefined;
}

/**
 * Codex audit 12-17 (05 #5): a member's note with an answer. The app writes it
 * in the body, but in the five other languages the server puts the translated
 * line in its place (090), so the inbox adds it back.
 */
export function withDeclineNote(body: string | null | undefined, data?: Record<string, unknown> | null): string {
  // An answer on every date of a series says so in the reader's language (second walk C1).
  const text = everyDateBody(body ?? '', data);
  const note = answerNote(data);
  if (!note || text.includes(note)) return text;
  return text ? `${text}\n“${note}”` : `“${note}”`;
}

import { t } from '@/lib/i18n';
/**
 * Where a notification leads. Shared by push taps and the in-app inbox so both
 * open the same screen. The result is the `detail` of the `push-navigate`
 * window event handled in AuthenticatedApp.
 */
export type NotificationTarget =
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
  | { screen: 'deputyGigs'; requestId?: string }
  // A date on hold (178): its card on Home, where the member answers.
  | { screen: 'home'; holdEventId?: string }
  // New band files (b8 12-20 #292): the band's files page, for that band.
  | { screen: 'bandFiles' };

const str = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() ? v : typeof v === 'number' ? String(v) : undefined;

/** The screen a notification opens, or null when it has no screen of its own. */
export function notificationTarget(
  type: string | undefined | null,
  data?: Record<string, unknown> | null
): NotificationTarget | null {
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
  // Pushes to a deputy: not their band, so they open their deputy gigs.
  if (kind === 'deputy_request' || kind === 'deputy_gig_changed') {
    const requestId = str(d.deputy_request_id) || str(d.deputyRequestId);
    return requestId ? { screen: 'deputyGigs', requestId } : { screen: 'deputyGigs' };
  }
  // The setlist ready for offline (170): the event, with the consent sheet.
  if (kind === 'live_pack_ready') return eventId ? { screen: 'event', eventId, livePack: true } : { screen: 'event' };
  // Taken off a gig's lineup: it's no longer theirs to open.
  if (kind === 'event_update' && d.kind === 'lineup_removed') return null;
  // UX audit B-17: "Your fee changed" opens its gig.
  if (kind === 'fee_changed') return eventId ? { screen: 'event', eventId, gig: true } : null;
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
    // Someone removed from a band can no longer open its member list.
    return d.removed ? null : { screen: 'bandMembers' };
  }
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

/** A tapped push marks its notice read at once, except where the notice itself opens: read once it is on screen. */
export const readOnTap = (type: string | undefined | null, data?: Record<string, unknown> | null): boolean =>
  pushTarget(type, data)?.screen !== 'notice';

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
      return t('Answer on Home');
    case 'bandFiles':
      return t('Open band files');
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
  if (data?.kind === 'join_request') return true;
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
export function navigateToNotificationTarget(target: ReturnType<typeof pushTarget>, bandId?: string, notificationId?: string): void {
  const detail = {
    ...(target ?? { screen: 'home' }),
    ...(target && bandId ? { bandId } : {}),
    ...(notificationId ? { notificationId } : {}),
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
  const text = body ?? '';
  const note = answerNote(data);
  if (!note || text.includes(note)) return text;
  return text ? `${text}\n“${note}”` : `“${note}”`;
}

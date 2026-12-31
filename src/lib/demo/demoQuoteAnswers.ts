/**
 * 294 (12-20 #142 #144 #161) in the demo, on the demo tables, with the server's rules: the band's
 * record of a client's answer (bw_quote_mark_outcome), its Undo (bw_quote_outcome_undo) and Event
 * Detail's "Revert to quote" (bw_event_revert_to_quote). The e2e suite goes through these.
 */
import type { Row } from './seed';

export interface DemoQuoteAnswerCtx {
  table: (name: string) => Row[];
  persist: () => void;
  uuid: () => string;
  uid: string;
  isAdmin: (bandId: string) => boolean;
}

type Result = { handled: boolean; data?: unknown; error?: { message: string; code: string } };

const lower = (v: unknown) => String(v ?? '').toLowerCase();
const OPEN = ['sent', 'viewed', 'negotiating'];

const gigOf = (ctx: DemoQuoteAnswerCtx, q: Row): Row | undefined =>
  ctx.table('events').find((e) => e.band_id === q.band_id && (e.id === q.converted_to_event_id || e.quote_id === q.id));

/** The client's own yes on their page: the link says accepted, and its last "accepted" had no band member as actor. */
const clientSaidYes = (ctx: DemoQuoteAnswerCtx, quoteId: string) => {
  const link = ctx.table('quote_links').find((l) => l.quote_id === quoteId);
  if (link?.status !== 'accepted') return false;
  const last = ctx.table('quote_activity')
    .filter((a) => a.quote_id === quoteId && a.kind === 'accepted')
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
  return !last || !last.actor_id;
};

/**
 * 367 in the demo: another client name (spaces and letter case are none) on a quote already sent
 * gives the client a new link, empty and still to send, as the server does with the save itself.
 * An accepted quote keeps its link and its acceptance.
 */
export function demoNewClientName(ctx: Pick<DemoQuoteAnswerCtx, 'table' | 'uuid' | 'uid'>, before: Row, q: Row): void {
  const bare = (v: unknown) => lower(v).replace(/\s/g, '');
  const was = bare(before.client_name);
  const links = ctx.table('quote_links');
  const l = links.find((x) => x.quote_id === q.id);
  if (!l || !was || was === 'client' || was === bare(q.client_name) || l.status === 'accepted' || lower(before.status) === 'accepted') return;
  if (l.status === 'draft' && !l.sent_at && !['sent', 'viewed', 'negotiating', 'declined'].includes(lower(before.status))) return;
  const now = new Date().toISOString();
  ctx.table('quote_link_retired').push({ link_id: l.id, quote_id: l.quote_id, band_id: l.band_id, token: l.token, status: l.status, sent_at: l.sent_at ?? null });
  const link: Row = {
    id: ctx.uuid(), quote_id: q.id, band_id: l.band_id, token: (ctx.uuid() + ctx.uuid()).replace(/-/g, ''), lang: l.lang, version: l.version,
    snapshot: null, pdf_url: null, pdf_version: null, status: 'draft', sent_at: null, first_viewed_at: null, responded_at: null,
    accepted_name: null, accepted_version: null, decline_reason: null, revoked_at: null, created_at: now, updated_at: now,
    balance: null, balance_version: 0, balance_at: null, balance_sent_at: null, balance_paid_at: null,
  };
  links.splice(links.indexOf(l), 1, link);
  ctx.table('quote_activity').push({ id: ctx.uuid(), quote_id: q.id, band_id: l.band_id, kind: 'link_rotated', channel: null, version: l.version, body: 'recipient_changed', actor_id: ctx.uid, created_at: now });
  if (['sent', 'viewed', 'negotiating', 'declined'].includes(lower(q.status))) {
    Object.assign(q, { status: 'draft', sent_at: null, viewed_at: null, responded_at: null, response_type: null, rejection_reason: null });
  }
}

function mark(ctx: DemoQuoteAnswerCtx, args: Row): Result {
  const q = ctx.table('quotes').find((x) => x.id === args.p_quote_id);
  if (!q || !ctx.isAdmin(q.band_id)) return { handled: true, error: { message: 'Not allowed', code: '42501' } };
  const outcome = lower(args.p_outcome);
  if (outcome !== 'accepted' && outcome !== 'declined') return { handled: true, error: { message: 'Outcome must be accepted or declined', code: '22023' } };
  if (!OPEN.includes(lower(q.status))) return { handled: true, error: { message: 'This quote was answered meanwhile', code: 'BWQ21' } };
  const reason = String(args.p_reason ?? '').trim().slice(0, 1000) || null;
  const now = new Date().toISOString();
  const before = { status: q.status ?? null, responded_at: q.responded_at ?? null, response_type: q.response_type ?? null, accepted_at: q.accepted_at ?? null, rejection_reason: q.rejection_reason ?? null };
  q.status = outcome;
  q.responded_at = now;
  q.response_type = outcome;
  if (outcome === 'accepted') q.accepted_at = now;
  else q.rejection_reason = reason;
  q.updated_at = now;

  const l = ctx.table('quote_links').find((x) => x.quote_id === q.id);
  let linkBefore: Row | null = null;
  let activityId: string | null = null;
  if (l && l.status !== 'draft' && l.status !== 'accepted' && l.status !== outcome) {
    linkBefore = { status: l.status, responded_at: l.responded_at ?? null, decline_reason: l.decline_reason ?? null, accepted_client_name: l.accepted_client_name ?? null };
    l.status = outcome;
    l.responded_at = now;
    l.updated_at = now;
    if (outcome === 'accepted') {
      l.accepted_name = q.client_name || null;
      l.accepted_client_name = q.client_name || null;
      l.accepted_version = l.version;
      l.accepted_snapshot = l.snapshot ?? null;
      l.decline_reason = null;
    } else l.decline_reason = reason;
  }
  // As the server: the history row is the step's own, with a client page or without one (it says which admin wrote the answer).
  activityId = ctx.uuid();
  ctx.table('quote_activity').push({ id: activityId, quote_id: q.id, band_id: q.band_id, kind: outcome, channel: null, version: l?.version ?? null, body: outcome === 'accepted' ? (q.client_name || null) : reason, actor_id: ctx.uid, created_at: now });

  const g = gigOf(ctx, q);
  let gig: Row | null = null;
  let eventBefore: Row | null = null;
  if (g) {
    const st = lower(g.status);
    const was = { id: g.id, status: st, fee: g.fee ?? null, currency: g.currency ?? null };
    let confirmed = st === 'confirmed' || st === 'completed';
    let confirmedHere = false;
    if (outcome === 'accepted' && !confirmed && ['tentative', 'quoted', 'quote'].includes(st)) {
      g.status = 'confirmed';
      if (q.total != null) g.fee = q.total;
      if (/^[A-Za-z]{3}$/.test(String(q.currency || ''))) g.currency = String(q.currency).toUpperCase();
      g.updated_at = now;
      confirmed = true;
      confirmedHere = true;
    }
    // Why a yes cannot confirm it, when it never can (the server's reason).
    const reason = outcome === 'accepted' && !confirmed
      ? (['cancelled', 'canceled'].includes(st) ? 'cancelled' : !['tentative', 'quoted', 'quote'].includes(st) ? 'not_on_hold' : null)
      : null;
    // As the server: only a yes confirms; a decline says "not confirmed" whatever the gig is.
    gig = { event_id: g.id, confirmed: outcome === 'accepted' ? confirmed : false, failed: null, reason };
    // The gig as this step left it: its Undo is refused once it is anything else.
    eventBefore = { ...was, at: g.updated_at ?? null, status_after: lower(g.status), confirmed_here: confirmedHere };
  }
  // As the server (review 4): the before-state is kept on the demo's own side (a table the app never reads);
  // the app's record names the step and carries only what the screen shows.
  const record = { outcome, at: now, quote: before, link: linkBefore, activity_id: activityId, event: eventBefore };
  const store = ctx.table('quote_outcome_undo');
  for (let i = store.length - 1; i >= 0; i--) if (Date.parse(String(store[i].created_at)) < Date.now() - 60 * 60 * 1000) store.splice(i, 1);
  store.push({ activity_id: activityId, quote_id: q.id, band_id: q.band_id, actor_id: ctx.uid, created_at: now, record });
  ctx.persist();
  return {
    handled: true,
    data: {
      quote: { ...q },
      gig,
      undo: { outcome, at: now, activity_id: activityId, quote: { status: before.status }, event: eventBefore ? { id: (eventBefore as Row).id } : null },
    },
  };
}

function undo(ctx: DemoQuoteAnswerCtx, args: Row): Result {
  const q = ctx.table('quotes').find((x) => x.id === args.p_quote_id);
  if (!q || !ctx.isAdmin(q.band_id)) return { handled: true, error: { message: 'Not allowed', code: '42501' } };
  const given = (args.p_undo && typeof args.p_undo === 'object' ? args.p_undo : null) as Row | null;
  if (!given || !given.activity_id) return { handled: true, error: { message: 'Nothing to undo', code: '22023' } };
  // The before-state is the server's, never the app's: only the history row's id is read from the app's record.
  const store = ctx.table('quote_outcome_undo');
  const kept = store.find((r) => r.activity_id === given.activity_id && r.quote_id === q.id && r.band_id === q.band_id && r.actor_id === ctx.uid);
  if (!kept) return { handled: true, data: { undone: false, reason: 'changed' } };
  // An Undo is for a tap made by mistake: not 10 minutes later (281's window).
  if (Date.now() - Date.parse(String(kept.created_at)) > 10 * 60 * 1000) return { handled: true, data: { undone: false, reason: 'too_late' } };
  const u = kept.record as Row;
  const b = (u.quote && typeof u.quote === 'object' ? u.quote : null) as Row | null;
  const outcome = lower(u.outcome);
  if (!b || !['accepted', 'declined'].includes(outcome) || !OPEN.includes(lower(b.status))) {
    return { handled: true, error: { message: 'Nothing to undo', code: '22023' } };
  }
  const l = ctx.table('quote_links').find((x) => x.quote_id === q.id);
  const bl = (u.link && typeof u.link === 'object' ? u.link : null) as Row | null;
  const be = (u.event && typeof u.event === 'object' ? u.event : null) as Row | null;
  const g = be ? ctx.table('events').find((e) => e.id === be.id && e.band_id === q.band_id) : undefined;
  // The record comes from the app: checked against the quote, its page, its history and its gig as they are now.
  const lastOfKind = ctx.table('quote_activity')
    .filter((a) => a.quote_id === q.id && a.kind === outcome)
    .sort((a, b2) => String(b2.created_at).localeCompare(String(a.created_at)))[0];
  const stepRow = ctx.table('quote_activity').find((a) => a.id === u.activity_id && a.quote_id === q.id && a.kind === outcome && a.created_at === u.at && a.actor_id === ctx.uid && a.actor_id);
  const changed =
    !stepRow ||
    // "Confirmed here" is the step's to say: the gig carries the step's own time.
    (!!be && be.confirmed_here === true && (!g || (g.updated_at ?? null) !== u.at)) ||
    lower(q.status) !== outcome || (q.responded_at ?? null) !== u.at || (q.updated_at ?? null) !== u.at ||
    clientSaidYes(ctx, q.id) || (lastOfKind && !lastOfKind.actor_id) ||
    (bl && (!l || l.status !== outcome || (l.responded_at ?? null) !== u.at)) ||
    (!bl && l && l.status === outcome) ||
    (be && (!g || lower(g.status) !== lower(be.status_after ?? 'confirmed') || (g.updated_at ?? null) !== be.at || gigOf(ctx, q)?.id !== g.id)) ||
    (!be && gigOf(ctx, q));
  if (changed) return { handled: true, data: { undone: false, reason: 'changed' } };

  q.status = lower(b.status);
  q.responded_at = b.responded_at ?? null;
  q.response_type = b.response_type || null;
  q.accepted_at = b.accepted_at ?? null;
  q.rejection_reason = b.rejection_reason ?? null;
  q.updated_at = new Date().toISOString();
  if (bl && l) {
    const st = lower(bl.status);
    l.status = ['sent', 'viewed', 'discussing', 'declined'].includes(st) ? st : l.first_viewed_at ? 'viewed' : 'sent';
    l.responded_at = bl.responded_at ?? null;
    l.decline_reason = bl.decline_reason ?? null;
    l.accepted_name = null;
    l.accepted_version = null;
    l.accepted_snapshot = null;
    l.accepted_client_name = bl.accepted_client_name ?? null;
    l.updated_at = new Date().toISOString();
  }
  store.splice(store.indexOf(kept), 1);
  const acts = ctx.table('quote_activity');
  const i = acts.findIndex((a) => a.id === u.activity_id && a.quote_id === q.id);
  if (i >= 0) acts.splice(i, 1);
  if (be && g && be.confirmed_here === true) {
    g.status = ['quoted', 'quote'].includes(String(be.status)) ? be.status : 'tentative';
    // Its fee and currency as they were, a missing one included.
    if ('fee' in be) g.fee = be.fee ?? null;
    if ('currency' in be) {
      if (be.currency == null) g.currency = null;
      else if (/^[A-Za-z]{3}$/.test(String(be.currency))) g.currency = be.currency;
    }
    g.updated_at = new Date().toISOString();
  }
  ctx.persist();
  return { handled: true, data: { undone: true, quote: { ...q } } };
}

function revert(ctx: DemoQuoteAnswerCtx, args: Row): Result {
  const g = ctx.table('events').find((e) => e.id === args.p_event_id);
  if (!g || !ctx.isAdmin(g.band_id)) return { handled: true, error: { message: 'Only band admins can change a gig', code: '42501' } };
  const st = lower(g.status);
  const refuse = (reason: string): Result => ({ handled: true, data: { event_id: g.id, undone: false, reason } });
  if (st === 'completed') return refuse('played');
  if (st !== 'confirmed') return refuse('not_confirmed');
  if (lower(g.payment_status) === 'paid') return refuse('paid');
  if (g.deposit_paid || lower(g.payment_status) === 'partial') return refuse('deposit_paid');
  g.status = 'tentative';
  g.updated_at = new Date().toISOString();
  let kept = false;
  const ofDate = (q: Row) => q.band_id === g.band_id && (q.converted_to_event_id === g.id || q.id === g.id || q.id === g.quote_id);
  for (const q of ctx.table('quotes').filter((x) => ofDate(x) && lower(x.status) === 'accepted' && gigOf(ctx, x)?.id === g.id)) {
    if (clientSaidYes(ctx, q.id)) {
      kept = true;
      continue;
    }
    q.status = q.viewed_at ? 'viewed' : q.sent_at ? 'sent' : 'draft';
    q.responded_at = null;
    q.response_type = null;
    q.accepted_at = null;
    const l = ctx.table('quote_links').find((x) => x.quote_id === q.id && x.status === 'accepted');
    if (l) {
      l.status = l.first_viewed_at ? 'viewed' : 'sent';
      l.responded_at = null;
      l.accepted_name = null;
      l.accepted_version = null;
    }
  }
  ctx.persist();
  return { handled: true, data: { event_id: g.id, undone: true, quote_kept: kept } };
}

export function demoQuoteAnswersRpc(fn: string, args: Row, ctx: DemoQuoteAnswerCtx): Result {
  if (fn === 'bw_quote_mark_outcome') return mark(ctx, args);
  if (fn === 'bw_quote_outcome_undo') return undo(ctx, args);
  if (fn === 'bw_event_revert_to_quote') return revert(ctx, args);
  return { handled: false };
}

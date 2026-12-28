/**
 * 352 in the demo, on the demo tables, with the server's rules: a change of an accepted quote (asked, answered by the
 * client or by phone, taken back), a second quote that takes the first one's place, a quote with money recorded that
 * isn't deleted.
 */
import type { Row } from './seed';

export interface DemoQuoteChangeCtx {
  table: (name: string) => Row[];
  persist: () => void;
  uuid: () => string;
  uid: string;
  isAdmin: (bandId: string) => boolean;
  /** The money columns of a gig after a change (338, bw_trg_event_paid_amount). */
  paid: (gig: Row, was: Row) => void;
  /** bw_quote_link_publish. */
  publish: (args: Row) => unknown;
}
type Result = { handled: boolean; data?: unknown; error?: { message: string; code: string; hint?: string } };

const low = (v: unknown) => String(v ?? '').toLowerCase();
const cents = (v: unknown) => Math.round((Number(v) || 0) * 100);
const off = (g?: Row) => ['cancelled', 'canceled'].includes(low(g?.status));
const fail = (code: string, message: string): Result => ({ handled: true, error: { message, code } });
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const gigOf = (ctx: DemoQuoteChangeCtx, q: Row): Row | undefined =>
  ctx.table('events').find((e) => e.band_id === q.band_id && e.id === q.converted_to_event_id) ?? ctx.table('events').find((e) => e.band_id === q.band_id && e.quote_id === q.id);
const log = (ctx: DemoQuoteChangeCtx, q: Row, kind: string, version: number, body: string | null, actor: string | null) =>
  ctx.table('quote_activity').push({ id: ctx.uuid(), quote_id: q.id, band_id: q.band_id, kind, channel: null, version, body, actor_id: actor, created_at: new Date().toISOString() });

/** The totals are the server's (183): in the demo, the page's, which the app works out the same way. */
function apply(ctx: DemoQuoteChangeCtx, q: Row, patch: Row, lineup: Row[] | null, page: Row) {
  const was = { ...q };
  const marks = patch.presentation ?? q.presentation;
  Object.assign(q, patch, {
    subtotal: page.subtotal, discount_amount: page.discount ?? 0, net_amount: page.net, vat_amount: page.vat ?? 0, total: page.total, deposit_amount: page.deposit?.amount ?? 0,
    presentation: marks && typeof marks === 'object' ? Object.fromEntries(Object.entries(marks).filter(([k]) => k !== 'acceptedAs')) : marks ?? null,
  });
  if (Array.isArray(lineup)) {
    const rows = ctx.table('quote_musicians');
    for (let i = rows.length - 1; i >= 0; i--) if (rows[i].quote_id === q.id) rows.splice(i, 1);
    for (const m of lineup) rows.push({ id: ctx.uuid(), quote_id: q.id, ...m });
  }
  const g = gigOf(ctx, q);
  if (!g) return;
  const gWas = { ...g };
  const move = (from: string, to: string) => {
    if (!same(q[from], was[from])) g[to] = q[from] ?? null;
  };
  move('total', 'fee');
  move('currency', 'currency');
  if (!g.deposit_paid) move('deposit_amount', 'deposit_amount');
  if (q.event_date) move('event_date', 'event_date');
  move('event_time_start', 'start_time');
  move('event_time_end', 'end_time');
  move('venue_name', 'venue_name');
  move('venue_address', 'venue_address');
  move('venue_city', 'venue_city');
  g.updated_at = new Date().toISOString();
  ctx.paid(g, gWas);
}

function close(ctx: DemoQuoteChangeCtx, q: Row, l: Row, action: string, name: string | null, reason: string | null, actor: string | null): boolean {
  const now = new Date().toISOString();
  const c = l.change as Row;
  if (action !== 'accept') {
    l.change = { ...c, patch: undefined, was: undefined, lineup: undefined, status: action === 'decline' ? 'declined' : 'withdrawn', reason, answered_at: now, by: actor ?? 'client' };
    l.snapshot = l.accepted_snapshot;
    log(ctx, q, action === 'decline' ? 'change_declined' : 'change_withdrawn', Number(c.version), reason, actor);
  } else {
    if (Object.entries(c.was as Row).some(([k, v]) => k !== 'presentation' && !same(q[k], v))) return false;
    const price = cents(c.snapshot.total) !== cents(l.accepted_snapshot?.total);
    apply(ctx, q, c.patch, c.lineup, c.snapshot);
    Object.assign(q, { accepted_at: now, responded_at: now });
    Object.assign(l, {
      accepted_snapshot: c.snapshot, snapshot: c.snapshot, accepted_version: c.version, accepted_name: name ?? l.accepted_name, responded_at: now,
      balance_sent: price ? null : l.balance_sent ?? null, change: { status: 'accepted', version: c.version, at: c.at, answered_at: now, by: actor ?? 'client' },
    });
    log(ctx, q, 'accepted', Number(c.version), name ?? q.client_name ?? null, actor);
  }
  q.updated_at = now;
  l.updated_at = now;
  return true;
}

function ask(ctx: DemoQuoteChangeCtx, args: Row): Result {
  const q = ctx.table('quotes').find((x) => x.id === args.p_quote_id);
  if (!q || !ctx.isAdmin(q.band_id)) return fail('42501', 'Not allowed');
  const g = gigOf(ctx, q);
  let l = ctx.table('quote_links').find((x) => x.quote_id === q.id);
  if (low(q.status) !== 'accepted') return fail('BWQ31', 'The quote is not accepted');
  if (args.p_read_at && q.updated_at && Date.parse(q.updated_at) !== Date.parse(args.p_read_at)) return fail('BWQ36', 'The quote was changed meanwhile');
  if (l?.revoked_at && !args.p_said) return fail('BWQ33', 'The link is turned off');
  if (off(g)) return fail('BWQ32', 'The gig is cancelled');
  if (low(g?.payment_status) === 'paid' && cents(args.p_snapshot.total) !== cents(q.total)) return fail('BWQ35', 'The gig is paid in full');
  if (args.p_said && l?.status !== 'accepted') {
    apply(ctx, q, args.p_patch, args.p_lineup, args.p_snapshot);
    const now = new Date().toISOString();
    Object.assign(q, { accepted_at: now, responded_at: now, updated_at: now });
    log(ctx, q, 'accepted', l?.version ?? 1, q.client_name ?? null, ctx.uid);
    ctx.persist();
    return { handled: true, data: { done: true } };
  }
  if (l?.status !== 'accepted') {
    ctx.publish({ p_quote_id: q.id, p_snapshot: args.p_current, p_lang: args.p_lang });
    l = ctx.table('quote_links').find((x) => x.quote_id === q.id)!;
    Object.assign(l, { status: 'accepted', sent_at: l.sent_at ?? new Date().toISOString(), responded_at: q.responded_at ?? new Date().toISOString(), accepted_name: q.client_name ?? null, accepted_version: l.version, accepted_snapshot: args.p_current });
  }
  // The seed's accepted link keeps a title for a page: what the client accepted is the quote as it stands, same version.
  l.accepted_snapshot ??= args.p_current;
  if (same(l.accepted_snapshot, args.p_snapshot)) return fail('BWQ34', 'Nothing the client sees changes');
  ctx.publish({ p_quote_id: q.id, p_snapshot: args.p_snapshot, p_lang: args.p_lang });
  l.change = {
    status: 'asked', version: l.version, snapshot: args.p_snapshot, patch: args.p_patch, was: Object.fromEntries(Object.keys(args.p_patch).map((k) => [k, q[k] ?? null])),
    lineup: Array.isArray(args.p_lineup) ? args.p_lineup : null, at: new Date().toISOString(), asked_by: ctx.uid,
  };
  if (args.p_said) close(ctx, q, l, 'accept', null, null, ctx.uid);
  ctx.persist();
  return { handled: true, data: { token: l.token, version: l.version, done: !!args.p_said } };
}

function answer(ctx: DemoQuoteChangeCtx, args: Row, client: boolean): Result {
  const l = ctx.table('quote_links').find((x) => (client ? x.token === args.p_token : x.quote_id === args.p_quote_id));
  const q = l && ctx.table('quotes').find((x) => x.id === l.quote_id);
  if (!l || !q || (!client && !ctx.isAdmin(q.band_id))) return client ? { handled: true, data: null } : fail('42501', 'Not allowed');
  if (l.change?.status !== 'asked' || Number(l.change.version) !== Number(args.p_version)) return { handled: true, data: { done: false, reason: 'changed' } };
  const done = close(ctx, q, l, args.p_action, client ? args.p_name : null, client ? args.p_reason ?? null : null, client ? null : ctx.uid);
  ctx.persist();
  return { handled: true, data: { done, reason: done ? null : 'stale' } };
}

function replace(ctx: DemoQuoteChangeCtx, args: Row): Result {
  const quotes = ctx.table('quotes');
  const next = quotes.find((x) => x.id === args.p_quote_id);
  if (!next || !ctx.isAdmin(next.band_id)) return fail('42501', 'Not allowed');
  const first = quotes.find((x) => x.id === args.p_first_id && x.band_id === next.band_id);
  const no = (reason: string): Result => ({ handled: true, data: { done: false, reason } });
  if (!first || low(next.status) !== 'accepted' || low(first.status) !== 'accepted') return no('changed');
  const [own, gig] = [gigOf(ctx, next), gigOf(ctx, first)];
  if (off(gig)) return no('changed');
  if (own && gig && own.id !== gig.id && (own.deposit_paid || ['paid', 'partial'].includes(low(own.payment_status)) || Number(own.paid_amount) > 0)) return no('money_on_both');
  if (low(gig?.payment_status) === 'paid' && cents(next.total) !== cents(first.total)) return no('paid_in_full');
  const now = new Date().toISOString();
  const links = ctx.table('quote_links');
  const [firstLink, link] = [links.find((l) => l.quote_id === first.id), links.find((l) => l.quote_id === next.id)];
  Object.assign(first, { status: 'archived', converted_to_event_id: null, event_id: null, updated_at: now });
  if (firstLink) firstLink.revoked_at ??= now;
  log(ctx, first, 'link_revoked', firstLink?.version ?? 1, null, ctx.uid);
  if (gig) {
    const was = { ...gig };
    Object.assign(next, { converted_to_event_id: gig.id, updated_at: now });
    Object.assign(gig, {
      quote_id: next.id, status: ['tentative', 'quoted', 'quote'].includes(low(gig.status)) ? 'confirmed' : gig.status, fee: next.total ?? gig.fee, currency: next.currency ?? gig.currency,
      deposit_amount: gig.deposit_paid ? gig.deposit_amount : next.deposit_amount, title: gig.title === first.event_name ? next.event_name ?? gig.title : gig.title,
      event_date: next.event_date ?? gig.event_date, start_time: next.event_time_start ?? gig.start_time, end_time: next.event_time_end ?? gig.end_time, updated_at: now,
      ...(next.venue_name ? { venue_name: next.venue_name, venue_address: next.venue_address ?? null, venue_city: next.venue_city ?? null } : {}),
    });
    ctx.paid(gig, was);
    if (own && own.id !== gig.id) {
      for (const c of ctx.table('contracts')) if (c.event_id === own.id) c.event_id = gig.id;
      const events = ctx.table('events');
      events.splice(events.indexOf(own), 1);
    }
    if (link && Number(firstLink?.deposit_received_amount) > 0) Object.assign(link, { deposit_received_amount: firstLink!.deposit_received_amount, deposit_received_currency: firstLink!.deposit_received_currency });
    if (gig.deposit_paid) {
      const how = ctx.table('quote_activity').filter((a) => a.quote_id === first.id && a.kind === 'deposit_received').slice(-1)[0];
      log(ctx, next, 'deposit_received', link?.version ?? 1, how?.body ?? null, ctx.uid);
    }
  }
  ctx.persist();
  return { handled: true, data: { done: true, event_id: gig?.id ?? own?.id ?? null } };
}

/** 352: money is recorded on it, on its page or on its gig. */
export function demoQuoteHasMoney(table: (name: string) => Row[], q: Row): boolean {
  return (
    table('quote_links').some((l) => l.quote_id === q.id && (Number(l.deposit_received_amount) > 0 || l.balance_paid_at)) ||
    table('events').some((e) => e.band_id === q.band_id && (e.id === q.converted_to_event_id || e.quote_id === q.id) && Number(e.kept_amount ?? 1) > 0 && (e.deposit_paid || low(e.payment_status) === 'paid'))
  );
}

export function demoQuoteChangeRpc(fn: string, args: Row, ctx: DemoQuoteChangeCtx): Result {
  if (fn === 'bw_quote_change_ask') return ask(ctx, args);
  if (fn === 'bw_quote_change_settle') return answer(ctx, args, false);
  if (fn === 'bw_quote_change_respond') return answer(ctx, args, true);
  if (fn === 'bw_quote_replace') return replace(ctx, args);
  return { handled: false };
}

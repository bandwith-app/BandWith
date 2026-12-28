/**
 * 352 in the demo, on the demo tables, with the server's rules: a change of an accepted quote (asked, answered by the
 * client or by phone, taken back), a second quote that takes the first one's place, a quote with money recorded that
 * isn't deleted.
 */
import { balanceDayMoved } from '../../../supabase/functions/_shared/quote-money';
import { previousOtherReceived } from '@/lib/otherReceived';
import { withoutCopy } from '@/lib/quoteCopyTitle';
import type { ClientBalance } from '@/quote/types';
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
/** As findFirstQuote and the server: the same email, else, with none on one of the two, the same name. */
const plain = (v: unknown) => low(v).replace(/\s+/g, ' ').trim();
const sameClient = (a: Row, b: Row) =>
  plain(a.client_email) && plain(b.client_email) ? plain(a.client_email) === plain(b.client_email) : !!plain(a.client_name) && plain(a.client_name) !== 'client' && plain(a.client_name) === plain(b.client_name);
const log = (ctx: DemoQuoteChangeCtx, q: Row, kind: string, version: number, body: string | null, actor: string | null) =>
  ctx.table('quote_activity').push({ id: ctx.uuid(), quote_id: q.id, band_id: q.band_id, kind, channel: null, version, body, actor_id: actor, created_at: new Date().toISOString() });

/** bw_quote_other_received: what was typed as paid besides the deposit is written only on the balance sent. */
const otherIn = (l?: Row) => previousOtherReceived((l?.balance_sent ?? null) as ClientBalance | null);
/** bw_quote_other_on: the day it was recorded. */
export const demoOtherOn = (l: Row | null | undefined, activity: readonly Row[]): string | null => {
  if (!l || !(otherIn(l) > 0)) return null;
  const asked = activity.filter((a) => a.quote_id === l.quote_id && ['balance_requested', 'balance_updated'].includes(String(a.kind))).map((a) => String(a.created_at)).sort().pop();
  return l.balance_sent.otherOn ?? (String(asked ?? l.balance_sent_at ?? '').slice(0, 10) || null);
};
/** 352's line in bw_quote_link_mark_sent: a yes given by phone before the page went out has nothing to ask the client. */
export const demoPageOut = (l: Row, q: Row | null | undefined): void => {
  if (l.status === 'accepted' || low(q?.status) !== 'accepted') return;
  Object.assign(l, {
    status: 'accepted', responded_at: q!.accepted_at ?? q!.responded_at ?? new Date().toISOString(), accepted_name: q!.client_name ?? null, accepted_version: l.version, accepted_snapshot: l.snapshot ?? null,
    accepted_pdf_url: l.pdf_version === l.version ? l.pdf_url ?? null : null, decline_reason: null,
  });
};
/** bw_quote_deposit_in. */
const depositIn = (g?: Row, l?: Row) => {
  const got = g ? (g.deposit_paid ? Number(l?.deposit_received_amount ?? g.deposit_amount) || 0 : 0) : Number(l?.deposit_received_amount) || 0;
  return g?.kept_amount == null ? got : Math.min(got, Number(g.kept_amount));
};
/** bw_quote_balance_again: the balance at a price it wasn't asked at. What was received stays on it; nobody has asked for it yet. */
const balanceAgain = (sent: Row | null | undefined, total: number, deposit: number): Row => {
  if (!sent) return { balance_sent: null, balance_sent_at: null, balance_send_pending: null };
  const other = previousOtherReceived(sent as unknown as ClientBalance);
  const { pdfUrl: _pdf, ...rest } = sent;
  return { balance_sent: { ...rest, total, other, amount: Math.max(0, cents(total) - cents(deposit) - cents(other)) / 100, amountLabel: '' }, balance_sent_at: null, balance_send_pending: null };
};

/** 352's bw_quote_balance_day: the day to pay the balance by goes with the gig. Paid: only what it was picked as is written. */
export function demoBalanceDay(table: (name: string) => Row[], quoteId: unknown, gig: Row | undefined, from: string, to: string): void {
  const l = table('quote_links').find((x) => x.quote_id === quoteId);
  if (!l) return;
  const paid = !!l.balance_paid_at || low(gig?.payment_status) === 'paid';
  const moved = (b: Row | null | undefined) => {
    const { due, rule } = balanceDayMoved(b, from, to);
    if (!b || !rule) return b;
    if (paid || due === b.dueDate) return { ...b, dueRule: rule };
    const { pdfUrl: _pdf, ...rest } = b;
    return { ...rest, dueRule: rule, dueDate: due };
  };
  for (const k of ['balance', 'balance_sent']) if (l[k]) l[k] = moved(l[k]);
  const before = l.balance_send_pending?.before;
  if (before?.sent) before.sent = moved(before.sent);
}
/** The triggers themselves: any write that moves a gig, or says it isn't paid any more. */
export function demoGigDayMoved(table: (name: string) => Row[], was: Row, gig: Row): void {
  const [from, to] = [was, gig].map((e) => String(e.event_date ?? '').slice(0, 10));
  if (!from || !to || (from === to && !(low(was.payment_status) === 'paid' && low(gig.payment_status) !== 'paid'))) return;
  for (const q of table('quotes')) if (q.id === gig.quote_id || q.converted_to_event_id === gig.id) demoBalanceDay(table, q.id, gig, from, to);
}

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
  if (!g) {
    if (q.event_date && was.event_date) demoBalanceDay(ctx.table, q.id, g, was.event_date, q.event_date);
    return;
  }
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
  // The name too, unless the band gave the gig its own.
  if (!same(q.event_name, was.event_name) && String(g.title ?? '').trim() === String(was.event_name || was.client_name || '').trim()) g.title = q.event_name || q.client_name || g.title;
  g.updated_at = new Date().toISOString();
  ctx.paid(g, gWas);
  demoGigDayMoved(ctx.table, gWas, g);
}

function close(ctx: DemoQuoteChangeCtx, q: Row, l: Row, action: string, name: string | null, reason: string | null, actor: string | null): boolean {
  const now = new Date().toISOString();
  const c = l.change as Row;
  if (action !== 'accept') {
    l.change = { ...c, patch: undefined, was: undefined, lineup: undefined, status: action === 'decline' ? 'declined' : 'withdrawn', reason, answered_at: now, by: actor ?? 'client' };
    // The PDF of what they accepted, kept when the change was asked.
    Object.assign(l, { snapshot: l.accepted_snapshot, pdf_url: l.accepted_pdf_url ?? null, pdf_version: l.accepted_pdf_url ? l.version : null });
    log(ctx, q, action === 'decline' ? 'change_declined' : 'change_withdrawn', Number(c.version), reason, actor);
  } else {
    if (Object.entries(c.was as Row).some(([k, v]) => k !== 'presentation' && !same(q[k], v))) return false;
    const price = cents(c.snapshot.total) !== cents(l.accepted_snapshot?.total);
    apply(ctx, q, c.patch, c.lineup, c.snapshot);
    Object.assign(q, { accepted_at: now, responded_at: now });
    Object.assign(l, {
      accepted_snapshot: c.snapshot, snapshot: c.snapshot, accepted_version: c.version, accepted_name: name ?? l.accepted_name, responded_at: now,
      // The PDF that asked for this yes says "Accept, by": from now on the page itself is the paper.
      accepted_pdf_url: null, pdf_url: null, pdf_version: null,
      ...(price ? balanceAgain(l.balance_sent, Number(c.snapshot.total) || 0, depositIn(gigOf(ctx, q), l)) : {}), change: { status: 'accepted', version: c.version, at: c.at, answered_at: now, by: actor ?? 'client' },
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
  if ((low(g?.payment_status) === 'paid' || l?.balance_paid_at) && cents(args.p_snapshot.total) !== cents(q.total)) return fail('BWQ35', 'The gig is paid in full');
  const inHand = depositIn(g, l) + otherIn(l);
  if (cents(args.p_snapshot.total) !== cents(q.total) && cents(args.p_snapshot.total) < cents(inHand)) return fail('BWQ37', 'Less than what the client has paid');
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
  if (l.change?.status !== 'asked') l.accepted_pdf_url = l.pdf_version === l.version ? l.pdf_url ?? null : null;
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
  if (!next.event_date || next.event_date !== first.event_date || !sameClient(next, first)) return no('not_same');
  const gig = gigOf(ctx, first);
  const its = gigOf(ctx, next);
  const own = its?.id === gig?.id ? undefined : its;
  if (off(gig)) return no('changed');
  const links = ctx.table('quote_links');
  const [firstLink, link] = [links.find((l) => l.quote_id === first.id), links.find((l) => l.quote_id === next.id)];
  const has = (g?: Row, l?: Row) => !!g?.deposit_paid || ['paid', 'partial'].includes(low(g?.payment_status)) || Number(g?.paid_amount) > 0 || Number(l?.deposit_received_amount) > 0 || !!l?.balance_paid_at || otherIn(l) > 0;
  const [firstIn, ownIn] = [has(gig, firstLink), (!gig || its?.id !== gig.id) && has(own, link)];
  if (ownIn && firstIn) return no('money_on_both');
  if (ownIn && gig) return no('money_on_copy');
  if ((low(gig?.payment_status) === 'paid' || firstLink?.balance_paid_at) && cents(next.total) !== cents(first.total)) return no('paid_in_full');
  if (firstIn && low(next.currency) !== low(firstLink?.deposit_received_currency ?? first.currency)) return no('other_currency');
  const people = ctx.table('event_members');
  if (gig && own && people.some((m) => m.event_id === own.id && m.paid_at)) return no('fee_paid_on_copy');
  const rooms = new Set(own ? ctx.table('chats').filter((c) => c.event_id === own.id).map((c) => c.id) : []);
  if (gig && ctx.table('messages').some((m) => rooms.has(m.chat_id) && m.sender_id && !m.deleted)) return no('chat_on_copy');
  const now = new Date().toISOString();
  // The copy's title: the first one's (352's bw_352_title).
  const was = String(next.event_name ?? '');
  const title = withoutCopy(was) === was ? null : withoutCopy(String(first.event_name ?? '')) || withoutCopy(was);
  if (title) {
    next.event_name = title;
    for (const s of [link?.snapshot, link?.accepted_snapshot]) if (s?.title) s.title = title;
    if (link) Object.assign(link, { pdf_url: null, pdf_version: null, accepted_pdf_url: null });
    for (const c of ctx.table('contracts')) if (own && c.event_id === own.id && c.status !== 'signed') Object.assign(c, { title: String(c.title ?? '').replace(was, title), event_name: c.event_name === was ? title : c.event_name });
    if (!gig && own && own.title === was) own.title = title;
  }
  Object.assign(first, { status: 'archived', converted_to_event_id: null, event_id: null, updated_at: now });
  if (firstLink) firstLink.revoked_at ??= now;
  log(ctx, first, 'link_revoked', firstLink?.version ?? 1, null, ctx.uid);
  if (gig) {
    const was = { ...gig };
    Object.assign(next, { converted_to_event_id: gig.id, updated_at: now });
    Object.assign(gig, {
      quote_id: next.id, status: ['tentative', 'quoted', 'quote'].includes(low(gig.status)) ? 'confirmed' : gig.status, fee: next.total ?? gig.fee, currency: next.currency ?? gig.currency,
      deposit_amount: gig.deposit_paid ? gig.deposit_amount : next.deposit_amount, title: withoutCopy(String((gig.title === first.event_name ? next.event_name : null) ?? gig.title ?? '')),
      event_date: next.event_date ?? gig.event_date, start_time: next.event_time_start ?? gig.start_time, end_time: next.event_time_end ?? gig.end_time, updated_at: now,
      ...(next.venue_name ? { venue_name: next.venue_name, venue_address: next.venue_address ?? null, venue_city: next.venue_city ?? null } : {}),
    });
    ctx.paid(gig, was);
    if (own) {
      for (const m of people.filter((x) => x.event_id === own.id)) {
        const there = people.find((x) => x.event_id === gig.id && x.user_id === m.user_id);
        if (!there) people.push({ ...m, id: ctx.uuid(), event_id: gig.id });
        else if (m.responded_at && String(m.responded_at) > String(there.responded_at ?? '')) Object.assign(there, { status: m.status, responded_at: m.responded_at, decline_reason: m.decline_reason ?? null });
      }
      for (let i = people.length - 1; i >= 0; i--) if (people[i].event_id === own.id) people.splice(i, 1);
      for (const t of ['contracts', 'deputy_requests', 'transactions', 'rehearsal_tasks', 'tasks']) for (const c of ctx.table(t)) if (c.event_id === own.id) c.event_id = gig.id;
      for (const e of ctx.table('events')) if (e.for_event_id === own.id) e.for_event_id = gig.id;
      const events = ctx.table('events');
      events.splice(events.indexOf(own), 1);
    }
  } else if (firstIn && own) {
    const was = { ...own };
    Object.assign(own, { deposit_paid: true, deposit_amount: firstLink?.deposit_received_amount ?? first.deposit_amount ?? own.deposit_amount, payment_status: firstLink?.balance_paid_at ? 'paid' : 'partial', updated_at: now });
    ctx.paid(own, was);
  }
  if (firstIn) {
    // Paid besides the deposit: written on the page's balance, it goes on the copy's, with its day; asked again at another price.
    if (otherIn(firstLink) > 0) {
      let to = link;
      if (!to) links.push((to = { id: ctx.uuid(), quote_id: next.id, band_id: next.band_id, token: (ctx.uuid() + ctx.uuid()).replace(/-/g, ''), lang: firstLink!.lang ?? 'en', status: 'draft', version: 1, snapshot: null, created_at: now }));
      // At the same price, what they were asked goes on as asked.
      const same = !!firstLink!.balance_sent_at && cents(next.total) === cents(first.total);
      const otherOn = demoOtherOn(firstLink, ctx.table('quote_activity'));
      Object.assign(to, same ? { balance_sent: firstLink!.balance_sent, balance_sent_at: firstLink!.balance_sent_at, balance_paid_at: firstLink!.balance_paid_at ?? null, balance_send_pending: null } : balanceAgain(firstLink!.balance_sent, Number(next.total) || 0, depositIn(gig ?? own, firstLink)));
      to!.balance_sent = { ...to!.balance_sent, ...(otherOn ? { otherOn } : {}) };
    }
    if (link && Number(firstLink?.deposit_received_amount) > 0) Object.assign(link, { deposit_received_amount: firstLink!.deposit_received_amount, deposit_received_currency: firstLink!.deposit_received_currency });
    if (!gig || gig.deposit_paid) {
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
    table('quote_links').some((l) => l.quote_id === q.id && (Number(l.deposit_received_amount) > 0 || l.balance_paid_at || otherIn(l) > 0)) ||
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

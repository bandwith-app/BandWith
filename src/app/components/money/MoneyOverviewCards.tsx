import React, { useState } from 'react';
import { AlertTriangle, ChevronRight } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { Card } from '@/app/components/bw/Screen';
import { FoldCard } from '@/app/components/bw/FoldCard';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';
import { MetaLine } from '@/app/components/ui/MetaLine';
import { PillButton } from '@/app/components/bw/Form';
import { dateName, useT, intlLocale, t as tr } from '@/lib/i18n';
import { currencySymbol, getActiveSymbol } from '@/lib/currency';
import { moneyWithCents } from '@/lib/gigExpenses';
import { anyCents } from '@/lib/moneyTogether';
import { invoiceNumber } from '@/lib/invoice';
import { getLocale } from '@/lib/i18n';
import { yearParts } from '@/lib/moneyOverview';
import type { MoneyOverview, MusicianYear, OtherCurrencyTotals, OverviewGigLine, OwingClient, UnsettledGig, OverviewTotals } from '@/lib/moneyOverview';
import { DotAmount } from '@/app/components/strong/DotAmount';
import { useCardOpen } from '@/app/hooks/useCardOpen';
import { askWord, canAsk, useAskClient } from './useAskClient';
import { useMarkPaid } from './useMarkPaid';
import { EmptyState } from '@/app/components/ui/EmptyState';

/**
 * The cards of the money overview in Analytics (plan F6). Admins only: they
 * are mounted only for an admin, and their numbers come from
 * bw_money_overview, which refuses anyone else. Every amount is worked out
 * by src/lib/moneyOverview.ts and printed with two decimals.
 *
 * One total per currency (180): the band's currency in the six numbers, a
 * gig saved in another one counted apart, and every line in its own.
 */

/** As on the quotes and the payouts beside it: cents only when there are some; in the band's currency or, when given, the gig's own (180). */
export const overviewMoney = (v: number, currency?: string | null, cents = false): string =>
  `${Math.round(v * 100) < 0 ? '−' : ''}${moneyWithCents(Math.abs(v), currency ? currencySymbol(currency) : getActiveSymbol(), intlLocale(), cents)}`;

/** "$3,740.00 · €1,500.00": one sum per currency, the band's first (180). */
const sumsByCurrency = (items: { amount: number; currency: string | null }[]): string => {
  const sums = new Map<string, number>();
  for (const x of items) sums.set(x.currency ?? '', (sums.get(x.currency ?? '') ?? 0) + Math.round(x.amount * 100));
  return [...sums.entries()]
    .sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)))
    .map(([k, c]) => overviewMoney(c / 100, k || null))
    .join(' · ');
};

const shortDay = (ymd: string): string => {
  const [y, m, d] = ymd.split('-').map(Number);
  return dateName(new Date(y, (m || 1) - 1, d || 1), { month: 'short', day: 'numeric' });
};

export const FirstAmount: React.FC<{ total: string; otherTestId?: string }> = ({ total, otherTestId }) => {
  const [first, ...others] = total.split(' · ');
  return (
    <div className="pt-1 flex flex-col gap-2 min-w-0">
      <DotAmount text={first} size={52} className="bw-display-xl tabular-nums [overflow-wrap:anywhere]" />
      {others.length > 0 && <span data-testid={otherTestId} className="bw-h2 tabular-nums [overflow-wrap:anywhere]">{others.join(' · ')}</span>}
    </div>
  );
};

/** Two columns: a part of Money has the page beside the list to itself, and its name is that page's. */
export const OnItsPage = React.createContext(false);

/** One column again (the tablet turned, the Duo folded): the card that was being read beside the list is open. Its testId (an admin's, a member's). */
export const WasBeside = React.createContext<string[] | null>(null);
/** One column: the card opened to be read (or folded away), for when the screen has two. */
export const ReadCard = React.createContext<(testId: string, open: boolean) => void>(() => {});

/**
 * A part of Money: its name small, its total big. One total is the first thing on the page (what
 * clients owe, or what is owed to musicians when no client owes) and is in dots, the next one is second,
 * the rest is calm. In more than one currency the first one is in dots, the others are words under it.
 */
export const MoneyHead: React.FC<{ title: string; total?: string | null; rank?: 1 | 2 | 3 }> = ({ title, total, rank = 1 }) => {
  const alone = React.useContext(OnItsPage);
  if (alone && !total) return null;
  return (
    <div className="flex flex-col gap-1 min-w-0" data-testid="money-head">
      {!alone && <h2 className="bw-label-md">{title}</h2>}
      {total && (alone || rank === 1 ? <FirstAmount total={total} /> : <span className={cn('tabular-nums [overflow-wrap:anywhere]', rank === 2 ? 'bw-h2' : ROW_TITLE)}>{total}</span>)}
    </div>
  );
};

/** The card's title and, beside it, its year or its totals; 2-3 currencies wrap under the title on a narrow screen (review L3). */
const Head: React.FC<{ title: string; side?: React.ReactNode }> = ({ title, side }) => (
  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 min-w-0" data-testid="money-card-head">
    <h2 className="bw-label-md min-w-0 [overflow-wrap:anywhere]">{title}</h2>
    {side != null && <span className="bw-label-sm text-muted-foreground min-w-0 ml-auto text-right tabular-nums [overflow-wrap:anywhere]">{side}</span>}
  </div>
);

/**
 * A part of the money page: a card with its title, or (`fold`, the phone's "More tools")
 * one row with its name and its total, that opens in place.
 */
export const MoneyCard: React.FC<{ title: string; side?: React.ReactNode; fold?: boolean; testId?: string; children: React.ReactNode }> = ({ title, side, fold, testId, children }) => {
  const alone = React.useContext(OnItsPage);
  const read = React.useContext(WasBeside);
  const tell = React.useContext(ReadCard);
  return fold ? (
    <FoldCard bare defaultOpen={!!testId && !!read?.includes(testId)} onOpenChange={(open) => testId && tell(testId, open)} title={title} summary={side} testId={testId}>
      <div className="flex flex-col gap-4">{children}</div>
    </FoldCard>
  ) : (
    <Card className="p-5 gap-4" data-testid={testId}>
      {!alone && <Head title={title} side={side} />}
      {children}
    </Card>
  );
};

// ------------------------------------------------------------------ the six numbers

const Tile: React.FC<{ id: keyof OverviewTotals; label: string; value: number; hint?: string; currency?: string | null; cents?: boolean; testPrefix?: string }> = ({ id, label, value, hint, currency, cents, testPrefix = 'money-tile' }) => (
  <div
    data-testid={`${testPrefix}-${id}`}
    className="min-w-0 flex flex-col gap-1 px-3.5 py-3 rounded-[18px] bg-foreground/[0.06]"
  >
    <dt className="bw-label-sm [overflow-wrap:anywhere]">{label}</dt>
    <dd className="text-[19px] leading-6 font-bold tracking-[-0.01em] tabular-nums [overflow-wrap:anywhere]">{overviewMoney(value, currency, cents)}</dd>
    {hint && <dd className="bw-label-xs opacity-70 [overflow-wrap:anywhere]">{hint}</dd>}
  </div>
);

/** F2: the six numbers and the words under them add up as they read. */
const centsOf = (o: Pick<OverviewTotals, 'booked' | 'collected' | 'toCollect' | 'musicians' | 'expenses' | 'net'>) => anyCents([o.booked, o.collected, o.toCollect, o.musicians, o.expenses, o.net]);

/** Clients' money that no price has (kept of a cancelled gig, or paid over the price) is in the profit and not in "Booked": said, or they don't add up. */
const keptWords = (kept: number, currency?: string | null): string =>
  tr('Expected profit also includes {amount} from clients that isn’t in your prices: kept from canceled gigs, or paid over the price.', { amount: overviewMoney(kept, currency) });

/** The year in a line: "$8,400 booked · $5,200 collected". */
export const yearLine = ({ totals }: MoneyOverview): string => {
  const cents = centsOf(totals);
  return tr('{booked} booked · {collected} collected', { booked: overviewMoney(totals.booked, null, cents), collected: overviewMoney(totals.collected, null, cents) });
};

/** Booked · Collected · To collect · Musicians · Expenses · Expected profit. */
export const MoneyTilesCard: React.FC<{ overview: MoneyOverview; threeAcross?: boolean; fold?: boolean; children?: React.ReactNode }> = ({ overview, threeAcross, fold, children }) => {
  const t = useT();
  const { totals } = overview;
  const cents = centsOf(totals);
  const year = t('This year · {year}', { year: overview.year });
  return (
    <MoneyCard
      title={year}
      side={yearLine(overview)}
      fold={fold}
      testId="money-overview"
    >
      <dl data-large-stack className={cn('grid gap-2', threeAcross ? 'grid-cols-3' : 'grid-cols-2')}>
        <Tile id="booked" label={t('Booked', { context: 'money' })} value={totals.booked} cents={cents} />
        <Tile id="collected" label={t('Collected')} value={totals.collected} cents={cents} />
        <Tile id="toCollect" label={t('To collect')} value={totals.toCollect} cents={cents} />
        <Tile id="musicians" label={t('Musicians')} value={totals.musicians} cents={cents} />
        <Tile id="expenses" label={t('Expenses')} value={totals.expenses} cents={cents} />
        <Tile id="net" label={t('Expected profit')} value={totals.net} cents={cents} />
      </dl>
      {overview.otherTotals.map((o) => (
        <OtherCurrencyTiles key={o.currency} totals={o} threeAcross={threeAcross} />
      ))}
      <p className="bw-body-sm text-muted-foreground">
        {t('Gigs dated in {year}, paid or not. Expected profit = booked − musicians − expenses, once everyone has paid and been paid.', { year: overview.year })}
        {totals.otherExpenses > 0
          ? ` ${t('Expenses: {gigs} on gigs, {other} for the band.', { gigs: overviewMoney(totals.gigExpenses, null, cents), other: overviewMoney(totals.otherExpenses, null, cents) })}`
          : ''}
        {totals.kept > 0 ? ` ${keptWords(totals.kept)}` : ''}
      </p>
      {overview.noFee > 0 && (
        <p className="bw-body-sm text-foreground" data-testid="money-no-fee">
          {overview.noFee === 1
            ? t('1 gig has no fee yet: its costs are counted, its fee isn’t.')
            : t('{count} gigs have no fee yet: their costs are counted, their fees aren’t.', { count: overview.noFee })}
        </p>
      )}
      {children}
    </MoneyCard>
  );
};

/** The gigs saved in another currency than the band's (180): their own six numbers, never added to the band's. */
const OtherCurrencyTiles: React.FC<{ totals: OtherCurrencyTotals; threeAcross?: boolean }> = ({ totals: o, threeAcross }) => {
  const t = useT();
  const tile = { currency: o.currency, cents: centsOf(o), testPrefix: 'money-other' };
  return (
    <section className="flex flex-col gap-2 min-w-0" data-testid={`money-other-${o.currency}`}>
      <h3 className="bw-label-sm text-muted-foreground">{t('Gigs in {currency}, not in the totals above', { currency: o.currency })}</h3>
      <dl data-large-stack className={cn('grid gap-2', threeAcross ? 'grid-cols-3' : 'grid-cols-2')}>
        <Tile id="booked" label={t('Booked', { context: 'money' })} value={o.booked} {...tile} />
        <Tile id="collected" label={t('Collected')} value={o.collected} {...tile} />
        <Tile id="toCollect" label={t('To collect')} value={o.toCollect} {...tile} />
        <Tile id="musicians" label={t('Musicians')} value={o.musicians} {...tile} />
        <Tile id="expenses" label={t('Expenses')} value={o.expenses} {...tile} />
        <Tile id="net" label={t('Expected profit')} value={o.net} {...tile} />
      </dl>
      {o.kept > 0 && <p className="bw-body-sm text-muted-foreground">{keptWords(o.kept, o.currency)}</p>}
    </section>
  );
};

// ------------------------------------------------------------------ profit per gig

const SHOWN = 5;

/** One gig's profit; a tap opens the gig (178) when the screen can. */
const ProfitRow: React.FC<{ g: OverviewGigLine; onOpenEvent?: (eventId: string) => void }> = ({ g, onOpenEvent }) => {
  const t = useT();
  const title = g.title || t('Untitled');
  const card = useCardOpen(onOpenEvent ? () => onOpenEvent(g.id) : undefined, { asButton: !!onOpenEvent });
  // F2: the fee, what goes out and the profit add up as they read.
  const cents = anyCents([g.fee, g.musicians, g.expenses, g.profit]);
  const m = (v: number) => overviewMoney(v, g.currency, cents);
  return (
    <li className="min-w-0" data-testid="money-profit-row">
      {/* The list item stays a list item; the row inside is the button (screen readers, axe). */}
      <div {...(onOpenEvent ? card : {})} className="flex flex-col gap-1 min-w-0">
        <div className="flex items-baseline justify-between gap-3 min-w-0">
          <span className="bw-label-md line-clamp-2 [overflow-wrap:anywhere]">{title}</span>
          <span className="shrink-0 flex items-center gap-1">
            {/* No fee entered: no profit and no loss to tell. */}
            <span className="bw-label-md tabular-nums">{g.feeState === 'none' ? t('No fee set') : g.feeState === 'tbd' ? t('TBD') : m(g.profit)}</span>
            {onOpenEvent && <ChevronRight className="w-4 h-4 text-muted-foreground" aria-hidden />}
          </span>
        </div>
        <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
          {shortDay(g.date)} · {g.feeState === 'none' || g.feeState === 'tbd'
            ? t('Musicians {musicians}, expenses {expenses}', { musicians: m(g.musicians), expenses: m(g.expenses) })
            : t('Fee {fee} − musicians {musicians} − expenses {expenses}', { fee: m(g.fee), musicians: m(g.musicians), expenses: m(g.expenses) })}
        </p>
      </div>
    </li>
  );
};

export const ProfitPerGigCard: React.FC<{ gigs: OverviewGigLine[]; year: number; onOpenEvent?: (eventId: string) => void; fold?: boolean }> = ({ gigs, year, onOpenEvent, fold }) => {
  const t = useT();
  const [all, setAll] = useState(false);
  // The latest first: what just happened is what gets checked.
  const ordered = [...gigs].reverse();
  const rows = all ? ordered : ordered.slice(0, SHOWN);
  return (
    <MoneyCard title={t('Profit per gig')} side={fold && gigs.length > 0 ? (gigs.length === 1 ? t('{count} gig', { count: 1 }) : t('{count} gigs', { count: gigs.length })) : year} fold={fold} testId="money-profit">
      {gigs.length === 0 ? (
        <EmptyState bare>{t('No booked gigs this year yet.')}</EmptyState>
      ) : (
        <ul className="flex flex-col gap-4">
          {rows.map((g) => (
            <ProfitRow key={g.id} g={g} onOpenEvent={onOpenEvent} />
          ))}
        </ul>
      )}
      {gigs.length > SHOWN && (
        <PillButton variant="outline" size="sm" fullWidth={false} className="self-start" onClick={() => setAll((v) => !v)} aria-expanded={all}>
          {all ? t('Show fewer') : t('Show all {count}', { count: gigs.length })}
        </PillButton>
      )}
    </MoneyCard>
  );
};

// ------------------------------------------------------------------ clients who owe

const ROW_ACT = 'min-h-11 px-4 rounded-full bw-label-sm transition-transform active:scale-[var(--press-scale,0.97)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground';

/**
 * A client who owes. A tap anywhere on the row opens the gig (178), where the balance is
 * asked too. The button stays on a row with a quote to send the balance from, and on every one
 * whose gig has passed: with no quote, a message of the admin's own (RemindClientSheet) and
 * "Mark as paid". With no way to open the gig, the row does the same as its button.
 */
const OwingRow: React.FC<{ c: OwingClient; first: boolean; number: string | null; onAsk: (c: OwingClient) => void; onMarkPaid?: () => void; marking?: boolean; onOpenEvent?: (eventId: string) => void }> = ({ c, first, number, onAsk, onMarkPaid, marking, onOpenEvent }) => {
  const t = useT();
  const openGig = onOpenEvent ? () => onOpenEvent(c.eventId) : undefined;
  const card = useCardOpen(openGig ?? (() => onAsk(c)));
  const action = askWord(c, t);
  const asks = canAsk(c);
  const name = c.client || c.title || t('Untitled');
  return (
    <li {...card} className="flex flex-col px-4 py-3 min-w-0" data-testid="money-owing-row" data-late={c.late ? 'true' : 'false'}>
      <button
        type="button"
        data-card-primary
        onClick={openGig ?? (() => onAsk(c))}
        aria-label={openGig ? `${t('Open the gig')}: ${name}, ${overviewMoney(c.due, c.currency)}` : undefined}
        data-large-stack
        className="w-full min-w-0 min-h-11 flex items-start gap-3 text-left rounded-[16px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
      >
        <span className="flex-1 min-w-0 flex flex-col gap-1">
          <span className={cn('flex items-center gap-2 bw-label-xs', c.late ? 'text-foreground' : 'text-muted-foreground')}>
            {c.late ? <AlertTriangle aria-hidden className="w-3.5 h-3.5 shrink-0" /> : <span aria-hidden className="w-2 h-2 rounded-full shrink-0 bg-muted-foreground/60" />}
            {c.late
              ? c.daysLate === 1 ? t('{count} day late', { count: c.daysLate }) : t('{count} days late', { count: c.daysLate })
              : c.state === 'collect' ? t('Still to collect') : c.dueDate ? t('Due {date}', { date: shortDay(c.dueDate) }) : t('Coming up')}
            {c.asked ? ` · ${t('Asked')}` : ''}
          </span>
          <span className={cn(ROW_TITLE, 'line-clamp-2 [overflow-wrap:break-word]')}>{name}</span>
          <MetaLine
            className="bw-label-sm text-muted-foreground"
            text={[c.client ? c.title : null, number, c.late && c.dueDate ? t('Due {date}', { date: shortDay(c.dueDate) }) : c.dueDate ? null : shortDay(c.gigDate)].filter(Boolean).join(' · ')}
          />
        </span>
        <span className="shrink-0 flex items-center gap-1 pt-4 ml-auto">
          <span className="bw-label-md whitespace-nowrap tabular-nums">{overviewMoney(c.due, c.currency)}</span>
          {openGig && <ChevronRight className="w-5 h-5 text-muted-foreground" aria-hidden />}
        </span>
      </button>
      {(asks || onMarkPaid) && (
        <span className="mt-2 flex flex-wrap items-center justify-end gap-2">
          {onMarkPaid && (
            <button type="button" onClick={onMarkPaid} disabled={marking} aria-label={`${t('Mark as paid')}: ${name}`} className={cn(ROW_ACT, 'border-[1.5px] border-foreground/40 text-foreground disabled:opacity-60')}>
              {t('Mark as paid')}
            </button>
          )}
          {asks && (
            <button type="button" onClick={() => onAsk(c)} aria-label={`${action}: ${name}`} className={cn(ROW_ACT, first ? 'bg-accent text-accent-foreground' : 'border-[1.5px] border-foreground/40 text-foreground')}>
              {action}
            </button>
          )}
        </span>
      )}
    </li>
  );
};

/** "How much did the client pay?" is asked on the gig: this says why its money isn't sure yet, and opens it. */
const UnsettledRow: React.FC<{ g: UnsettledGig; onOpen?: () => void }> = ({ g, onOpen }) => {
  const t = useT();
  const body = (
    <>
      <span className="flex-1 min-w-0 flex flex-col gap-1">
        <span className="bw-label-xs text-muted-foreground">{t('Not settled')}</span>
        <span className={cn(ROW_TITLE, 'line-clamp-2 [overflow-wrap:break-word]')}>{g.title || g.client || t('Untitled')}</span>
        <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
          {t('{paid} was marked as paid, the price is now {price}.', { paid: overviewMoney(g.paid, g.currency), price: overviewMoney(g.price, g.currency) })}
        </span>
      </span>
      {onOpen && <ChevronRight className="w-5 h-5 text-muted-foreground shrink-0 self-center" aria-hidden />}
    </>
  );
  const cls = 'w-full min-w-0 min-h-14 flex items-start gap-3 px-4 py-3 text-left';
  return onOpen ? (
    <button type="button" onClick={onOpen} className={cn(cls, 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground')}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
};

/** What the clients owe, one total per currency (180); nobody owes: null. */
export const owingTotal = (owing: OwingClient[]): string | null =>
  owing.length > 0 ? sumsByCurrency(owing.map((c) => ({ amount: c.due, currency: c.currency }))) : null;

export const ClientsOweCard: React.FC<{
  owing: OwingClient[];
  /** What was paid isn't settled on these: under the clients who owe, each opens its gig. */
  unsettled?: UnsettledGig[];
  /** Its name and total are already on screen, right above (the Duo as a laptop: on the upright half). */
  bare?: boolean;
  bandId: string;
  bandName: string;
  onChanged: () => void;
  /** Opens a gig (178): a tap on a row. */
  onOpenEvent?: (eventId: string) => void;
  /** Pricing → Payment, from the balance sheet's "Set up payments" (178); `afterClose` runs when Pricing closes (183). */
  onOpenBandSettings?: (afterClose?: () => void) => void;
  /** The page holds the sheet (useAskClient): the card changes place as the tablet is turned, what is typed stays. */
  onAsk?: (c: OwingClient) => void;
}> = ({ owing, unsettled = [], bare, bandId, bandName, onChanged, onOpenEvent, onOpenBandSettings, onAsk }) => {
  const t = useT();
  const own = useAskClient({ bandId, bandName, wayBack: onAsk ? 'owing-card' : 'owing', onChanged, onOpenEvent, onOpenBandSettings });
  const ask = onAsk ?? own.ask;
  const payment = useMarkPaid(onChanged);
  // The one lime button of the page: the client latest to pay (the list's order).
  const asks = owing.find(canAsk);
  return (
    <section className="flex flex-col gap-3 min-w-0" data-testid="money-owing" aria-label={t('Clients owe you')}>
      {!bare && <MoneyHead title={t('Clients owe you')} total={owingTotal(owing)} />}
      {owing.length === 0 ? (
        <p className="rounded-[24px] bg-card text-card-foreground px-4 py-4 bw-body-md text-muted-foreground">{t('Nobody owes the band right now.')}</p>
      ) : (
        <ul className="rounded-[24px] bg-card text-card-foreground overflow-hidden divide-y divide-border">
          {owing.map((c) => {
            const number = invoiceNumber('invoice', c.invoice, getLocale());
            return (
              <OwingRow
                key={c.eventId}
                c={c}
                first={c === asks}
                number={number}
                onAsk={ask}
                // No quote: there is no balance sheet to close it from. With one, "Mark as paid" is in it.
                onMarkPaid={(!c.quoteId || c.rest) && c.state !== 'notYet' && payment.online ? () => void (c.rest ? payment.rest(c.eventId) : payment.mark(c.eventId, true)) : undefined}
                marking={payment.busy === c.eventId}
                onOpenEvent={onOpenEvent}
              />
            );
          })}
        </ul>
      )}
      {unsettled.length > 0 && (
        <ul className="rounded-[24px] bg-card text-card-foreground overflow-hidden divide-y divide-border" aria-label={t('Not settled')} data-testid="money-unsettled">
          {unsettled.map((g) => (
            <li key={g.eventId}>
              <UnsettledRow g={g} onOpen={onOpenEvent ? () => onOpenEvent(g.eventId) : undefined} />
            </li>
          ))}
        </ul>
      )}
      {own.layer}
    </section>
  );
};

// ------------------------------------------------------------------ musicians' year totals

/** What one musician's gigs of the year are worth: the amount beside the name. */
export const musicianAmount = (m: MusicianYear): string => {
  const other = otherAmounts(m);
  // Review L7: someone paid only on gigs in other currencies gets no "$0.00 · Paid $0.00" line.
  return onlyOther(m) ? other : overviewMoney(m.total);
};
const otherAmounts = (m: MusicianYear) => (Object.keys(m.other ?? {}).length > 0 ? sumsByCurrency(Object.entries(m.other).map(([currency, amount]) => ({ amount, currency }))) : '');
const onlyOther = (m: MusicianYear) => !!otherAmounts(m) && m.total === 0;

/** One total per currency (180): the fees on gigs in other currencies apart. */
export const musiciansTotal = (musicians: MusicianYear[]): string =>
  sumsByCurrency(musicians.flatMap((m) => [{ amount: m.total, currency: null }, ...Object.entries(m.other ?? {}).map(([currency, amount]) => ({ amount, currency }))]));

/**
 * Under the name: the parts of the year's total, which add up to it (walk 9 G2: next year's gigs were in "coming up").
 * What is open of another year has its own line, and so do what an admin closed and the other currencies.
 */
export const MusicianMoneyLines: React.FC<{ m: MusicianYear; year: number }> = ({ m, year }) => {
  const t = useT();
  const other = otherAmounts(m);
  const only = onlyOther(m);
  const y = yearParts(m);
  const outside = m.dueBefore > 0 || m.sentOther > 0 || m.comingAfter > 0;
  return (
    <>
      {!only && !(m.total === 0 && outside) && (
        <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-testid="money-musician-year">
          {y.sent > 0
            ? t('Received {paid} · sent {sent} · still owed {due}', { paid: overviewMoney(m.paid), sent: overviewMoney(y.sent), due: overviewMoney(y.due) })
            : t('Received {paid} · still owed {due}', { paid: overviewMoney(m.paid), due: overviewMoney(y.due) })}
          {/* The gigs still ahead aren't owed yet (F14), nor the ones they never said yes to. */}
          {y.comingUp > 0 && ` · ${t('{amount} coming up', { amount: overviewMoney(y.comingUp) })}`}
          {m.unanswered > 0 && ` · ${t('{amount} with no answer yet', { amount: overviewMoney(m.unanswered) })}`}
        </p>
      )}
      {m.dueBefore > 0 && (
        <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-testid="money-musician-before">
          {t('{amount} still owed from before {year}', { amount: overviewMoney(m.dueBefore), year })}
        </p>
      )}
      {m.sentOther > 0 && (
        <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-testid="money-musician-sent-other">
          {t('{amount} sent for gigs of other years, not received yet', { amount: overviewMoney(m.sentOther) })}
        </p>
      )}
      {m.comingAfter > 0 && (
        <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-testid="money-musician-after">
          {t('{amount} coming up after {year}', { amount: overviewMoney(m.comingAfter), year })}
        </p>
      )}
      {m.closed > 0 && (
        <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-testid="money-musician-closed">
          {t('{amount} closed by the admin', { amount: overviewMoney(m.closed) })}
        </p>
      )}
      {other && !only && (
        <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-testid="money-musician-other">
          {t('Also on gigs in other currencies: {amounts}', { amounts: other })}
        </p>
      )}
    </>
  );
};

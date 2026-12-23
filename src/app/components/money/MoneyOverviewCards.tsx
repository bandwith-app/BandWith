import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Bell, ChevronRight, Wallet } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { BwSheet, Card, Tag } from '@/app/components/bw/Screen';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { ActionError } from '@/app/components/bw/SaveStatus';
import { useLoad } from '@/lib/loadState';
import { PillButton } from '@/app/components/bw/Form';
import { useT, intlLocale } from '@/lib/i18n';
import { currencySymbol, getActiveSymbol } from '@/lib/currency';
import { formatMoneyExact } from '@/lib/services/quoteMath';
import { invoiceNumber } from '@/lib/invoice';
import { getLocale } from '@/lib/i18n';
import type { MoneyOverview, MusicianYear, OtherCurrencyTotals, OverviewGigLine, OwingClient, OverviewTotals } from '@/lib/moneyOverview';
import { fetchLinkedQuote } from '@/app/components/event/QuoteSections';
import { BalanceRequestSheet } from '@/app/components/quotes/BalanceRequestSheet';
import { useCardOpen } from '@/app/hooks/useCardOpen';
import { useWayBack } from '@/app/hooks/useAfterClose';

/**
 * The cards of the money overview in Analytics (plan F6). Admins only: they
 * are mounted only for an admin, and their numbers come from
 * bw_money_overview, which refuses anyone else. Every amount is worked out
 * by src/lib/moneyOverview.ts and printed with two decimals.
 *
 * One total per currency (180): the band's currency in the six numbers, a
 * gig saved in another one counted apart, and every line in its own.
 */

/** Always two decimals, in the band's currency or, when given, the gig's own (180). */
export const overviewMoney = (v: number, currency?: string | null): string =>
  formatMoneyExact(v, currency ? currencySymbol(currency) : getActiveSymbol(), intlLocale());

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
  return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString(intlLocale(), { month: 'short', day: 'numeric' });
};

/** The card's title and, beside it, its year or its totals; 2-3 currencies wrap under the title on a narrow screen (review L3). */
const Head: React.FC<{ title: string; side?: React.ReactNode }> = ({ title, side }) => (
  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 min-w-0" data-testid="money-card-head">
    <h2 className="bw-label-md min-w-0 [overflow-wrap:anywhere]">{title}</h2>
    {side != null && <span className="bw-label-sm text-muted-foreground min-w-0 ml-auto text-right tabular-nums [overflow-wrap:anywhere]">{side}</span>}
  </div>
);

// ------------------------------------------------------------------ the six numbers

const Tile: React.FC<{ id: keyof OverviewTotals; label: string; value: number; tone?: 'accent' | 'inverse' | 'loss'; hint?: string; currency?: string | null; testPrefix?: string }> = ({ id, label, value, tone, hint, currency, testPrefix = 'money-tile' }) => (
  <div
    data-testid={`${testPrefix}-${id}`}
    className={cn(
      'min-w-0 flex flex-col gap-1 px-3.5 py-3 rounded-[18px]',
      tone === 'accent'
        ? 'bg-accent text-accent-foreground'
        : tone === 'inverse'
          ? 'bg-surface-inverse text-surface-inverse-foreground'
          : tone === 'loss'
            ? 'bg-destructive/15 text-destructive'
            : 'bg-foreground/[0.06]',
    )}
  >
    <dt className="bw-label-sm truncate">{label}</dt>
    <dd className="text-[19px] leading-6 font-bold tracking-[-0.01em] tabular-nums [overflow-wrap:anywhere]">{overviewMoney(value, currency)}</dd>
    {hint && <dd className="bw-label-xs opacity-70 truncate">{hint}</dd>}
  </div>
);

/** Booked · Collected · To collect · Musicians · Expenses · Expected profit. */
export const MoneyTilesCard: React.FC<{ overview: MoneyOverview; threeAcross?: boolean }> = ({ overview, threeAcross }) => {
  const t = useT();
  const { totals } = overview;
  return (
    <Card className="p-4 gap-3" data-testid="money-overview">
      <Head title={t('Money overview')} side={overview.year} />
      <dl className={cn('grid gap-2', threeAcross ? 'grid-cols-3' : 'grid-cols-2')}>
        <Tile id="booked" label={t('Booked', { context: 'money' })} value={totals.booked} tone="accent" />
        <Tile id="collected" label={t('Collected')} value={totals.collected} />
        <Tile id="toCollect" label={t('To collect')} value={totals.toCollect} />
        <Tile id="musicians" label={t('Musicians')} value={totals.musicians} />
        <Tile id="expenses" label={t('Expenses')} value={totals.expenses} />
        <Tile id="net" label={t('Expected profit')} value={totals.net} tone={totals.net < 0 ? 'loss' : 'inverse'} />
      </dl>
      {overview.otherTotals.map((o) => (
        <OtherCurrencyTiles key={o.currency} totals={o} threeAcross={threeAcross} />
      ))}
      <p className="bw-body-sm text-muted-foreground">
        {t('Gigs dated in {year}, paid or not. Expected profit = booked − musicians − expenses, once everyone has paid and been paid.', { year: overview.year })}
        {totals.otherExpenses > 0
          ? ` ${t('Expenses: {gigs} on gigs, {other} for the band.', { gigs: overviewMoney(totals.gigExpenses), other: overviewMoney(totals.otherExpenses) })}`
          : ''}
      </p>
    </Card>
  );
};

/** The gigs saved in another currency than the band's (180): their own six numbers, never added to the band's. */
const OtherCurrencyTiles: React.FC<{ totals: OtherCurrencyTotals; threeAcross?: boolean }> = ({ totals: o, threeAcross }) => {
  const t = useT();
  const tile = { currency: o.currency, testPrefix: 'money-other' };
  return (
    <section className="flex flex-col gap-2 min-w-0" data-testid={`money-other-${o.currency}`}>
      <h3 className="bw-label-sm text-muted-foreground">{t('Gigs in {currency}, not in the totals above', { currency: o.currency })}</h3>
      <dl className={cn('grid gap-2', threeAcross ? 'grid-cols-3' : 'grid-cols-2')}>
        <Tile id="booked" label={t('Booked', { context: 'money' })} value={o.booked} {...tile} />
        <Tile id="collected" label={t('Collected')} value={o.collected} {...tile} />
        <Tile id="toCollect" label={t('To collect')} value={o.toCollect} {...tile} />
        <Tile id="musicians" label={t('Musicians')} value={o.musicians} {...tile} />
        <Tile id="expenses" label={t('Expenses')} value={o.expenses} {...tile} />
        <Tile id="net" label={t('Expected profit')} value={o.net} tone={o.net < 0 ? 'loss' : undefined} {...tile} />
      </dl>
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
  const m = (v: number) => overviewMoney(v, g.currency);
  return (
    <li className="min-w-0" data-testid="money-profit-row">
      {/* The list item stays a list item; the row inside is the button (screen readers, axe). */}
      <div {...(onOpenEvent ? card : {})} className="flex flex-col gap-1 min-w-0">
        <div className="flex items-baseline justify-between gap-3 min-w-0">
          <span className="bw-label-md truncate">{title}</span>
          <span className={cn('bw-label-md shrink-0 tabular-nums', g.profit < 0 && 'text-destructive')}>{m(g.profit)}</span>
        </div>
        <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
          {shortDay(g.date)} · {t('Fee {fee} − musicians {musicians} − expenses {expenses}', { fee: m(g.fee), musicians: m(g.musicians), expenses: m(g.expenses) })}
        </p>
      </div>
    </li>
  );
};

export const ProfitPerGigCard: React.FC<{ gigs: OverviewGigLine[]; year: number; onOpenEvent?: (eventId: string) => void }> = ({ gigs, year, onOpenEvent }) => {
  const t = useT();
  const [all, setAll] = useState(false);
  // The latest first: what just happened is what gets checked.
  const ordered = [...gigs].reverse();
  const rows = all ? ordered : ordered.slice(0, SHOWN);
  return (
    <Card className="p-5 gap-4" data-testid="money-profit">
      <Head title={t('Profit per gig')} side={year} />
      {gigs.length === 0 ? (
        <p className="bw-body-md text-muted-foreground">{t('No booked gigs this year yet.')}</p>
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
    </Card>
  );
};

// ------------------------------------------------------------------ clients who owe

/**
 * Loads the gig's quote, then opens the existing final balance sheet (a reminder is sent only
 * from there, by hand). "Set up payments" as on the gig (178): the sheet closes, Pricing opens,
 * and (183, review M1) the sheet opens again when Pricing closes, saved or not. While Pricing is
 * open the sheet stays mounted, closed, so what was typed (other payments, note, cash note, due
 * date, ways) is still there on the way back; `resume` tells the sheet it is that way back.
 */
const BalanceLayer: React.FC<{ client: OwingClient; open: boolean; resume: number; bandId: string; bandName: string; onClose: () => void; onChanged: () => void; onOpenBandSettings?: (afterClose?: () => void) => void; onHide: () => void; onReopen: () => void; onOpenEvent?: (eventId: string) => void }> = ({ client, open, resume, bandId, bandName, onClose, onChanged, onOpenBandSettings, onHide, onReopen, onOpenEvent }) => {
  const t = useT();
  // 177: the sheet opens at once. It says it is loading, then shows the balance (in the same
  // place, review L4), or that the quote did not load, with Try again (never nothing, never
  // stuck until the page is left). A quote no longer there (deleted, or not visible) says so,
  // with the gig to open instead (review L5): trying again would not bring it back.
  const load = useLoad(() => fetchLinkedQuote(client.eventId, client.quoteId ?? undefined), [client.eventId, client.quoteId]);
  if (load.status !== 'ready' || !load.data) {
    const gone = load.status === 'ready';
    return (
      <BwSheet open={open} onClose={onClose} closeLabel={t('Close sheet')} zIndex={130} overline={t('Admin only')} title={t('Final balance')}>
        <div className="dark flex flex-col gap-4" aria-busy={load.status === 'loading'} data-testid="balance-loading">
          {gone ? (
            <ActionError
              message={t('This quote is no longer there')}
              action={onOpenEvent ? { label: t('Open the gig'), onClick: () => { onClose(); onOpenEvent(client.eventId); } } : undefined}
            />
          ) : load.status === 'error' ? (
            <LoadFailed message={t('Couldn’t load the quote')} onRetry={load.retry} />
          ) : (
            <p className="bw-label-sm text-muted-foreground">{t('Loading…')}</p>
          )}
        </div>
      </BwSheet>
    );
  }
  return (
    <BalanceRequestSheet
      open={open}
      // The loading sheet was in this place: the balance shows there, without rising again.
      // Back from Pricing it rises as any sheet.
      appear={resume > 0}
      onClose={onClose}
      quote={load.data}
      bandId={bandId}
      bandName={bandName}
      eventId={client.eventId}
      onChanged={onChanged}
      onOpenGig={onOpenEvent ? (eventId) => { onClose(); onOpenEvent(eventId); } : undefined}
      resume={resume}
      onOpenPricing={
        onOpenBandSettings
          ? () => {
              onHide();
              onOpenBandSettings(onReopen);
            }
          : undefined
      }
    />
  );
};

/**
 * A client who owes. A tap anywhere on the row opens the gig (178), where the balance is
 * asked too; "Ask for the balance" stays on a row with a quote to send it from. With no way to
 * open the gig, the row opens the balance sheet, as before.
 */
const OwingRow: React.FC<{ c: OwingClient; i: number; number: string | null; onAsk: (c: OwingClient) => void; onOpenEvent?: (eventId: string) => void }> = ({ c, i, number, onAsk, onOpenEvent }) => {
  const t = useT();
  const openGig = onOpenEvent ? () => onOpenEvent(c.eventId) : undefined;
  const card = useCardOpen(openGig ?? (c.quoteId ? () => onAsk(c) : undefined));
  return (
    <motion.li
      {...card}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.3 + i * 0.05 }}
      className="flex flex-col gap-2 min-w-0"
      data-testid="money-owing-row"
      data-late={c.late ? 'true' : 'false'}
    >
      <div className="flex items-baseline justify-between gap-3 min-w-0">
        <span className="bw-label-md truncate">{c.client || c.title || t('Untitled')}</span>
        <span className={cn('bw-label-md shrink-0 tabular-nums', c.late && 'text-destructive')}>{overviewMoney(c.due, c.currency)}</span>
      </div>
      <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
        {[c.client ? c.title : null, number, t('Due {date}', { date: shortDay(c.dueDate) })].filter(Boolean).join(' · ')}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {c.late && (
          <Tag className="bg-destructive text-white">
            {c.daysLate === 1 ? t('{count} day late', { count: c.daysLate }) : t('{count} days late', { count: c.daysLate })}
          </Tag>
        )}
        {!c.late && c.asked && <Tag>{t('Asked')}</Tag>}
        {c.quoteId && (
          <PillButton
            variant="outline"
            size="sm"
            fullWidth={false}
            icon={c.asked ? <Bell className="w-4 h-4" /> : <Wallet className="w-4 h-4" />}
            data-card-primary={openGig ? undefined : true}
            onClick={() => onAsk(c)}
          >
            {c.asked ? t('Send a reminder') : t('Ask for the balance')}
          </PillButton>
        )}
        {openGig && (
          <PillButton
            variant={c.quoteId ? 'ghost' : 'outline'}
            size="sm"
            fullWidth={false}
            icon={<ChevronRight className="w-4 h-4" />}
            data-card-primary
            onClick={openGig}
          >
            {t('Open the gig')}
          </PillButton>
        )}
      </div>
    </motion.li>
  );
};

export const ClientsOweCard: React.FC<{
  owing: OwingClient[];
  bandId: string;
  bandName: string;
  onChanged: () => void;
  /** Opens a gig (178): a tap on a row. */
  onOpenEvent?: (eventId: string) => void;
  /** Pricing → Payment, from the balance sheet's "Set up payments" (178); `afterClose` runs when Pricing closes (183). */
  onOpenBandSettings?: (afterClose?: () => void) => void;
}> = ({ owing, bandId, bandName, onChanged, onOpenEvent, onOpenBandSettings }) => {
  const t = useT();
  // Review M1: the client whose balance sheet is mounted, whether it shows (closed while Pricing is open), and the way back from Pricing.
  const [balance, setBalance] = useState<{ client: OwingClient; open: boolean; resume: number } | null>(null);
  const ask = (c: OwingClient) => setBalance((b) => ({ client: c, open: true, resume: b?.client.eventId === c.eventId ? b.resume : 0 }));
  const reopen = useWayBack<OwingClient>(`balance:owing:${bandId}`, (c) => setBalance((b) => ({ client: c, open: true, resume: (b?.client.eventId === c.eventId ? b.resume : 0) + 1 })));
  // One total per currency (180).
  const total = sumsByCurrency(owing.map((c) => ({ amount: c.due, currency: c.currency })));
  return (
    <Card className="p-5 gap-4" data-testid="money-owing">
      <Head title={t('Clients who owe')} side={owing.length > 0 ? total : undefined} />
      {owing.length === 0 ? (
        <p className="bw-body-md text-muted-foreground">{t('Nobody owes the band right now.')}</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {owing.map((c, i) => {
            const number = invoiceNumber('invoice', c.invoice, getLocale());
            return (
              <OwingRow key={c.eventId} c={c} i={i} number={number} onAsk={ask} onOpenEvent={onOpenEvent} />
            );
          })}
        </ul>
      )}
      {balance && (
        <BalanceLayer
          key={balance.client.eventId}
          client={balance.client}
          open={balance.open}
          resume={balance.resume}
          bandId={bandId}
          bandName={bandName}
          onClose={() => setBalance(null)}
          onChanged={onChanged}
          onOpenBandSettings={onOpenBandSettings}
          onHide={() => setBalance((b) => (b ? { ...b, open: false } : b))}
          onReopen={() => reopen(balance.client)}
          onOpenEvent={onOpenEvent}
        />
      )}
    </Card>
  );
};

// ------------------------------------------------------------------ musicians' year totals

export const MusicianTotalsCard: React.FC<{ musicians: MusicianYear[]; year: number; nameOf?: (userId: string) => string | null }> = ({ musicians, year, nameOf }) => {
  const t = useT();
  // One total per currency (180): the fees on gigs in other currencies apart.
  const total = sumsByCurrency(musicians.flatMap((m) => [{ amount: m.total, currency: null }, ...Object.entries(m.other ?? {}).map(([currency, amount]) => ({ amount, currency }))]));
  return (
    <Card className="p-5 gap-4" data-testid="money-musicians">
      <Head title={t('Musicians · year totals')} side={musicians.length > 0 ? total : year} />
      {musicians.length === 0 ? (
        <p className="bw-body-md text-muted-foreground">{t('No musician fees on this year’s gigs yet.')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {musicians.map((m) => {
            const other = Object.keys(m.other ?? {}).length > 0 ? sumsByCurrency(Object.entries(m.other).map(([currency, amount]) => ({ amount, currency }))) : '';
            // Review L7: someone paid only on gigs in other currencies gets no "$0.00 · Paid $0.00" line.
            const onlyOther = !!other && m.total === 0 && m.paid === 0;
            return (
              <li key={m.userId} className="flex flex-col gap-1 min-w-0" data-testid="money-musician-row">
                <div className="flex items-baseline justify-between gap-3 min-w-0">
                  <span className="flex items-baseline gap-2 min-w-0">
                    <span className="bw-label-md truncate">{nameOf?.(m.userId) || m.name || t('Unknown musician')}</span>
                    <span className="bw-body-sm text-muted-foreground shrink-0">{m.gigs === 1 ? t('{count} gig', { count: m.gigs }) : t('{count} gigs', { count: m.gigs })}</span>
                  </span>
                  <span className={cn('bw-label-md tabular-nums', onlyOther ? 'min-w-0 text-right [overflow-wrap:anywhere]' : 'shrink-0')}>{onlyOther ? other : overviewMoney(m.total)}</span>
                </div>
                {!onlyOther && (
                  <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
                    {m.sent > 0
                      ? t('Paid {paid} · sent, not confirmed {sent} · still to pay {due}', { paid: overviewMoney(m.paid), sent: overviewMoney(m.sent), due: overviewMoney(m.due) })
                      : t('Paid {paid} · still to pay {due}', { paid: overviewMoney(m.paid), due: overviewMoney(m.due) })}
                  </p>
                )}
                {other && !onlyOther && (
                  <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-testid="money-musician-other">
                    {t('Also on gigs in other currencies: {amounts}', { amounts: other })}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
};

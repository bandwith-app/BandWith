import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Bell, Wallet } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { Card, Tag } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { useT, intlLocale } from '@/lib/i18n';
import { getActiveSymbol } from '@/lib/currency';
import { formatMoneyExact } from '@/lib/services/quoteMath';
import { invoiceNumber } from '@/lib/invoice';
import { getLocale } from '@/lib/i18n';
import type { MoneyOverview, MusicianYear, OverviewGigLine, OwingClient, OverviewTotals } from '@/lib/moneyOverview';
import { useLinkedQuote } from '@/app/components/event/QuoteSections';
import { BalanceRequestSheet } from '@/app/components/quotes/BalanceRequestSheet';
import { useCardOpen } from '@/app/hooks/useCardOpen';

/**
 * The cards of the money overview in Analytics (plan F6). Admins only: they
 * are mounted only for an admin, and their numbers come from
 * bw_money_overview, which refuses anyone else. Every amount is worked out
 * by src/lib/moneyOverview.ts and printed with two decimals.
 */

/** Always two decimals, in the band's currency. */
export const overviewMoney = (v: number): string => formatMoneyExact(v, getActiveSymbol(), intlLocale());

const shortDay = (ymd: string): string => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString(intlLocale(), { month: 'short', day: 'numeric' });
};

const Head: React.FC<{ title: string; side?: React.ReactNode }> = ({ title, side }) => (
  <div className="flex items-baseline justify-between gap-3">
    <h2 className="bw-label-md">{title}</h2>
    {side != null && <span className="bw-label-sm text-muted-foreground shrink-0">{side}</span>}
  </div>
);

// ------------------------------------------------------------------ the six numbers

const Tile: React.FC<{ id: keyof OverviewTotals; label: string; value: number; tone?: 'accent' | 'inverse' | 'loss'; hint?: string }> = ({ id, label, value, tone, hint }) => (
  <div
    data-testid={`money-tile-${id}`}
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
    <dd className="text-[19px] leading-6 font-bold tracking-[-0.01em] tabular-nums [overflow-wrap:anywhere]">{overviewMoney(value)}</dd>
    {hint && <dd className="bw-label-xs opacity-70 truncate">{hint}</dd>}
  </div>
);

/** Booked · Collected · To collect · Musicians · Expenses · Net. */
export const MoneyTilesCard: React.FC<{ overview: MoneyOverview; threeAcross?: boolean }> = ({ overview, threeAcross }) => {
  const t = useT();
  const { totals } = overview;
  return (
    <Card className="p-4 gap-3" data-testid="money-overview">
      <Head title={t('Money overview')} side={overview.year} />
      <dl className={cn('grid gap-2', threeAcross ? 'grid-cols-3' : 'grid-cols-2')}>
        <Tile id="booked" label={t('Booked')} value={totals.booked} tone="accent" />
        <Tile id="collected" label={t('Collected')} value={totals.collected} />
        <Tile id="toCollect" label={t('To collect')} value={totals.toCollect} />
        <Tile id="musicians" label={t('Musicians')} value={totals.musicians} />
        <Tile id="expenses" label={t('Expenses')} value={totals.expenses} />
        <Tile id="net" label={t('Net', { context: 'money' })} value={totals.net} tone={totals.net < 0 ? 'loss' : 'inverse'} />
      </dl>
      <p className="bw-body-sm text-muted-foreground">
        {t('Gigs booked for {year}. Net = booked − musicians − expenses.', { year: overview.year })}
        {totals.otherExpenses > 0
          ? ` ${t('Expenses: {gigs} on gigs, {other} for the band.', { gigs: overviewMoney(totals.gigExpenses), other: overviewMoney(totals.otherExpenses) })}`
          : ''}
      </p>
    </Card>
  );
};

// ------------------------------------------------------------------ profit per gig

const SHOWN = 5;

export const ProfitPerGigCard: React.FC<{ gigs: OverviewGigLine[]; year: number }> = ({ gigs, year }) => {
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
            <li key={g.id} className="flex flex-col gap-1 min-w-0" data-testid="money-profit-row">
              <div className="flex items-baseline justify-between gap-3 min-w-0">
                <span className="bw-label-md truncate">{g.title || t('Untitled')}</span>
                <span className={cn('bw-label-md shrink-0 tabular-nums', g.profit < 0 && 'text-destructive')}>{overviewMoney(g.profit)}</span>
              </div>
              <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
                {shortDay(g.date)} · {t('Fee {fee} − musicians {musicians} − expenses {expenses}', { fee: overviewMoney(g.fee), musicians: overviewMoney(g.musicians), expenses: overviewMoney(g.expenses) })}
              </p>
            </li>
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

/** Loads the gig's quote, then opens the existing final balance sheet (a reminder is sent only from there, by hand). */
const BalanceLayer: React.FC<{ client: OwingClient; bandId: string; bandName: string; onClose: () => void; onChanged: () => void }> = ({ client, bandId, bandName, onClose, onChanged }) => {
  const { quote } = useLinkedQuote(client.eventId, client.quoteId ?? undefined, true);
  if (!quote) return null;
  return <BalanceRequestSheet open onClose={onClose} quote={quote} bandId={bandId} bandName={bandName} eventId={client.eventId} onChanged={onChanged} />;
};

/** A client who owes: a tap anywhere on the row opens the balance sheet (when there is a quote to send it from). */
const OwingRow: React.FC<{ c: OwingClient; i: number; number: string | null; onAsk: (c: OwingClient) => void }> = ({ c, i, number, onAsk }) => {
  const t = useT();
  const card = useCardOpen(c.quoteId ? () => onAsk(c) : undefined);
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
        <span className={cn('bw-label-md shrink-0 tabular-nums', c.late && 'text-destructive')}>{overviewMoney(c.due)}</span>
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
            data-card-primary
            onClick={() => onAsk(c)}
          >
            {c.asked ? t('Send a reminder') : t('Ask for the balance')}
          </PillButton>
        )}
      </div>
    </motion.li>
  );
};

export const ClientsOweCard: React.FC<{ owing: OwingClient[]; bandId: string; bandName: string; onChanged: () => void }> = ({ owing, bandId, bandName, onChanged }) => {
  const t = useT();
  const [open, setOpen] = useState<OwingClient | null>(null);
  const total = Math.round(owing.reduce((n, c) => n + c.due * 100, 0)) / 100;
  return (
    <Card className="p-5 gap-4" data-testid="money-owing">
      <Head title={t('Clients who owe')} side={owing.length > 0 ? overviewMoney(total) : undefined} />
      {owing.length === 0 ? (
        <p className="bw-body-md text-muted-foreground">{t('Nobody owes the band right now.')}</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {owing.map((c, i) => {
            const number = invoiceNumber('invoice', c.invoice, getLocale());
            return (
              <OwingRow key={c.eventId} c={c} i={i} number={number} onAsk={setOpen} />
            );
          })}
        </ul>
      )}
      {open && (
        <BalanceLayer
          client={open}
          bandId={bandId}
          bandName={bandName}
          onClose={() => setOpen(null)}
          onChanged={onChanged}
        />
      )}
    </Card>
  );
};

// ------------------------------------------------------------------ musicians' year totals

export const MusicianTotalsCard: React.FC<{ musicians: MusicianYear[]; year: number; nameOf?: (userId: string) => string | null }> = ({ musicians, year, nameOf }) => {
  const t = useT();
  const total = Math.round(musicians.reduce((n, m) => n + m.total * 100, 0)) / 100;
  return (
    <Card className="p-5 gap-4" data-testid="money-musicians">
      <Head title={t('Musicians · year totals')} side={musicians.length > 0 ? overviewMoney(total) : year} />
      {musicians.length === 0 ? (
        <p className="bw-body-md text-muted-foreground">{t('No musician fees on this year’s gigs yet.')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {musicians.map((m) => (
            <li key={m.userId} className="flex flex-col gap-1 min-w-0" data-testid="money-musician-row">
              <div className="flex items-baseline justify-between gap-3 min-w-0">
                <span className="flex items-baseline gap-2 min-w-0">
                  <span className="bw-label-md truncate">{nameOf?.(m.userId) || m.name || t('Unknown musician')}</span>
                  <span className="bw-body-sm text-muted-foreground shrink-0">{m.gigs === 1 ? t('{count} gig', { count: m.gigs }) : t('{count} gigs', { count: m.gigs })}</span>
                </span>
                <span className="bw-label-md shrink-0 tabular-nums">{overviewMoney(m.total)}</span>
              </div>
              <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
                {t('Paid {paid} · still to pay {due}', { paid: overviewMoney(m.paid), due: overviewMoney(m.due) })}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
};

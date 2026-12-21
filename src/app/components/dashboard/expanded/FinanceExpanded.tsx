import { serverErrorText } from '@/lib/deletionRefusal';
import React, { useState } from 'react';
import { uuidToNumericId } from '@/lib/numericId';
import { motion } from 'motion/react';
import {
  ArrowUpRight,
  ArrowDownLeft,
  Plus,
  Check,
  Calendar,
  Trash2,
} from '@/app/components/icons';
import { BwSheet, Card, IconButton, ListRow } from '@/app/components/bw/Screen';
import { PillButton, PillField, Selector, SectionHeader, Metric } from '@/app/components/bw';
import { useConfirm } from '@/app/components/bw/Sheets';
import { ExpandedCardWrapper, ExpandedTopBar } from './ExpandedCardWrapper';
import { createTransaction, deleteTransaction, updateTransaction } from '@/lib/services/transactions';
import type { LedgerOtherTotals, Transaction } from '@/lib/services/transactions';
import { todayLocal } from '../../../../lib/dates';
import { parseLocalDate } from '@/lib/dates';
import { currencySymbol, getActiveSymbol as sym, useCurrency } from '@/lib/currency';
import { useT, intlLocale, localDecimal } from '@/lib/i18n';
import { parseAmount } from '@/lib/amount';

interface FinanceExpandedProps {
  bandId: string;
  onClose: () => void;
  financialStats?: {
    totalIncome: number;
    totalExpenses: number;
    netProfit: number;
    /** Review M5: gig expenses on gigs in other currencies, per currency, never in the totals. */
    otherTotals?: LedgerOtherTotals[];
  } | null;
  transactions?: Transaction[];
  loading?: boolean;
  onTransactionAdded?: () => void;
}

export const FinanceExpanded: React.FC<FinanceExpandedProps> = ({
  bandId,
  onClose,
  financialStats,
  transactions: realTransactions,
  loading,
  onTransactionAdded,
}) => {
  useCurrency(); // re-render money labels when the band currency changes
  const t = useT();
  const [showAddTransaction, setShowAddTransaction] = useState(false);
  const [txType, setTxType] = useState<'income' | 'expense'>('income');
  const [txTitle, setTxTitle] = useState('');
  const [txAmount, setTxAmount] = useState('');
  const [txCategory, setTxCategory] = useState<string>('GIG');
  const [txError, setTxError] = useState<string | null>(null);
  const [txDate, setTxDate] = useState(todayLocal());
  const [saving, setSaving] = useState(false);
  // 184: a movement typed wrong is fixed in place: tapping its row opens it here.
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmNode, confirm] = useConfirm();
  /** Review M5 (180): a gig's expense in its gig's currency; any other movement in the band's. */
  const symOf = (tr: Pick<Transaction, 'currency'> | null | undefined) => (tr?.currency ? currencySymbol(tr.currency) : sym());

  const categories = {
    income: ['GIG', 'REHEARSAL', 'MERCHANDISE', 'ROYALTIES', 'OTHER'],
    expense: ['EQUIPMENT', 'TRAVEL', 'STUDIO', 'MARKETING', 'FEES', 'OTHER'],
  };
  // Display labels only: the saved category stays the English id above.
  const categoryLabel: Record<string, string> = {
    GIG: t('GIG'),
    REHEARSAL: t('REHEARSAL'),
    MERCHANDISE: t('MERCHANDISE'),
    ROYALTIES: t('ROYALTIES'),
    OTHER: t('OTHER'),
    EQUIPMENT: t('EQUIPMENT'),
    TRAVEL: t('TRAVEL'),
    STUDIO: t('STUDIO'),
    MARKETING: t('MARKETING'),
    FEES: t('FEES'),
    // Gig expenses (plan F2) use these too.
    RENTAL: t('Rental'),
    COMMISSION: t('Commission'),
    PARKING: t('Parking & tolls'),
    FOOD: t('Food'),
  };

  /** The form as a new movement starts: empty. */
  const resetFields = () => {
    setEditing(null);
    setTxType('income');
    setTxTitle('');
    setTxAmount('');
    setTxCategory('GIG');
    setTxDate(todayLocal());
  };

  const closeSheet = () => {
    setShowAddTransaction(false);
    // Review M1: an opened row's fields go with it (a new movement half typed stays).
    if (editing) resetFields();
    setTxError(null);
  };

  const openAdd = () => {
    // A new movement starts empty, never with the one opened last.
    if (editing) resetFields();
    setTxError(null);
    setShowAddTransaction(true);
  };

  /** 184: the row as it was saved, in the same fields it was created with. */
  const openEdit = (tr: Transaction) => {
    setEditing(tr);
    setTxType(tr.type === 'expense' ? 'expense' : 'income');
    setTxTitle(tr.title || '');
    setTxAmount(String(Math.abs(Number(tr.amount) || 0)));
    setTxCategory(tr.category || 'OTHER');
    setTxDate(String(tr.date || todayLocal()).slice(0, 10));
    setTxError(null);
    setShowAddTransaction(true);
  };

  const handleAddTransaction = async () => {
    if (!txTitle.trim() || !txAmount) return;
    // The amount as the user writes it ("1.250,50" in German): src/lib/amount.ts.
    const amount = parseAmount(txAmount);
    if (amount == null) {
      setTxError(t('Enter an amount, like {example}.', { example: localDecimal('1250.50') }));
      return;
    }
    setSaving(true);

    const fields = {
      title: txTitle.trim(),
      amount,
      type: txType,
      category: txCategory as any,
      date: txDate,
    };
    let error: Error | null;
    if (editing) {
      // A mileage row (204) whose amount changes is no longer distance × rate: it becomes a plain amount.
      const was = editing as Transaction & { distance?: number | null };
      const dropDistance = was.distance != null && Math.abs(amount - Number(editing.amount)) >= 0.005;
      ({ error } = await updateTransaction(
        editing.id,
        dropDistance ? ({ ...fields, distance: null, distance_unit: null, distance_rate: null, description: null } as unknown as Partial<Transaction>) : fields,
      ));
    } else {
      ({ error } = await createTransaction({ band_id: bandId, ...fields }));
    }

    if (error) {
      setTxError(serverErrorText(error, t('Could not save the transaction')));
    } else {
      setTxError(null);
      setShowAddTransaction(false);
      resetFields();
      onTransactionAdded?.();
    }
    setSaving(false);
  };

  /** 184: a movement that should not be there goes, after a question. */
  const handleDeleteTransaction = async () => {
    if (!editing || deleting) return;
    const tr = editing;
    const ok = await confirm({
      title: t('Delete this transaction?'),
      body: `${tr.title} · ${symOf(tr)}${Math.abs(Number(tr.amount) || 0).toFixed(2)}`,
      confirmLabel: t('Delete'),
      destructive: true,
      zIndex: 200,
    });
    if (!ok) return;
    setDeleting(true);
    const { error } = await deleteTransaction(tr.id);
    setDeleting(false);
    if (error) {
      setTxError(serverErrorText(error, t('Could not delete the transaction')));
      // Review L9: "…or it was already deleted": read the list again, so a row already gone leaves it.
      if ((error as { refused?: boolean }).refused) onTransactionAdded?.();
      return;
    }
    // Review M1: the deleted row's fields never prefill the next "Add".
    resetFields();
    setShowAddTransaction(false);
    setTxError(null);
    onTransactionAdded?.();
  };

  // Review L7: a gig's expense (event_id) stays an expense: income is the gig's fee, not a ledger row.
  const typeLocked = !!editing?.event_id;
  const pickType = (type: 'income' | 'expense') => {
    // The type already on keeps the category picked (a gig expense's own included).
    if (type === txType || typeLocked) return;
    setTxType(type);
    setTxCategory(type === 'income' ? 'GIG' : 'EQUIPMENT');
  };

  const stats = financialStats || { totalIncome: 0, totalExpenses: 0, netProfit: 0 };

  const displayTransactions =
    realTransactions && realTransactions.length > 0
      ? realTransactions.map((tr) => ({
          id:
            uuidToNumericId(tr.id),
          row: tr,
          title: tr.title,
          date: parseLocalDate(tr.date).toLocaleDateString(intlLocale(), {
            month: 'short',
            day: 'numeric',
          }),
          amount:
            tr.type === 'income'
              ? `+${symOf(tr)}${Number(tr.amount).toFixed(2)}`
              : `-${symOf(tr)}${Math.abs(Number(tr.amount)).toFixed(2)}`,
          type: tr.type as 'income' | 'expense',
          tag: tr.category || 'OTHER',
        }))
      : [];

  const fmt = (v: number) => (v >= 1000 ? `${localDecimal((v / 1000).toFixed(1))}k` : v.toFixed(0));

  const income = Math.max(0, stats.totalIncome);
  const expenses = Math.abs(stats.totalExpenses);
  // Review M5 (180): never added to the band's figures; each currency apart, in its own.
  const others = (financialStats?.otherTotals ?? []).filter((o) => o.totalIncome !== 0 || o.totalExpenses !== 0);
  const exact = (v: number, code: string) => `${v < 0 ? '-' : ''}${currencySymbol(code)}${Math.abs(v).toFixed(2)}`;

  return (
    <ExpandedCardWrapper
      backgroundColor="var(--bg)"
      onClose={onClose}
      origin={{ top: '12%', left: '3%', right: '42%', bottom: '62%' }}
    >
      <ExpandedTopBar
        title={t('Money flow')}
        onBack={onClose}
        actions={
          <IconButton label={t('Add transaction')} variant="filled" icon={<Plus />} onClick={openAdd} />
        }
      />

      <div
        className="flex-1 flex flex-col gap-8 px-4 pt-2 max-w-[700px] w-full mx-auto bg-background text-foreground"
        style={{ paddingBottom: 'calc(var(--safe-bottom) + 40px)' }}
      >
        {/* Metrics (Figma Metric: label, dot value, 4×12 meter) */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-8 gap-y-8"
        >
          <Metric
            label={t('Net profit')}
            value={loading ? '-' : `${sym()}${fmt(stats.netProfit)}`}
            fill={income > 0 ? Math.max(0, stats.netProfit) / income : 0}
          />
          <Metric
            label={t('Revenue')}
            value={loading ? '-' : `${sym()}${fmt(stats.totalIncome)}`}
            fill={income + expenses > 0 ? income / (income + expenses) : 0}
          />
          <Metric
            label={t('Expenses')}
            value={loading ? '-' : `-${sym()}${fmt(expenses)}`}
            fill={income + expenses > 0 ? expenses / (income + expenses) : 0}
          />
        </motion.div>

        {!loading &&
          others.map((o) => (
            <div key={o.currency} className="flex flex-col gap-1 min-w-0 -mt-4" data-testid={`finance-other-${o.currency}`}>
              <p className="bw-label-sm text-muted-foreground [overflow-wrap:anywhere]">{t('Gigs in {currency}, not in the totals above', { currency: o.currency })}</p>
              <p className="bw-body-sm tabular-nums min-w-0 [overflow-wrap:anywhere]">
                {[
                  o.totalIncome !== 0 ? `${t('Revenue')} ${exact(o.totalIncome, o.currency)}` : null,
                  `${t('Expenses')} ${exact(-Math.abs(o.totalExpenses), o.currency)}`,
                  `${t('Net profit')} ${exact(o.netProfit, o.currency)}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          ))}

        {/* Recent activity */}
        <section className="flex flex-col gap-4">
          <SectionHeader title={t('Recent activity')} />
          {displayTransactions.length === 0 ? (
            <Card className="items-center text-center py-8 gap-1">
              <h3 className="bw-h3">{t('No transactions yet')}</h3>
              <p className="bw-body-sm text-muted-foreground">{t('Your income and expenses will appear here.')}</p>
            </Card>
          ) : (
            <div className="flex flex-col gap-2">
              {displayTransactions.map((tx, i) => (
                <motion.div
                  key={tx.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.3 + i * 0.03 }}
                >
                  <ListRow
                    icon={tx.type === 'income' ? <ArrowDownLeft /> : <ArrowUpRight />}
                    title={tx.title}
                    subtitle={`${categoryLabel[tx.tag] ?? tx.tag} · ${tx.date}`}
                    onClick={() => openEdit(tx.row)}
                    trailing={
                      <span className={tx.type === 'income' ? 'bw-label-md shrink-0' : 'bw-label-md shrink-0 text-muted-foreground'}>
                        {tx.amount}
                      </span>
                    }
                  />
                </motion.div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Add transaction (Figma Sheet, Style=Dark); 184: the same sheet edits a row. */}
      <BwSheet
        portal
        open={showAddTransaction}
        onClose={closeSheet}
        overline={t('Money flow')}
        title={editing ? t('Edit transaction') : t('Add transaction')}
        zIndex={180}
        footer={
          editing ? (
            <div className="flex flex-col gap-2">
              <PillButton
                onClick={handleAddTransaction}
                loading={saving}
                disabled={!txTitle.trim() || !txAmount || deleting}
                icon={<Check className="w-[18px] h-[18px]" />}
              >
                {t('Save')}
              </PillButton>
              <PillButton variant="danger" onClick={handleDeleteTransaction} loading={deleting} disabled={saving} icon={<Trash2 className="w-[18px] h-[18px]" />}>
                {t('Delete')}
              </PillButton>
            </div>
          ) : (
            <PillButton
              onClick={handleAddTransaction}
              loading={saving}
              disabled={!txTitle.trim() || !txAmount}
              icon={<Check className="w-[18px] h-[18px]" />}
            >
              {txType === 'income' ? t('Add income') : t('Add expense')}
            </PillButton>
          )
        }
      >
        <div className="dark flex flex-col gap-6 text-foreground">
          {txError && (
            <p role="alert" className="bw-body-sm text-destructive">{txError}</p>
          )}
          {/* Type */}
          <div className="flex gap-2" role="group" aria-label={t('Transaction type')}>
            {(!typeLocked || txType === 'income') && (
              <Selector
                size="md"
                selected={txType === 'income'}
                onClick={typeLocked ? undefined : () => pickType('income')}
                icon={<ArrowDownLeft className="w-3.5 h-3.5" />}
              >
                {t('Income')}
              </Selector>
            )}
            {(!typeLocked || txType === 'expense') && (
              <Selector
                size="md"
                selected={txType === 'expense'}
                onClick={typeLocked ? undefined : () => pickType('expense')}
                icon={<ArrowUpRight className="w-3.5 h-3.5" />}
              >
                {t('Expense')}
              </Selector>
            )}
          </div>

          <PillField
            label={t('Description')}
            value={txTitle}
            onChange={(e) => setTxTitle(e.target.value)}
            placeholder={t('e.g., Jazz Night @ Blue Note')}
          />
          <PillField
            label={t('Amount ({symbol})', { symbol: symOf(editing) })}
            type="number"
            inputMode="decimal"
            value={txAmount}
            onChange={(e) => setTxAmount(e.target.value)}
            placeholder="0.00"
          />
          <PillField
            label={t('Date')}
            type="date"
            value={txDate}
            onChange={(e) => setTxDate(e.target.value)}
            icon={<Calendar className="w-5 h-5" />}
          />

          <fieldset className="flex flex-col gap-2">
            <legend className="bw-label-sm text-muted-foreground mb-2">{t('Category')}</legend>
            <div className="flex flex-wrap gap-2">
              {/* An edited row keeps its own category (a gig expense's, an older one) as a choice. */}
              {(categories[txType].includes(txCategory) ? categories[txType] : [txCategory, ...categories[txType]]).map((cat) => (
                <Selector key={cat} selected={txCategory === cat} onClick={() => setTxCategory(cat)}>
                  {categoryLabel[cat] ?? categoryLabel[cat.toUpperCase()] ?? cat}
                </Selector>
              ))}
            </div>
          </fieldset>
        </div>
      </BwSheet>
      {confirmNode}
    </ExpandedCardWrapper>
  );
};

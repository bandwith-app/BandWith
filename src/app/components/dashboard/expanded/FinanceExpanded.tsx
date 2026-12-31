import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowUpRight,
  ArrowDownLeft,
  Plus,
  Check,
  Calendar,
  Trash2,
} from '@/app/components/icons';
import { BwSheet, IconButton, ListRow } from '@/app/components/bw/Screen';
import { PillButton, PillField, Selector, SectionHeader, Metric } from '@/app/components/bw';
import { useConfirm } from '@/app/components/bw/Sheets';
import { ExpandedCardWrapper, ExpandedTopBar } from './ExpandedCardWrapper';
import { BesidePane } from '@/app/components/bw/BesidePane';
import { PaneHead } from '@/app/components/bw/PaneHead';
import { createTransaction, deleteTransaction, getTransaction, updateTransaction } from '@/lib/services/transactions';
import type { Transaction } from '@/lib/services/transactions';
import { FIRST_EXPENSE_CATEGORY, onceWords, type MoneyFlow } from '@/lib/moneyFlow';
import { moneyWithCents } from '@/lib/gigExpenses';
import { anyCents } from '@/lib/moneyTogether';
import { todayLocal } from '../../../../lib/dates';
import { parseLocalDate } from '@/lib/dates';
import { currencySymbol, getActiveSymbol as sym, useCurrency } from '@/lib/currency';
import { dateName, useT, intlLocale, localDecimal } from '@/lib/i18n';
import { parseAmount } from '@/lib/amount';
import { isRefusal, requireWritten, useSaveAction } from '@/lib/saveAction';
import { newLocalId } from '@/lib/sessionUser';
import { ActionError, SaveStatus } from '@/app/components/bw/SaveStatus';
import { UserError } from '@/lib/userError';
import { LoadFailed, StaleCopyNote } from '@/app/components/bw/LoadFailed';
import { askSpot, spot, spotGone, useSpotAsk, useSpotLoaded } from '@/lib/spotlight';
import { EmptyState } from '@/app/components/ui/EmptyState';

interface FinanceExpandedProps {
  bandId: string;
  onClose: () => void;
  /** What came in, went out and is left this year (moneyFlow.ts): the numbers Analytics shows. */
  flow?: MoneyFlow | null;
  transactions?: Transaction[];
  loading?: boolean;
  /** The totals read failed: say so, never show old totals with no sign. */
  error?: unknown;
  /** When these totals were read (ms); omitted or null: the age is not known. */
  savedAt?: number | null;
  onRefetch?: () => void;
  onTransactionAdded?: () => void;
  /** A client's payment or the musicians' pay opens its gig. */
  onOpenGig?: (eventId: string) => void;
  /** Two columns: it is the page beside Money's list, not a page of its own. */
  beside?: boolean;
}

/** Cents only when there are some, as Money prints it; in the band's currency unless given another. */
const exactMoney = (v: number, currency?: string | null, cents = false): string => (Math.round(v * 100) < 0 ? '−' : '') + moneyWithCents(Math.abs(v), currency ? currencySymbol(currency) : sym(), intlLocale(), cents);

/** A row's words on as many lines as they need: with the phone's large text a title was cut to a few letters. */
const Whole: React.FC<{ children: React.ReactNode }> = ({ children }) => <span className="block whitespace-normal [overflow-wrap:anywhere]">{children}</span>;

/** A row in the form's fields. */
const fieldsOf = (tr: Transaction): { type: 'income' | 'expense'; title: string; amount: string; category: string; date: string } => ({
  type: tr.type === 'expense' ? 'expense' : 'income',
  title: tr.title || '',
  amount: String(Math.abs(Number(tr.amount) || 0)),
  category: tr.category || 'OTHER',
  date: String(tr.date || todayLocal()).slice(0, 10),
});

export const FinanceExpanded: React.FC<FinanceExpandedProps> = ({
  bandId,
  onClose,
  flow,
  transactions: realTransactions,
  loading,
  error,
  savedAt,
  onRefetch,
  onTransactionAdded,
  onOpenGig,
  beside,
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
  // 184: a movement typed wrong is fixed in place: tapping its row opens it here.
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [confirmNode, confirm] = useConfirm();
  // Each opening of the sheet: a save that answers late only closes the sheet it came from.
  const sheetSeq = useRef(0);
  /** The new movement's row id: Try again after a lost answer finds the row, never a second one (audit of #754, M2). */
  const newTxId = useRef(newLocalId());
  const onRefetchRef = useRef(onRefetch);
  onRefetchRef.current = onRefetch;
  /** What that id was last tried with: another opening of the sheet, or another band, keeps it only for the same movement. */
  const tried = useRef<{ seq: number; bandId: string; fields: string } | null>(null);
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
    newTxId.current = newLocalId();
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
    sheetSeq.current += 1;
    // A new movement starts empty, never with the one opened last.
    if (editing) resetFields();
    setTxError(null);
    setShowAddTransaction(true);
  };

  /** 184: the row as it was saved, in the same fields it was created with. */
  const openEdit = (tr: Transaction) => {
    sheetSeq.current += 1;
    const row = fieldsOf(tr);
    setEditing(tr);
    setTxType(row.type);
    setTxTitle(row.title);
    setTxAmount(row.amount);
    setTxCategory(row.category);
    setTxDate(row.date);
    setTxError(null);
    setShowAddTransaction(true);
  };

  /** What a save with no answer tried to write on this row: it may be in. */
  const unanswered = useRef<{ row: Transaction; values: Partial<Transaction> } | null>(null);
  /** The opened row was just replaced by a newer one, under what is typed: the message about it stays. */
  const rebased = useRef(false);
  /**
   * Someone else changed what is being changed here (audit of #764, C2): what was typed stays, the rest
   * shows theirs, and saving again goes over it.
   */
  const takeNewer = (from: Transaction, now: Transaction) => {
    const was = fieldsOf(from);
    const row = fieldsOf(now);
    rebased.current = true;
    setEditing(now);
    // As the fields are now: they can be typed in while the save runs.
    setTxType((v) => (v === was.type ? row.type : v));
    setTxTitle((v) => (v === was.title ? row.title : v));
    setTxAmount((v) => (v === was.amount ? row.amount : v));
    setTxCategory((v) => (v === was.category ? row.category : v));
    setTxDate((v) => (v === was.date ? row.date : v));
  };
  const describe = (tr: Transaction) =>
    [
      tr.title,
      categoryLabel[fieldsOf(tr).category] ?? categoryLabel[fieldsOf(tr).category.toUpperCase()] ?? fieldsOf(tr).category,
      `${tr.type === 'income' ? '+' : '-'}${exactMoney(Math.abs(Number(tr.amount) || 0), tr.currency)}`,
      dateName(parseLocalDate(tr.date), { month: 'short', day: 'numeric', year: 'numeric' }),
    ].join(' · ');

  /**
   * 158: a save says how it went. "Saved" as the sheet closes; a failure stays next to the
   * button in the app's words, with Try again (never the server's text); an update the server
   * quietly refused (no row back) is not "Saved". Reads the fields as they are now, so Try
   * again saves what is typed.
   */
  const save = useSaveAction(
    async () => {
      const seq = sheetSeq.current;
      if (!txTitle.trim()) throw new UserError(t('Add a description to save.'));
      let id: string | null = null;
      const amount = parseAmount(txAmount);
      if (amount == null) throw new UserError(t('Enter an amount, like {example}.', { example: localDecimal('1250.50') }));
      const fields = {
        title: txTitle.trim(),
        amount,
        type: txType,
        category: txCategory as any,
        date: txDate,
      };
      if (editing) {
        // A mileage row (204) whose amount changes is no longer distance × rate: it becomes a plain amount.
        const was = editing as Transaction & { distance?: number | null };
        const dropDistance = was.distance != null && Math.abs(amount - Number(editing.amount)) >= 0.005;
        // Only what was changed here, and only over what the row had when it was opened (audit of #764, C2):
        // a description fixed never puts back an amount another admin has changed since.
        const row = fieldsOf(editing);
        const mine = unanswered.current?.row === editing ? unanswered.current.values : undefined;
        const changed: Partial<Transaction> = {
          // Typed back to what it was after a save with no answer: written again, or that save would stay.
          ...(mine ? (Object.fromEntries(Object.keys(mine).map((key) => [key, fields[key as keyof typeof fields]])) as Partial<Transaction>) : {}),
          ...(fields.title !== row.title.trim() ? { title: fields.title } : {}),
          ...(amount !== Number(row.amount) ? { amount } : {}),
          ...(fields.type !== row.type ? { type: fields.type } : {}),
          ...(fields.category !== row.category ? { category: fields.category } : {}),
          ...(fields.date !== row.date ? { date: fields.date } : {}),
        };
        if (Object.keys(changed).length > 0) {
          const over = new Set(Object.keys(changed) as (keyof Transaction)[]);
          // An amount is money in or money out: the two are one.
          if (over.has('amount') || over.has('type')) over.add('amount').add('type');
          // A save with no answer may have dropped its distance: back at its own amount, it is distance × rate again.
          const old = editing as unknown as Record<string, unknown>;
          const giveDistanceBack = was.distance != null && !dropDistance && mine?.amount != null
            ? { distance: old.distance, distance_unit: old.distance_unit, distance_rate: old.distance_rate, description: old.description ?? null }
            : {};
          const res = await updateTransaction(
            editing.id,
            dropDistance ? ({ ...changed, distance: null, distance_unit: null, distance_rate: null, description: null } as unknown as Partial<Transaction>) : ({ ...changed, ...giveDistanceBack } as Partial<Transaction>),
            Object.fromEntries([...over].map((key) => [key, editing[key] ?? null])) as Partial<Transaction>,
            mine,
          );
          unanswered.current = res.error && !isRefusal(res.error) ? { row: editing, values: { ...mine, ...changed } } : null;
          if (res.changed) {
            const now = { ...editing, ...res.changed };
            if (seq === sheetSeq.current) takeNewer(editing, now);
            onTransactionAdded?.();
            throw new UserError(t('Someone else changed this transaction meanwhile. It’s now {details}. Yours isn’t saved yet: save again to keep yours.', { details: describe(now) }));
          }
          requireWritten(res);
        }
      } else {
        const typed = JSON.stringify(fields);
        const last = tried.current;
        if (last && (last.bandId !== bandId || (last.seq !== seq && last.fields !== typed))) newTxId.current = newLocalId();
        tried.current = { seq, bandId, fields: typed };
        id = newTxId.current;
        const res = await createTransaction({ id, band_id: bandId, ...fields });
        // In already, from a try whose answer was lost: it takes what is typed now.
        const inAlready = (res.error as { code?: string } | null)?.code === '23505';
        requireWritten(inAlready ? await updateTransaction(id, fields) : res);
      }
      return { seq, id };
    },
    {
      fallback: t('Could not save the transaction'),
      toast: true,
      onSaved: ({ seq, id }) => {
        onTransactionAdded?.();
        // That row is in: whatever is typed next is another one.
        if (newTxId.current === id) {
          newTxId.current = newLocalId();
          tried.current = null;
        }
        // Review M3: a late answer never closes (or empties) a sheet opened since.
        if (seq !== sheetSeq.current) return;
        setTxError(null);
        setShowAddTransaction(false);
        resetFields();
      },
    },
  );

  /** 184: a movement that should not be there goes, after a question (158: and says so). */
  // Review L6: a refusal (not an admin, or already deleted) offers no Try again: it would not help.
  const [delRefused, setDelRefused] = useState(false);
  const del = useSaveAction(
    async (id: string) => {
      const seq = sheetSeq.current;
      const { error } = await deleteTransaction(id);
      setDelRefused(!!error?.refused);
      // Review L9: "…or it was already deleted": read the list again, so a row already gone leaves it.
      if (error?.refused) onTransactionAdded?.();
      // A refusal is already said in the app's words; anything else gets the fallback.
      if (error) throw error.refused ? new UserError(error.message) : error;
      return seq;
    },
    {
      fallback: t('Could not delete the transaction'),
      saved: t('Transaction deleted'),
      toast: true,
      onSaved: (seq) => {
        onTransactionAdded?.();
        if (seq !== sheetSeq.current) return;
        // Review M1: the deleted row's fields never prefill the next "Add".
        resetFields();
        setShowAddTransaction(false);
        setTxError(null);
      },
    },
  );
  const saving = save.saving;
  const deleting = del.saving;

  // An error stays until the user tries again or changes something.
  const { reset: resetSave } = save;
  const { reset: resetDelete } = del;
  useEffect(() => {
    if (rebased.current) {
      rebased.current = false;
      return;
    }
    resetSave();
    resetDelete();
  }, [txTitle, txAmount, txType, txCategory, txDate, editing, showAddTransaction, resetSave, resetDelete]);

  const handleAddTransaction = () => {
    if (!txTitle.trim() || !txAmount) return;
    // The amount as the user writes it ("1.250,50" in German): src/lib/amount.ts.
    if (parseAmount(txAmount) == null) {
      setTxError(t('Enter an amount, like {example}.', { example: localDecimal('1250.50') }));
      return;
    }
    setTxError(null);
    // Review L6: one message at a time: Save clears what Delete said.
    del.reset();
    void save.run();
  };

  const handleDeleteTransaction = async () => {
    if (!editing || deleting) return;
    const tr = editing;
    const ok = await confirm({
      title: t('Delete this transaction?'),
      body: `${tr.title} · ${exactMoney(Math.abs(Number(tr.amount) || 0), tr.currency)}`,
      confirmLabel: t('Delete'),
      destructive: true,
      zIndex: 200,
    });
    if (!ok) return;
    save.reset();
    void del.run(tr.id);
  };

  // Review M3: what differs from what the sheet opened with. A new movement counts once
  // something is typed; an opened row once any field changed.
  const dirty =
    showAddTransaction &&
    (editing
      ? txTitle !== fieldsOf(editing).title ||
        txAmount !== fieldsOf(editing).amount ||
        txType !== fieldsOf(editing).type ||
        txCategory !== fieldsOf(editing).category ||
        txDate !== fieldsOf(editing).date
      : txTitle.trim() !== '' || txAmount !== '');

  // Review L7: a gig's expense (event_id) stays an expense: income is the gig's fee, not a ledger row.
  const typeLocked = !!editing?.event_id;
  const pickType = (type: 'income' | 'expense') => {
    // The type already on keeps the category picked (a gig expense's own included).
    if (type === txType || typeLocked) return;
    setTxType(type);
    setTxCategory(type === 'income' ? 'GIG' : FIRST_EXPENSE_CATEGORY);
  };

  // ── The entry a notification is about ("Payment received"), lit in the list ──
  const ask = useSpotAsk('transaction');
  const [wanted, setWanted] = useState<{ id: string; at: number } | null>(null);
  /** The rows asked for: drawn at once, and left as they are when another one is asked for. */
  const askedAt = useRef(new Map<string, number>());
  /** It is older than the ones listed: read by itself and shown with them (the totals don't move). */
  const [older, setOlder] = useState<Transaction | null>(null);
  const olderRef = useRef(older);
  olderRef.current = older?.band_id === bandId ? older : null;
  /** The ask whose entry was just read: only then is it lit (the list may be from this morning, the entry deleted since). */
  const [readFor, setReadFor] = useState(0);
  const [askFailed, setAskFailed] = useState(false);
  const refreshedFor = useRef(0);
  const askNow = useRef({ showAddTransaction, dirty, closeSheet, error });
  askNow.current = { showAddTransaction, dirty, closeSheet, error };
  useEffect(() => {
    if (!ask?.id) return;
    setWanted({ id: ask.id, at: ask.at });
    askedAt.current.set(ask.id, ask.at);
    setAskFailed(false);
    // An entry open over the list, with nothing typed, makes way for it.
    const now = askNow.current;
    if (now.showAddTransaction && !now.dirty) now.closeSheet();
    // The page's last read failed, maybe hours ago: read again now, then the entry.
    if (now.error) {
      refreshedFor.current = ask.at;
      onRefetchRef.current?.();
    }
  }, [ask?.id, ask?.at]);
  // The wait goes on until this screen finds it or knows it is gone (spotGone, below).
  useSpotLoaded('transaction', false);
  const inList = wanted ? realTransactions?.find((tr) => tr.id === wanted.id) : undefined;
  const settled = !!inList && readFor === wanted?.at;
  useEffect(() => {
    if (!wanted || settled || loading || error || !realTransactions) return;
    let live = true;
    void getTransaction(bandId, wanted.id).then(({ data, error: failed }) => {
      if (!live) return;
      const listed = realTransactions.find((tr) => tr.id === wanted.id);
      if (failed) {
        // Not read: the one on the page is lit as it was; one not there says so, with Try again.
        if (listed || olderRef.current?.id === wanted.id) setReadFor(wanted.at);
        else setAskFailed(true);
        return;
      }
      setAskFailed(false);
      setOlder(data);
      const last = realTransactions[realTransactions.length - 1];
      // Deleted, corrected or added since this list was read: the page is read again, once.
      const outOfDate = data
        ? listed
          ? (['title', 'type', 'category', 'date', 'updated_at'] as const).some((k) => listed[k] !== data[k]) || Number(listed.amount) !== Number(data.amount)
          : !last || data.date >= last.date
        : !!listed;
      if (outOfDate && refreshedFor.current !== wanted.at) {
        refreshedFor.current = wanted.at;
        onRefetchRef.current?.();
      }
      if (data) setReadFor(wanted.at);
      else {
        setWanted(null);
        spotGone('transaction');
      }
    });
    return () => {
      live = false;
    };
  }, [wanted, settled, loading, error, realTransactions, bandId]);

  const shown = [...(realTransactions ?? [])];
  if (older && wanted?.id === older.id && older.band_id === bandId && !inList) {
    const at = shown.findIndex((tr) => tr.date < older.date);
    shown.splice(at < 0 ? shown.length : at, 0, older);
  }
  // F3: what the clients paid, and the musicians, is in the totals above: a line each, by its day, with what was typed by hand.
  const gigLines = (flow?.moved ?? []).filter((m) => !m.typed || !shown.some((tr) => tr.id === m.typed));
  // F2: every number here adds up as it reads.
  const cents = anyCents([flow?.in, flow?.out, flow?.left, ...gigLines.map((m) => m.amount), ...shown.map((tr) => Number(tr.amount))]);
  const signed = (type: string, amount: number, currency?: string | null) => `${type === 'income' ? '+' : '-'}${exactMoney(type === 'income' ? amount : Math.abs(amount), currency, cents)}`;
  const shortDate = (ymd: string) => dateName(parseLocalDate(ymd), { month: 'short', day: 'numeric' });
  const displayTransactions = [
    ...shown.map((tr) => ({ key: tr.id, row: tr as Transaction | null, eventId: null as string | null, day: tr.date, title: tr.title, type: tr.type as 'income' | 'expense', about: `${categoryLabel[tr.category || 'OTHER'] ?? categoryLabel[(tr.category || 'OTHER').toUpperCase()] ?? tr.category} · ${shortDate(tr.date)}`, amount: signed(tr.type, Number(tr.amount), tr.currency) })),
    ...gigLines.map((m) => ({ key: m.id, row: null, eventId: m.eventId, day: m.date, title: m.gig, type: m.type, about: `${m.type === 'income' ? t('Client payment') : t('Musicians’ pay')} · ${shortDate(m.date)}`, amount: signed(m.type, m.amount, m.currency) })),
  ].sort((a, b) => b.day.localeCompare(a.day));

  const dots = (v: number) => {
    const abs = Math.abs(v);
    return `${v < 0 ? '-' : ''}${sym()}${abs >= 1000 ? `${localDecimal((abs / 1000).toFixed(1))}k` : abs.toFixed(0)}`;
  };
  const dayOf = (ymd: string) => dateName(parseLocalDate(ymd), { month: 'short', day: 'numeric' });

  // A failed read: nothing loaded yet -> "Couldn’t load"; older totals on screen -> kept, with a note.
  const readFailed = !!error && !loading;
  const hasOlderCopy = !!flow || (realTransactions?.length ?? 0) > 0;
  const loadFailedNothing = readFailed && !hasOlderCopy;
  const staleCopy = readFailed && hasOlderCopy;

  const moving = (flow?.in ?? 0) + (flow?.out ?? 0);
  const year = flow?.year ?? new Date().getFullYear();
  const toCheck = new Set((flow?.check ?? []).map((c) => c.id));
  /** The three numbers: dots for the glance, the exact amount under them (the one Analytics shows). */
  const numbers = [
    { id: 'in', label: t('Money in {year}', { year }), value: flow?.in, fill: moving > 0 ? (flow?.in ?? 0) / moving : 0 },
    { id: 'out', label: t('Money out {year}', { year }), value: flow?.out, fill: moving > 0 ? (flow?.out ?? 0) / moving : 0 },
    { id: 'left', label: t('Left', { context: 'money' }), value: flow?.left, fill: flow && flow.in > 0 ? Math.max(0, flow.left) / flow.in : 0 },
  ];

  const add = <IconButton label={t('Add transaction')} variant="filled" icon={<Plus />} onClick={openAdd} />;
  const page = (
    <>
        {loadFailedNothing && <LoadFailed message={t('Couldn’t load your numbers')} onRetry={onRefetch} />}
        {staleCopy && <StaleCopyNote savedAt={savedAt ?? null} onRetry={onRefetch} />}
        {!loadFailedNothing && (<>
        {/* Metrics (Figma Metric: label, dot value, 4×12 meter) */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="bw-totals-on-display content-start grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-8 gap-y-8"
        >
          {numbers.map((n) => (
            <div key={n.id} className="flex flex-col gap-2 min-w-0" data-testid={`flow-${n.id}`}>
              <Metric className="flex-1" label={n.label} value={n.value === undefined ? '-' : dots(n.value)} fill={n.fill} />
              {n.value !== undefined && <span className="bw-label-md tabular-nums [overflow-wrap:anywhere]">{exactMoney(n.value, null, cents)}</span>}
            </div>
          ))}
        </motion.div>

        {flow && (
          <div className="flex flex-col gap-2 min-w-0 -mt-2 bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-testid="flow-notes">
            <p>{t('By the day the money moved: client payments and other income in, musicians and expenses out.')}</p>
            {flow.sent > 0 && <p>{t('Money out includes {amount} sent to musicians and not received yet.', { amount: exactMoney(flow.sent, null, cents) })}</p>}
            {flow.approx && <p>{t('Payments with no day recorded are on the gig’s date.')}</p>}
          </div>
        )}

        {flow?.others.map((o) => (
          <div key={o.currency} className="flex flex-col gap-1 min-w-0 -mt-4" data-testid={`finance-other-${o.currency}`}>
            <p className="bw-label-sm text-muted-foreground [overflow-wrap:anywhere]">{t('Gigs in {currency}, not in the totals above', { currency: o.currency })}</p>
            <p className="bw-body-sm tabular-nums min-w-0 [overflow-wrap:anywhere]">
              {[
                `${t('Money in')} ${exactMoney(o.in, o.currency)}`,
                `${t('Money out')} ${exactMoney(o.out, o.currency)}`,
                `${t('Left', { context: 'money' })} ${exactMoney(o.left, o.currency)}`,
              ].join(' · ')}
            </p>
          </div>
        ))}

        {flow && flow.check.length > 0 && (
          <section className="flex flex-col gap-3 min-w-0" data-testid="flow-check">
            <SectionHeader title={t('To check')} />
            <p className="bw-body-sm text-muted-foreground">
              {t('These entries are in the totals, but they have the same amount as a payment already on a gig. If one is that payment, delete it here.')}
            </p>
            {flow.check.map((c) => (
              <ListRow
                key={c.id}
                icon={c.type === 'income' ? <ArrowDownLeft /> : <ArrowUpRight />}
                title={<Whole>{c.title || t('Untitled')}</Whole>}
                subtitle={dayOf(c.date)}
                onClick={() => askSpot({ kind: 'transaction', id: c.id })}
                trailing={<span className="bw-label-md shrink-0">{`${c.type === 'income' ? '+' : '-'}${exactMoney(c.amount, c.currency)}`}</span>}
              />
            ))}
          </section>
        )}

        {/* Recent activity */}
        <section className="flex flex-col gap-4">
          <SectionHeader title={t('Recent activity')} />
          {askFailed && !readFailed && !loading && wanted && !inList && (
            <LoadFailed compact message={t('Couldn’t open this entry')} onRetry={() => askSpot({ kind: 'transaction', id: wanted.id })} />
          )}
          {displayTransactions.length === 0 ? (
            <EmptyState title={t('No transactions yet')}>{t('Your income and expenses will appear here.')}</EmptyState>
          ) : (
            <div className="flex flex-col gap-2">
              {displayTransactions.map((tx, i) => {
                const { row } = tx;
                const asked = row ? askedAt.current.get(row.id) : undefined;
                const openGig = tx.eventId && onOpenGig ? () => onOpenGig(tx.eventId!) : undefined;
                return (
                <motion.div
                  // Asked for by a notification: drawn anew, all there at once, not faded in while it is lit.
                  key={asked !== undefined ? `${tx.key}:${asked}` : tx.key}
                  initial={asked !== undefined ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(0.3 + i * 0.03, 0.9) }}
                  data-testid={row ? undefined : 'flow-gig-line'}
                >
                  <ListRow
                    icon={tx.type === 'income' ? <ArrowDownLeft /> : <ArrowUpRight />}
                    title={<Whole>{tx.title || t('Untitled')}</Whole>}
                    subtitle={
                      <>
                        <Whole>{tx.about}</Whole>
                        {row && (flow?.once[row.id] ? (
                          <span className="block whitespace-normal [overflow-wrap:anywhere] mt-1 text-foreground" data-testid="flow-once">{onceWords(row.type === 'income' ? 'income' : 'expense', flow.once[row.id])}</span>
                        ) : toCheck.has(row.id) ? (
                          <span className="block whitespace-normal [overflow-wrap:anywhere] mt-1 text-foreground">{t('Check it isn’t a payment already on a gig.')}</span>
                        ) : null)}
                      </>
                    }
                    onClick={row ? () => openEdit(row) : openGig}
                    // The one asked for, once it was read (with no connection, as it was).
                    {...(row && !loading && row.id === wanted?.id && (readFor === wanted.at || readFailed) ? spot('transaction', row.id) : {})}
                    trailing={
                      <span className={tx.type === 'income' ? 'bw-label-md shrink-0' : 'bw-label-md shrink-0 text-muted-foreground'}>
                        {tx.amount}
                      </span>
                    }
                  />
                </motion.div>
                );
              })}
            </div>
          )}
        </section>
        </>)}
    </>
  );
  const sheet = (
    <>
      {/* Add transaction (Figma Sheet, Style=Dark); 184: the same sheet edits a row. */}
      <BwSheet
        portal
        open={showAddTransaction}
        onClose={closeSheet}
        overline={t('Money flow')}
        title={editing ? t('Edit transaction') : t('Add transaction')}
        zIndex={180}
        // Review M3 (HOWTO §1): X, tap outside, swipe down, Back and navigation ask first.
        leaveGuard={{ dirty, busy: save.saving, onSave: () => save.run(), saveError: save.error, onDiscard: resetFields }}
        footer={
          editing ? (
            <div className="flex flex-col gap-2">
              <SaveStatus save={save} />
              {del.error && delRefused ? <ActionError message={del.error} /> : <SaveStatus save={del} />}
              <PillButton
                onClick={handleAddTransaction}
                loading={saving}
                idle={!dirty && !save.unsettled}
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
            <div className="flex flex-col gap-2">
              <SaveStatus save={save} />
              <PillButton
                onClick={handleAddTransaction}
                loading={saving}
                disabled={!txTitle.trim() || !txAmount}
                icon={<Check className="w-[18px] h-[18px]" />}
              >
                {txType === 'income' ? t('Add income') : t('Add expense')}
              </PillButton>
            </div>
          )
        }
      >
        <div className="flex flex-col gap-6 text-foreground">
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
            <div className="flex flex-wrap gap-x-2 gap-y-4">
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
    </>
  );

  if (beside)
    return (
      <>
        <BesidePane label={t('Money flow')} head={<PaneHead title={t('Money flow')} facts={year} actions={add} />} testId="money-flow">
          <div className="flex flex-col gap-8">{page}</div>
        </BesidePane>
        {sheet}
      </>
    );
  return (
    <ExpandedCardWrapper
      backgroundColor="var(--bg)"
      onClose={onClose}
      origin={{ top: '12%', left: '3%', right: '42%', bottom: '62%' }}
    >
      <ExpandedTopBar title={t('Money flow')} onBack={onClose} actions={add} />

      <div
        className="bw-clear-deck-bar flex-1 flex flex-col gap-8 px-4 pt-2 max-w-[760px] w-full mx-auto bg-background text-foreground"
        style={{ paddingBottom: 'max(calc(var(--safe-bottom) + 40px), var(--bw-mini-player-clear, 0px))' }}
      >
        {page}
      </div>
      {sheet}
    </ExpandedCardWrapper>
  );
};

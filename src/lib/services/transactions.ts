import { supabase, getSafeUser } from '../supabase';
import { readAllPages } from './allPages';
import { t } from '@/lib/i18n';
import { UserError } from '@/lib/userError';
import { bandCurrencyIfActive } from '@/lib/currency';
import { gigOtherCurrency } from '@/lib/moneyOverview';
import { changeCopy, renewCopy } from '@/lib/offline/keptCopy';

// Types
export type TransactionType = 'income' | 'expense';
export type TransactionCategory = 'GIG' | 'ROYALTY' | 'GEAR' | 'RENT' | 'TRAVEL' | 'OTHER';

export interface Transaction {
  id: string;
  band_id: string;
  title: string;
  description?: string;
  amount: number;
  type: TransactionType;
  category?: TransactionCategory;
  event_id?: string;
  quote_id?: string;
  date: string;
  created_by?: string;
  created_at: string;
  updated_at: string;
  /**
   * Review M5 (180): a gig's expense is in its gig's currency (events.currency), read with the
   * rows; null for a movement on no gig (the band's currency) or a gig with none recorded.
   */
  currency?: string | null;
}

/**
 * Review M5 (180): the currency of each gig a ledger row is on (upper-case code), as the money
 * overview reads it. A gig not found, or a read that failed: absent, so the row counts in the
 * band's currency, as a gig with no currency does in the overview.
 */
const gigCurrencies = async (eventIds: (string | null | undefined)[], strict = false): Promise<Map<string, string>> => {
  const ids = [...new Set(eventIds.filter((id): id is string => !!id))];
  if (ids.length === 0) return new Map();
  // Review 12-21 (4): for totals (strict), a failed read is an error, never a sum of every currency.
  const failed = () => {
    if (strict) throw new Error('Couldn’t read the gigs’ currencies');
    return new Map<string, string>();
  };
  try {
    const { data, error } = await supabase.from('events').select('id, currency').in('id', ids);
    if (error || !data) return failed();
    return new Map(
      (data as { id: string; currency: string | null }[])
        .filter((r) => !!r.currency)
        .map((r) => [String(r.id), String(r.currency).trim().toUpperCase()]),
    );
  } catch (e) {
    if (strict) throw e;
    return new Map();
  }
};

/** The band's own currency, read when not given. A failed read is an error (review 12-21 (5)). */
export const bandPricingCurrency = async (bandId: string): Promise<string | null> => {
  const { data, error } = await supabase.from('bands').select('pricing_currency').eq('id', bandId).maybeSingle();
  if (error) throw error;
  return (data as { pricing_currency?: string | null } | null)?.pricing_currency ?? null;
};

/** Money in and out in one currency other than the band's (review M5): never in the band's totals. */
export interface LedgerOtherTotals {
  currency: string;
  totalIncome: number;
  totalExpenses: number;
  netProfit: number;
}

// ============================================
// TRANSACTIONS CRUD
// ============================================

export const getTransactions = async (
  bandId: string,
  options?: {
    type?: TransactionType;
    category?: TransactionCategory;
    fromDate?: string;
    toDate?: string;
    limit?: number;
    /** For totals: a gig's currency that can't be read is an error, not the band's. */
    strictCurrency?: boolean;
  }
): Promise<{ data: Transaction[] | null; error: Error | null }> => {
  try {
    const build = () => {
      let query = supabase
        .from('transactions')
        .select('*')
        .eq('band_id', bandId)
        .order('date', { ascending: false })
        .order('id', { ascending: false });

      if (options?.type) {
        query = query.eq('type', options.type);
      }

      if (options?.category) {
        query = query.eq('category', options.category);
      }

      if (options?.fromDate) {
        query = query.gte('date', options.fromDate);
      }

      if (options?.toDate) {
        query = query.lte('date', options.toDate);
      }

      if (options?.limit) {
        query = query.limit(options.limit);
      }
      return query;
    };

    // Every page (walk N3): Money flow's totals never stop at 1,000 entries.
    const { data, error } = options?.limit ? await build() : await readAllPages<any>((from, to) => build().range(from, to));

    if (error) throw error;

    // Review M5: a gig's expense says its gig's currency.
    const rows = (data || []) as Transaction[];
    const curOf = await gigCurrencies(rows.map((r) => r.event_id), options?.strictCurrency);
    return { data: rows.map((r) => ({ ...r, currency: r.event_id ? curOf.get(String(r.event_id)) ?? null : null })), error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/** One movement of a band by id: Money flow lists the latest ones only, and a notice can name an older one. `data: null` with no error: it is gone. */
export const getTransaction = async (bandId: string, transactionId: string): Promise<{ data: Transaction | null; error: Error | null }> => {
  try {
    const { data, error } = await supabase
      .from('transactions')
      .select('*')
      .eq('band_id', bandId)
      .eq('id', transactionId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return { data: null, error: null };
    const row = data as Transaction;
    const curOf = await gigCurrencies([row.event_id]);
    return { data: { ...row, currency: row.event_id ? curOf.get(String(row.event_id)) ?? null : null }, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const createTransaction = async (
  transactionData: Partial<Transaction>
): Promise<{ data: Transaction | null; error: Error | null }> => {
  try {
    const { data: { user } } = await getSafeUser();
    if (!user) throw new Error(t('Not authenticated'));

    const { data, error } = await supabase
      .from('transactions')
      .insert({
        ...transactionData,
        created_by: user.id,
      })
      .select()
      .single();

    if (error) throw error;

    keepWritten(data);
    return { data, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/** One column of two copies of a row, compared as the ledger stores it. */
const sameColumn = (key: string, a: unknown, b: unknown): boolean => {
  if (a == null || b == null) return a == null && b == null;
  if (key === 'amount') return Math.abs(Number(a) - Number(b)) < 0.0051;
  return key === 'date' ? String(a).slice(0, 10) === String(b).slice(0, 10) : String(a) === String(b);
};

/**
 * `opened`: the values the edit was made over. It is written only while the row still has them; changed by
 * someone else since, nothing is written and `changed` is the row as it is now (audit of #764, C2).
 * `mine`: what a first try with no answer may have written: that is not someone else's change.
 */
export const updateTransaction = async (
  transactionId: string,
  updates: Partial<Transaction>,
  opened?: Partial<Transaction>,
  mine?: Partial<Transaction>,
): Promise<{ data: Transaction | null; error: Error | null; changed?: Transaction }> => {
  try {
    if (opened) {
      let query = supabase.from('transactions').update(updates).eq('id', transactionId);
      for (const [key, value] of Object.entries(opened)) query = value == null ? query.is(key, null) : query.eq(key, value);
      const { data: written, error: writeError } = await query.select();
      if (writeError) throw writeError;
      if (written?.length) {
        keepWritten(written[0]);
        return { data: written[0] as Transaction, error: null };
      }
      const { data: now, error: readError } = await supabase.from('transactions').select('*').eq('id', transactionId).maybeSingle();
      if (readError) throw readError;
      const has = (values: Partial<Transaction>) =>
        !!now && Object.entries(values).every(([key, value]) => sameColumn(key, (now as Record<string, unknown>)[key], value));
      // Written by a first try whose answer was lost.
      if (has(updates)) {
        keepWritten(now);
        return { data: now as Transaction, error: null };
      }
      // Gone, or not writable any more: no row, as below.
      if (!now || has(opened)) return { data: null, error: null };
      if (mine && has({ ...opened, ...mine })) {
        const asStored = Object.keys(mine).map((key) => [key, (now as Record<string, unknown>)[key]]);
        return await updateTransaction(transactionId, updates, { ...opened, ...Object.fromEntries(asStored) });
      }
      return { data: null, error: null, changed: now as Transaction };
    }
    const { data, error } = await supabase
      .from('transactions')
      .update(updates)
      .eq('id', transactionId)
      .select()
      .single();

    if (error) throw error;

    keepWritten(data);
    return { data, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/**
 * Review L9: RLS refusing a delete removes no row and answers no error, so
 * the deleted rows are read back: none is a refusal (or a row already gone),
 * said in the app's words (`refused`).
 */
export const deleteTransaction = async (transactionId: string): Promise<{ error: (Error & { refused?: boolean }) | null }> => {
  try {
    const { data, error } = await supabase
      .from('transactions')
      .delete()
      .eq('id', transactionId)
      .select('id, event_id');

    if (error) throw error;
    if (!data || (Array.isArray(data) && data.length === 0)) {
      return { error: Object.assign(new UserError(t('Not deleted: only band admins can delete this, or it was already deleted.')), { refused: true }) };
    }

    const gig = Array.isArray(data) ? data[0]?.event_id : null;
    if (gig) void changeCopy<GigExpense[]>(copyOf(gig), null, (list) => list.filter((x) => x.id !== transactionId));
    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

// ============================================
// STATISTICS
// ============================================

/**
 * The ledger's totals for the year (or month). Review M5 (180): one total per currency. Income,
 * expenses and net are in the band's currency (`bandCurrency`, else the band on screen's); a gig's
 * expense on a gig in another currency is counted apart, in `otherTotals`, one entry per currency.
 */
export const getFinancialStats = async (
  bandId: string,
  year?: number,
  month?: number,
  bandCurrency?: string | null,
): Promise<{
  data: {
    totalIncome: number;
    totalExpenses: number;
    netProfit: number;
    transactionCount: number;
    otherTotals: LedgerOtherTotals[];
    monthlyData?: { month: string; income: number; expense: number }[];
  } | null;
  error: Error | null;
}> => {
  try {
    const currentYear = year || new Date().getFullYear();
    const startDate = month 
      ? `${currentYear}-${String(month).padStart(2, '0')}-01`
      : `${currentYear}-01-01`;
    const endDate = month
      ? `${currentYear}-${String(month).padStart(2, '0')}-31`
      : `${currentYear}-12-31`;

    const { data: transactions, error } = await readAllPages<any>((from, to) =>
      supabase
        .from('transactions')
        .select('id, amount, type, date, event_id')
        .eq('band_id', bandId)
        .gte('date', startDate)
        .lte('date', endDate)
        .order('id')
        .range(from, to));

    if (error) throw error;

    const rows = (transactions || []) as { amount: number | string; type: string; event_id?: string | null }[];
    const curOf = await gigCurrencies(rows.map((r) => r.event_id), true);
    // Review 12-21 (4): the band's currency is read when not given (the band may
    // not be the active one), so nothing falls back to adding every row together.
    const band = bandCurrency
      ?? bandCurrencyIfActive(bandId)
      ?? (await bandPricingCurrency(bandId))
      ?? null;
    // In cents, per currency ('' = the band's).
    const sums = new Map<string, { income: number; expense: number }>();
    for (const tx of rows) {
      const own = tx.event_id ? curOf.get(String(tx.event_id)) ?? null : null;
      const key = gigOtherCurrency({ currency: own }, band) ?? '';
      const s = sums.get(key) ?? { income: 0, expense: 0 };
      sums.set(key, s);
      const cents = Math.round((Number(tx.amount) || 0) * 100);
      if (tx.type === 'income') s.income += cents;
      else if (tx.type === 'expense') s.expense += cents;
    }
    const mine = sums.get('') ?? { income: 0, expense: 0 };
    const stats = {
      totalIncome: mine.income / 100,
      totalExpenses: mine.expense / 100,
      netProfit: (mine.income - mine.expense) / 100,
      transactionCount: rows.length,
      otherTotals: [...sums.entries()]
        .filter(([k]) => k !== '')
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([currency, v]) => ({ currency, totalIncome: v.income / 100, totalExpenses: v.expense / 100, netProfit: (v.income - v.expense) / 100 })),
    };

    return { data: stats, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

// ============================================
// GIG EXPENSES (plan F2, migration 204)
// ============================================

export interface GigExpense {
  id: string;
  title: string;
  amount: number;
  category?: string | null;
  date: string;
  description?: string | null;
  distance?: number | null;
  distance_unit?: 'mi' | 'km' | null;
  distance_rate?: number | null;
  /** Added with no signal: on this device until it is sent. */
  waiting?: true;
}

const GIG_EXPENSE_COLUMNS = 'id, title, amount, category, date, description';
const DISTANCE_COLUMNS = 'distance, distance_unit, distance_rate';

/**
 * 42703 / PGRST204: a database before 204 (no distance columns yet). Only
 * those codes: review L4, a CHECK on the distance (transactions_distance_shape)
 * names it too, and is an error to show, not a reason to save without it.
 */
const isMissingDistance = (error: { code?: string; message?: string } | null | undefined): boolean =>
  !!error && (error.code === '42703' || error.code === 'PGRST204');

const asGigExpense = (r: GigExpense): GigExpense => ({
  ...r,
  amount: Number(r.amount) || 0,
  ...(r.distance != null ? { distance: Number(r.distance), distance_rate: Number(r.distance_rate) } : {}),
});

/** A gig's expenses as this device keeps them (useGigExpenses). */
const copyOf = (eventId: unknown) => `expenses:${eventId}`;
/** Written here, wherever from (the gig, Money, or what waited with no signal): the copy has it too, or it would be missing with no signal and be entered twice. */
function keepWritten(row: unknown): void {
  const { id, event_id, type, title, amount, category, date, description, distance, distance_unit, distance_rate } = (row ?? {}) as Transaction & GigExpense;
  if (!id || !event_id) return;
  const now = asGigExpense({ id, title, amount, category, date, description, distance, distance_unit, distance_rate });
  void changeCopy<GigExpense[]>(copyOf(event_id), null, (list) =>
    [...list.filter((x) => x.id !== id), ...(type === 'expense' ? [now] : [])].sort((a, b) => String(a.date ?? '').localeCompare(String(b.date ?? ''))));
}

/** The gig's expenses (admins only: RLS returns none to members). */
export const getGigExpenses = async (eventId: string): Promise<{ data: GigExpense[]; error: Error | null }> => {
  const read = (cols: string) =>
    supabase.from('transactions').select(cols).eq('event_id', eventId).eq('type', 'expense').order('date', { ascending: true });
  let { data, error } = await read(`${GIG_EXPENSE_COLUMNS}, ${DISTANCE_COLUMNS}`);
  if (error && isMissingDistance(error)) ({ data, error } = await read(GIG_EXPENSE_COLUMNS));
  if (error) return { data: [], error: new Error(error.message) };
  return {
    data: ((data || []) as unknown as GigExpense[]).map(asGigExpense),
    error: null,
  };
};

/**
 * Adds an expense to the gig (a row from gigExpenses.expenseRow). On a
 * database before 204 the distance columns are dropped: the amount and the
 * description ("120 mi × 0.76") still say it all.
 */
export const addGigExpense = async (row: Record<string, unknown>): Promise<{ error: Error | null; already?: true }> => {
  const { data: { user } } = await getSafeUser();
  if (!user) return { error: new Error(t('Not authenticated')) };
  const insert = (r: Record<string, unknown>) => supabase.from('transactions').insert({ ...r, created_by: user.id });
  let { error } = await insert(row);
  if (error && isMissingDistance(error) && 'distance' in row) {
    const { distance: _d, distance_unit: _u, distance_rate: _r, ...rest } = row;
    ({ error } = await insert(rest));
  }
  // Its own id, there already: an earlier send whose answer was lost. It is saved, once.
  if (error?.code === '23505' && row.id) {
    if (row.event_id) void renewCopy(copyOf(row.event_id), null, () => getGigExpenses(String(row.event_id)));
    return { error: null, already: true };
  }
  if (!error) keepWritten(row);
  return { error: error ? Object.assign(new Error(error.message), { code: error.code }) : null };
};

/** Its distance, its rate and the amount they make: one thing. */
const DISTANCE_KEYS = ['distance', 'distance_unit', 'distance_rate'] as const;

/**
 * 185: corrects a gig expense in place (a row from gigExpenses.expenseRow). Only what differs from
 * `opened` (the expense as the sheet opened with it) is written, and only over it: a title fixed here
 * never puts back an amount another admin changed in Money meanwhile (`changed`: the row as it is now).
 * `mine`: what an earlier try with no answer may have written. `sent`: what this one tried to write.
 * A mileage row that becomes an amount loses its distance; on a database before 204 the distance
 * columns are dropped, as on add.
 */
export const updateGigExpense = async (
  opened: GigExpense,
  row: Record<string, unknown>,
  mine?: Record<string, unknown>,
): Promise<{ data: Transaction | null; error: Error | null; changed?: Transaction; sent: Record<string, unknown> }> => {
  const was = opened as unknown as Record<string, unknown>;
  const differs = (key: string) => key in row && !sameColumn(key, row[key], was[key]);
  const measured = 'distance' in row;
  const money = differs('amount') || DISTANCE_KEYS.some(differs) || (!measured && opened.distance != null);
  const keys = new Set(['title', 'category', 'date'].filter(differs));
  if (money) ['amount', ...(measured || opened.distance != null ? [...DISTANCE_KEYS, 'description'] : [])].forEach((k) => keys.add(k));
  // Typed back to what it was after a save with no answer: written again, or that save would stay.
  Object.keys(mine ?? {}).forEach((k) => keys.add(k));
  const save = async (withDistance: boolean) => {
    const use = [...keys].filter((k) => withDistance || !(DISTANCE_KEYS as readonly string[]).includes(k));
    const updates = Object.fromEntries(use.map((k) => [k, row[k] ?? (k === 'description' && !measured && opened.distance == null ? was[k] : null) ?? null]));
    if (use.length === 0) return { data: opened as unknown as Transaction, error: null, sent: updates };
    const over: Record<string, unknown> = Object.fromEntries(use.filter((k) => k !== 'description').map((k) => [k, was[k] ?? null]));
    // An amount is what it cost over this distance, and money out: turned into money in meanwhile, it is asked too.
    if (use.includes('amount')) {
      over.type = 'expense';
      if (withDistance && 'distance' in opened) DISTANCE_KEYS.forEach((k) => { over[k] = was[k] ?? null; });
    }
    return { ...(await updateTransaction(opened.id, updates as Partial<Transaction>, over as Partial<Transaction>, mine as Partial<Transaction> | undefined)), sent: updates };
  };
  const out = await save(true);
  return isMissingDistance(out.error as { code?: string } | null) ? save(false) : out;
};

/** What of an expense is one thing: its amount goes with the distance and the rate that make it. */
const EXPENSE_UNITS: readonly (readonly string[])[] = [['title'], ['category'], ['date'], ['amount', ...DISTANCE_KEYS]];

/**
 * An expense corrected while it waited on this device, when an `earlier` version of it had already got
 * here. Only what I corrected is written, and only over a value of mine: what another admin corrected
 * meanwhile stays, and the same thing corrected by both writes nothing (`changed`: the expense as it is now).
 * `seen`: theirs, as it was when I chose mine over it. Changed again since, it is asked again.
 */
export const correctSentExpense = async (
  row: Record<string, unknown> & { id: string },
  earlier: readonly Record<string, unknown>[],
  seen?: Record<string, unknown>,
): Promise<{ error: Error | null; changed?: Transaction }> => {
  const { data, error } = await supabase.from('transactions').select('*').eq('id', row.id).maybeSingle();
  if (error) return { error };
  const refused = { error: Object.assign(new Error('Expense not written'), { code: '42501' }) };
  if (!data) return refused;
  const now = data as Record<string, unknown>;
  const clash = async (as: Transaction) => ({ error: null, changed: { ...as, currency: (await gigCurrencies([as.event_id])).get(String(as.event_id)) ?? null } });
  const same = (unit: readonly string[], a: Record<string, unknown>, b: Record<string, unknown>) => unit.every((k) => !(k in now) || sameColumn(k, a[k], b[k]));
  const next: Record<string, unknown> = { ...row };
  for (const unit of EXPENSE_UNITS) {
    if (same(unit, now, row)) continue;
    const corrected = earlier.length === 0 || earlier.some((v) => !same(unit, v, row));
    if (corrected && ![...earlier, ...(seen ? [seen] : [])].some((v) => same(unit, v, now))) return clash(data as Transaction);
    // Theirs, on something I never touched: it stays.
    if (!corrected) for (const k of unit) if (now[k] == null) delete next[k]; else next[k] = now[k];
  }
  const out = await updateGigExpense(data as unknown as GigExpense, next);
  if (out.error) return { error: out.error };
  if (out.changed) return clash(out.changed);
  return out.data ? { error: null } : refused;
};

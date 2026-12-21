import { supabase, getSafeUser } from '../supabase';
import { t } from '@/lib/i18n';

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
  }
): Promise<{ data: Transaction[] | null; error: Error | null }> => {
  try {
    let query = supabase
      .from('transactions')
      .select('*')
      .eq('band_id', bandId)
      .order('date', { ascending: false });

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

    const { data, error } = await query;

    if (error) throw error;

    return { data, error: null };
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

    return { data, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const updateTransaction = async (
  transactionId: string,
  updates: Partial<Transaction>
): Promise<{ data: Transaction | null; error: Error | null }> => {
  try {
    const { data, error } = await supabase
      .from('transactions')
      .update(updates)
      .eq('id', transactionId)
      .select()
      .single();

    if (error) throw error;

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
      .select('id');

    if (error) throw error;
    if (!data || (Array.isArray(data) && data.length === 0)) {
      return { error: Object.assign(new Error(t('Not deleted: only band admins can delete this, or it was already deleted.')), { refused: true }) };
    }

    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

// ============================================
// STATISTICS
// ============================================

export const getFinancialStats = async (
  bandId: string,
  year?: number,
  month?: number
): Promise<{
  data: {
    totalIncome: number;
    totalExpenses: number;
    netProfit: number;
    transactionCount: number;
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

    const { data: transactions, error } = await supabase
      .from('transactions')
      .select('amount, type, date')
      .eq('band_id', bandId)
      .gte('date', startDate)
      .lte('date', endDate);

    if (error) throw error;

    const stats = {
      totalIncome: transactions
        ?.filter(tx => tx.type === 'income')
        .reduce((sum, tx) => sum + Number(tx.amount), 0) || 0,
      totalExpenses: transactions
        ?.filter(tx => tx.type === 'expense')
        .reduce((sum, tx) => sum + Number(tx.amount), 0) || 0,
      netProfit: 0,
      transactionCount: transactions?.length || 0,
    };

    stats.netProfit = stats.totalIncome - stats.totalExpenses;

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

/** The gig's expenses (admins only: RLS returns none to members). */
export const getGigExpenses = async (eventId: string): Promise<{ data: GigExpense[]; error: Error | null }> => {
  const read = (cols: string) =>
    supabase.from('transactions').select(cols).eq('event_id', eventId).eq('type', 'expense').order('date', { ascending: true });
  let { data, error } = await read(`${GIG_EXPENSE_COLUMNS}, ${DISTANCE_COLUMNS}`);
  if (error && isMissingDistance(error)) ({ data, error } = await read(GIG_EXPENSE_COLUMNS));
  if (error) return { data: [], error: new Error(error.message) };
  return {
    data: ((data || []) as unknown as GigExpense[]).map((r) => ({
      ...r,
      amount: Number(r.amount) || 0,
      ...(r.distance != null ? { distance: Number(r.distance), distance_rate: Number(r.distance_rate) } : {}),
    })),
    error: null,
  };
};

/**
 * Adds an expense to the gig (a row from gigExpenses.expenseRow). On a
 * database before 204 the distance columns are dropped: the amount and the
 * description ("120 mi × 0.76") still say it all.
 */
export const addGigExpense = async (row: Record<string, unknown>): Promise<{ error: Error | null }> => {
  const { data: { user } } = await getSafeUser();
  if (!user) return { error: new Error(t('Not authenticated')) };
  const insert = (r: Record<string, unknown>) => supabase.from('transactions').insert({ ...r, created_by: user.id });
  let { error } = await insert(row);
  if (error && isMissingDistance(error) && 'distance' in row) {
    const { distance: _d, distance_unit: _u, distance_rate: _r, ...rest } = row;
    ({ error } = await insert(rest));
  }
  return { error: error ? new Error(error.message) : null };
};

/**
 * 185: corrects a gig expense in place (a row from gigExpenses.expenseRow).
 * A mileage row that becomes an amount loses its distance (`clearDistance`);
 * on a database before 204 the distance columns are dropped, as on add.
 */
export const updateGigExpense = async (
  id: string,
  row: Record<string, unknown>,
  clearDistance = false,
): Promise<{ error: Error | null }> => {
  const update = (r: Record<string, unknown>) => supabase.from('transactions').update(r).eq('id', id);
  const full = clearDistance && !('distance' in row) ? { ...row, distance: null, distance_unit: null, distance_rate: null, description: null } : row;
  let { error } = await update(full);
  if (error && isMissingDistance(error) && 'distance' in full) {
    const { distance: _d, distance_unit: _u, distance_rate: _r, ...rest } = full;
    ({ error } = await update(rest));
  }
  return { error: error ? new Error(error.message) : null };
};

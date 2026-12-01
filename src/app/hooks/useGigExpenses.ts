import { useCallback, useEffect, useState } from 'react';
import { deleteTransaction, getGigExpenses, type GigExpense } from '@/lib/services/transactions';

/**
 * A gig's expenses (plan F2), admins only: loaded when `enabled`, reloaded
 * after an add, removed one by one. Members never ask (RLS would return
 * nothing anyway).
 */
export function useGigExpenses(eventId: string | undefined, enabled: boolean) {
  const [expenses, setExpenses] = useState<GigExpense[]>([]);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!enabled || !eventId) {
      setExpenses([]);
      return;
    }
    let alive = true;
    getGigExpenses(eventId).then(({ data, error: err }) => {
      if (!alive) return;
      setExpenses(data);
      setError(err ? err.message : null);
    });
    return () => {
      alive = false;
    };
  }, [eventId, enabled, reloadKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  const remove = useCallback(async (id: string) => {
    setDeleting(id);
    const { error: err } = await deleteTransaction(id);
    setDeleting(null);
    if (err) {
      setError(err.message);
      return false;
    }
    setExpenses((list) => list.filter((e) => e.id !== id));
    return true;
  }, []);

  return { expenses, reload, remove, deleting, error };
}

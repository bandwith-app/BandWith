import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { deleteTransaction, getGigExpenses, type GigExpense } from '@/lib/services/transactions';
import { t } from '@/lib/i18n';
import { keptRead } from '@/lib/offline/keptCopy';
import { takeBack, waitingAction, waitingActions } from '@/lib/offline/keptActions';
import type { KeptExpense } from '@/lib/offline/keptActionReplay';
import { getIsNetworkOnline } from '@/lib/offline/networkState';
import { enqueueMutation, subscribeToSyncQueue } from '@/lib/offline/syncQueue';
import { useBackOnline } from './useBackOnline';

/**
 * A gig's expenses (plan F2), admins only: loaded when `enabled`, reloaded
 * after an add, removed one by one. Members never ask (RLS would return
 * nothing anyway).
 */
export function useGigExpenses(eventId: string | undefined, enabled: boolean) {
  const [expenses, setExpenses] = useState<GigExpense[]>([]);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Review L6: a delete that failed, for the screen it was asked from (the expense's id and what to say).
  const [deleteError, setDeleteError] = useState<{ id: string; message: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const loadedFor = useRef<string | null>(null);
  /** The list is the copy kept on this device, read then (no signal). */
  const [savedAt, setSavedAt] = useState<number | null>(null);
  /** Not known what was spent: no total and no band fund may be told ("$0 spent" was never read). */
  const [unread, setUnread] = useState(false);

  useEffect(() => {
    if (!enabled || !eventId) {
      setExpenses([]);
      return;
    }
    let alive = true;
    void keptRead(`expenses:${eventId}`, null, () => getGigExpenses(eventId)).then(({ data, error: err, savedAt: at }) => {
      if (!alive) return;
      setUnread(!!err && loadedFor.current !== eventId);
      if (at && loadedFor.current === eventId) return;
      setSavedAt(at ?? null);
      // A reload with no answer keeps the list, and the expense open on it; another gig's never stays.
      if (!err || loadedFor.current !== eventId) setExpenses(data);
      if (!err && !at) loadedFor.current = eventId;
      setError(err ? err.message : null);
    });
    return () => {
      alive = false;
    };
  }, [eventId, enabled, reloadKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  // Added with no signal: shown with the others until they are sent, then as the server has them.
  const [waiting, setWaiting] = useState<GigExpense[]>([]);
  const waited = useRef(0);
  useEffect(() => {
    if (!enabled || !eventId) {
      setWaiting([]);
      return;
    }
    let alive = true;
    const off = subscribeToSyncQueue(() => {
      void waitingActions('add_expense').then(async (all) => {
        const mine = all.filter((x) => x.eventId === eventId).map((x) => ({ ...(x.row as unknown as GigExpense), waiting: true as const }));
        // Sent: read first, or it would blink off the list. The signal gone again: the copy has it (keepWritten).
        if (mine.length < waited.current) {
          const { data, error: err, savedAt: at } = await keptRead(`expenses:${eventId}`, null, () => getGigExpenses(eventId));
          if (alive && !err) {
            setExpenses(data);
            if (at) setSavedAt((v) => v ?? at);
          }
        }
        waited.current = mine.length;
        if (alive) setWaiting(mine);
      });
    });
    return () => {
      alive = false;
      off();
    };
  }, [eventId, enabled]);
  const shown = useMemo(() => {
    const ids = new Set(waiting.map((x) => x.id));
    return waiting.length > 0 ? [...expenses.filter((x) => !ids.has(x.id)), ...waiting] : expenses;
  }, [expenses, waiting]);
  useBackOnline(reload, savedAt !== null || !!error);

  const remove = useCallback(async (id: string) => {
    setDeleting(id);
    setDeleteError(null);
    const like = { row: { id } };
    const noAnswer = () => {
      setDeleting(null);
      setDeleteError({ id, message: t('The expense was not deleted. Check your connection and try again.') });
      return false;
    };
    const waits = (await waitingAction('add_expense', like)) as (KeptExpense & { sent?: true }) | null;
    // Sent once with no answer: it may be on the server, so it is deleted there too, not only here.
    if (waits?.sent && !getIsNetworkOnline()) return noAnswer();
    if (waits) {
      const { was, payload } = await takeBack('add_expense', like);
      if (was !== 'dropped') {
        const { error: err } = was ? await deleteTransaction(id) : { error: { refused: false } };
        if (err && !err.refused) {
          await enqueueMutation('add_expense', { ...(payload ?? waits), sent: true });
          return noAnswer();
        }
        setReloadKey((k) => k + 1);
      }
      setDeleting(null);
      return true;
    }
    const { error: err } = await deleteTransaction(id);
    setDeleting(null);
    if (err) {
      // A refusal is said in the app's words; anything else is most likely the connection.
      setDeleteError({ id, message: err.refused ? err.message : t('The expense was not deleted. Check your connection and try again.') });
      // Review L9: "…or it was already deleted": read the list again, so a row already gone leaves it.
      if (err.refused) setReloadKey((k) => k + 1);
      return false;
    }
    setExpenses((list) => list.filter((e) => e.id !== id));
    return true;
  }, []);

  const clearDeleteError = useCallback(() => setDeleteError(null), []);

  return { expenses: shown, savedAt, unread, reload, remove, deleting, error, deleteError, clearDeleteError };
}

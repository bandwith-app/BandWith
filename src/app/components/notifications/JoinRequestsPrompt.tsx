import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Loader2, X } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { supabase } from '@/lib/supabase';
import { decideJoinRequest, InviteError } from '@/lib/services/invitations';
import { useT } from '@/lib/i18n';

/**
 * UX audit E-14 (migration 256): someone opened a band invite signed in with
 * another email and asked to join. The band's admins answer here: Approve
 * (they join) or Decline (they're told politely; the invite stays open for
 * the invited email). Only admins get these cards, and the server checks it
 * again. Same floating card as PendingInvitesPrompt.
 */
export interface JoinRequestCard {
  notificationId: string;
  requestId: string;
  name: string;
  email: string;
  bandName: string;
  bandId?: string;
}

interface JoinRequestsPromptProps {
  userId: string | null | undefined;
  /** After an approval: refresh the band's members. */
  onDecided?: (approved: boolean) => void;
  onToast?: (message: string, type: 'success' | 'error' | 'info') => void;
  hidden?: boolean;
  /**
   * The current role (Codex rev 2 #5): a card already loaded leaves at once
   * when its band's admin role is handed over (the server hides it from then on).
   */
  isAdminOfBand?: (bandId?: string) => boolean;
}

/** My unread join-request cards whose request is still waiting. */
export async function loadJoinRequestCards(userId: string): Promise<JoinRequestCard[]> {
  const { data } = await supabase
    .from('notifications')
    .select('id, band_id, data')
    .eq('user_id', userId)
    .eq('type', 'system')
    .eq('read', false)
    .eq('data->>kind', 'join_request')
    .order('created_at', { ascending: true })
    .limit(20);
  const rows = (data ?? []) as Array<{ id: string; band_id?: string | null; data: Record<string, string> | null }>;
  const cards = rows
    .map((r) => ({
      notificationId: r.id,
      requestId: r.data?.request_id ?? '',
      name: r.data?.name ?? '',
      email: r.data?.email ?? '',
      bandName: r.data?.band_name ?? '',
      bandId: r.band_id || r.data?.band_id || undefined,
    }))
    .filter((c) => c.requestId);
  if (!cards.length) return [];
  const { data: open } = await supabase
    .from('band_join_requests')
    .select('id, status, expires_at')
    .in('id', cards.map((c) => c.requestId));
  const now = Date.now();
  const waiting = new Set(
    ((open ?? []) as Array<{ id: string; status: string; expires_at: string | null }>)
      .filter((r) => r.status === 'pending' && (!r.expires_at || new Date(r.expires_at).getTime() > now))
      .map((r) => r.id),
  );
  return cards.filter((c) => waiting.has(c.requestId));
}

export function JoinRequestsPrompt({ userId, onDecided, onToast, hidden, isAdminOfBand }: JoinRequestsPromptProps) {
  const t = useT();
  const [cards, setCards] = useState<JoinRequestCard[]>([]);
  const [later, setLater] = useState<string[]>([]);
  const [busy, setBusy] = useState<'approve' | 'decline' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!userId) return;
    void loadJoinRequestCards(userId).then(setCards).catch(() => {});
  }, [userId]);

  useEffect(() => {
    load();
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    window.addEventListener('bw:refresh-invites', load);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('bw:refresh-invites', load);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const current = cards.find((c) => !later.includes(c.requestId) && (!isAdminOfBand || isAdminOfBand(c.bandId)));

  const decide = async (approve: boolean) => {
    if (!current || busy) return;
    setBusy(approve ? 'approve' : 'decline');
    setError(null);
    try {
      await decideJoinRequest(current.requestId, approve);
      onToast?.(
        approve
          ? t('{name} joined {band}', { name: current.name, band: current.bandName })
          : t('Request from {name} declined', { name: current.name }),
        approve ? 'success' : 'info',
      );
      setCards((list) => list.filter((c) => c.requestId !== current.requestId));
      onDecided?.(approve);
    } catch (e) {
      if (e instanceof InviteError && (e.code === 'invite_expired' || e.code === 'invite_not_found')) {
        setCards((list) => list.filter((c) => c.requestId !== current.requestId));
        onToast?.(e.message, 'info');
      } else {
        setError(e instanceof InviteError ? e.message : t('We couldn’t answer the request. Try again.'));
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <AnimatePresence>
      {current && !hidden && (
        <motion.section
          key={current.requestId}
          role="dialog"
          aria-modal="false"
          aria-labelledby="join-request-title"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
          className="bw-pane-float fixed left-4 right-4 bw-status-clear-inset z-[65] mx-auto max-w-md rounded-[24px] bg-sheet text-sheet-foreground p-5 flex flex-col gap-4"
          style={{ bottom: 'calc(var(--safe-bottom) + 96px)' }}
        >
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1 flex flex-col gap-1">
              <p className="bw-label-xs text-sheet-foreground/70">{t('Join request')}</p>
              <h2 id="join-request-title" className="bw-h3 [overflow-wrap:anywhere]">
                {t('{name} wants to join {band}', { name: current.name, band: current.bandName })}
              </h2>
              <p className="bw-body-sm text-sheet-foreground/70 [overflow-wrap:anywhere]">
                {t('With a different email ({email}).', { email: current.email })}
              </p>
            </div>
            <IconButton
              label={t('Decide later')}
              variant="ghost"
              size="sm"
              icon={<X />}
              onClick={() => setLater((l) => [...l, current.requestId])}
              className="text-sheet-foreground -mr-1 -mt-1"
            />
          </div>

          {error && (
            <p role="alert" className="bw-body-sm font-medium text-destructive">
              {error}
            </p>
          )}

          <div className="flex gap-2">
            <PillButton
              variant="outline"
              size="md"
              onClick={() => void decide(false)}
              disabled={!!busy}
              className="flex-1 border-sheet-foreground text-sheet-foreground"
            >
              {busy === 'decline' ? t('Declining…') : t('Decline')}
            </PillButton>
            <PillButton
              size="md"
              onClick={() => void decide(true)}
              disabled={!!busy}
              aria-busy={busy === 'approve'}
              className="flex-[1.4]"
              icon={busy === 'approve' ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : undefined}
            >
              {t('Approve')}
            </PillButton>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}

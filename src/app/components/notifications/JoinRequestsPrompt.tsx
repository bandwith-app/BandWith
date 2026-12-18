import { useCallback, useEffect, useRef, useState } from 'react';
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
  /** The inbox card that announced it, if this admin has one. */
  notificationId: string | null;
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
   * The current role in the card's band (Codex rev 2 #5, r3 #4): a card
   * already loaded leaves at once when that band's admin role is handed over
   * or the band is left (the server hides it from then on).
   */
  isAdminOfBand?: (bandId?: string) => boolean;
}

type OpenRequest = { id: string; band_id: string; accepted_email: string | null; expires_at: string | null };
type RequestNote = { id: string; read: boolean | null; data: Record<string, string> | null };

/**
 * Every request still waiting in a band I administer (Codex 12-17 M8: read
 * from band_join_requests, whose RLS shows them to the band's active admins,
 * so marking the inbox read or a handover never hides one). My own requests
 * are not mine to answer. Its inbox card, read or not, gives the name; an
 * unread card puts it first. A failed lookup throws (the list stays).
 */
export async function loadJoinRequestCards(userId: string, skip: string[] = []): Promise<JoinRequestCard[]> {
  // Codex r8 #12: run-out requests and the ones put off ("Decide later") are
  // left out before the 20-row window, so they never hide a newer applicant.
  let query = supabase
    .from('band_join_requests')
    .select('id, band_id, accepted_email, expires_at')
    .eq('status', 'pending')
    .neq('user_id', userId)
    .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`);
  const ids = skip.filter((x) => /^[0-9A-Za-z-]+$/.test(x));
  if (ids.length) query = query.not('id', 'in', `(${ids.join(',')})`);
  const { data, error } = await query.order('created_at', { ascending: true }).limit(20);
  if (error) throw error;
  const now = Date.now();
  const open = ((data ?? []) as OpenRequest[]).filter((r) => !r.expires_at || new Date(r.expires_at).getTime() > now);
  if (!open.length) return [];

  const [notes, bands] = await Promise.all([
    supabase
      .from('notifications')
      .select('id, read, data')
      .eq('user_id', userId)
      .eq('type', 'system')
      .eq('data->>kind', 'join_request')
      .in('data->>request_id', open.map((r) => r.id)),
    supabase.from('bands').select('id, name').in('id', [...new Set(open.map((r) => r.band_id))]),
  ]);
  const noteOf = new Map<string, RequestNote>();
  for (const n of (notes.data ?? []) as RequestNote[]) {
    const id = n.data?.request_id;
    // The unread one wins when an admin has two cards for one request.
    if (id && (!noteOf.has(id) || !n.read)) noteOf.set(id, n);
  }
  const bandName = new Map(((bands.data ?? []) as Array<{ id: string; name: string | null }>).map((b) => [b.id, b.name ?? '']));

  const cards = open.map((r) => {
    const n = noteOf.get(r.id);
    const email = n?.data?.email || r.accepted_email || '';
    return {
      unread: !!n && !n.read,
      card: {
        notificationId: n?.id ?? null,
        requestId: r.id,
        name: n?.data?.name || email,
        email,
        bandName: n?.data?.band_name || bandName.get(r.band_id) || '',
        bandId: r.band_id,
      },
    };
  });
  // Stable: oldest first within unread, then within the rest.
  return [...cards.filter((c) => c.unread), ...cards.filter((c) => !c.unread)].map((c) => c.card);
}

export function JoinRequestsPrompt({ userId, onDecided, onToast, hidden, isAdminOfBand }: JoinRequestsPromptProps) {
  const t = useT();
  const [cards, setCards] = useState<JoinRequestCard[]>([]);
  const [later, setLater] = useState<string[]>([]);
  const [busy, setBusy] = useState<'approve' | 'decline' | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The ones put off stay out of the next load too (Codex r8 #12).
  const laterRef = useRef<string[]>([]);
  laterRef.current = later;
  const load = useCallback(() => {
    if (!userId) return;
    void loadJoinRequestCards(userId, laterRef.current).then(setCards).catch(() => {});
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
  // Every loaded card put off: the next ones (past the window) come in.
  const allPutOff = cards.length > 0 && cards.every((c) => later.includes(c.requestId));
  useEffect(() => {
    if (allPutOff) load();
  }, [allPutOff, later.length, load]);

  const decide = async (approve: boolean) => {
    if (!current || busy) return;
    setBusy(approve ? 'approve' : 'decline');
    setError(null);
    try {
      const status = await decideJoinRequest(current.requestId, approve);
      // Codex r3 #9: ended meanwhile (the invitation was used, expired or
      // cancelled; another admin answered): the card goes, and the toast says
      // what happened, never "joined".
      if (status !== (approve ? 'approved' : 'declined')) {
        setCards((list) => list.filter((c) => c.requestId !== current.requestId));
        onToast?.(
          status === 'expired'
            ? t('This request expired with its invite.')
            : status === 'approved' || status === 'declined'
              ? t('Another admin already answered this request.')
              : t('This request ended: its invite was used or cancelled.'),
          'info',
        );
        if (status === 'approved') onDecided?.(true);
        return;
      }
      onToast?.(
        approve
          ? t('{name} joined {band}', { name: current.name, band: current.bandName })
          : t('Request from {name} declined', { name: current.name }),
        approve ? 'success' : 'info',
      );
      setCards((list) => list.filter((c) => c.requestId !== current.requestId));
      onDecided?.(approve);
    } catch (e) {
      if (e instanceof InviteError && (e.code === 'invite_expired' || e.code === 'invite_not_found' || e.code === 'join_request_not_found')) {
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

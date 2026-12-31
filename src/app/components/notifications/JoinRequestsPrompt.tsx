import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Loader2, X } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { supabase } from '@/lib/supabase';
import { decideJoinRequest, InviteError } from '@/lib/services/invitations';
import { joinRequestPeople, type JoinRequestPerson } from '@/lib/services/bandLink';
import { instrumentText } from '@/lib/instruments';
import { useT } from '@/lib/i18n';
import { useAutoTurn } from '@/lib/autoOpen';
import { useSystemBack } from '@/lib/backStack';

type TFn = ReturnType<typeof useT>;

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
  /** What they play, how they came and whether they were here before (349). */
  person?: JoinRequestPerson;
}

/** Under "{name} wants to join": what they play and the address they use. */
export function joinRequestLine(c: Pick<JoinRequestCard, 'email' | 'person'>, t: TFn): string {
  const plays = instrumentText(c.person?.instrument);
  if (c.person?.byLink) return [plays, c.email].filter(Boolean).join(' · ');
  return [plays, t('With a different email ({email}).', { email: c.email })].filter(Boolean).join(' · ');
}

/** Nobody comes back unseen: an admin took them out once, or they left. */
export const joinRequestPast = (c: Pick<JoinRequestCard, 'person'>, t: TFn): string | null =>
  c.person?.wasHere === 'removed'
    ? t('An admin removed them from this band before.')
    : c.person?.wasHere === 'left'
      ? t('They were in this band before.')
      : null;

interface JoinRequestsPromptProps {
  userId: string | null | undefined;
  /** After an approval: refresh the band's members. */
  onDecided?: (approved: boolean) => void;
  onToast?: (message: string, type: 'success' | 'error' | 'info') => void;
  hidden?: boolean;
  /** Another page than Home is in front: the card doesn't come there (walk 2-L3). */
  away?: boolean;
  /**
   * The current role in the card's band (Codex rev 2 #5, r3 #4): a card
   * already loaded leaves at once when that band's admin role is handed over
   * or the band is left (the server hides it from then on).
   */
  isAdminOfBand?: (bandId?: string) => boolean;
}

type OpenRequest = { id: string; band_id: string; accepted_email: string | null; expires_at: string | null; created_at: string };
type RequestNote = { id: string; read: boolean | null; data: Record<string, string> | null };

/**
 * Every request still waiting in a band I administer (Codex 12-17 M8: read
 * from band_join_requests, whose RLS shows them to the band's active admins,
 * so marking the inbox read or a handover never hides one). My own requests
 * are not mine to answer. Its inbox card, read or not, gives the name; an
 * unread card puts it first. A failed lookup throws (the list stays).
 *
 * Re-review 12-17: expired rows are left out by the server, before the
 * page limit, so they can't fill it; `skip` (put off or gone this session)
 * pages on to the next ones. A request whose band has no name to show
 * (band lookup failed, no inbox card) is not offered until it has one:
 * Approve must say which band. Re-review 3/4: a page with nothing to offer
 * is looked past (keyset on created_at, id, for this load only, so the
 * unnamed ones come back once the lookup works) until one has or the
 * requests end; nothing named at all throws (the list stays).
 */
export async function loadJoinRequestCards(userId: string, skip: string[] = [], bandId?: string): Promise<JoinRequestCard[]> {
  let after: Cursor | null = null;
  let failure: unknown = null;
  for (;;) {
    const page = await loadJoinRequestPage(userId, skip, after, bandId);
    if (page.cards.length) return page.cards;
    failure = page.bandsError ?? failure;
    if (!page.last) break;
    after = page.last;
  }
  if (failure) throw failure;
  return [];
}

const PAGE = 20;
type Cursor = { created_at: string; id: string };

/** One page: its cards (named only), where a full page ends (null: no more), and a failed band lookup. */
async function loadJoinRequestPage(
  userId: string,
  skip: string[],
  after: Cursor | null,
  bandId?: string,
): Promise<{ cards: JoinRequestCard[]; last: Cursor | null; bandsError: unknown }> {
  let q = supabase
    .from('band_join_requests')
    .select('id, band_id, accepted_email, expires_at, created_at')
    .eq('status', 'pending')
    .neq('user_id', userId);
  // One band's requests only (Band members, "Asked to join"): review L4.
  if (bandId) q = q.eq('band_id', bandId);
  // Not expired, and (past a page) after the cursor: one or=() so both hold.
  const live = `expires_at.is.null,expires_at.gt.${new Date().toISOString()}`;
  const at = after ? JSON.stringify(after.created_at) : '';
  q = after
    ? q.or(`and(or(${live}),or(created_at.gt.${at},and(created_at.eq.${at},id.gt.${JSON.stringify(after.id)})))`)
    : q.or(live);
  if (skip.length) q = q.not('id', 'in', `(${skip.join(',')})`);
  const { data, error } = await q.order('created_at', { ascending: true }).order('id', { ascending: true }).limit(PAGE);
  if (error) throw error;
  const read = (data ?? []) as OpenRequest[];
  const end = read[read.length - 1];
  const last = read.length === PAGE && end ? { created_at: end.created_at, id: end.id } : null;
  const now = Date.now();
  const open = read.filter((r) => !r.expires_at || new Date(r.expires_at).getTime() > now);
  if (!open.length) return { cards: [], last, bandsError: null };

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

  const all = open.map((r) => {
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
      } as JoinRequestCard,
    };
  });
  // Re-review 2: the named ones still come; an unnamed one waits for a
  // load whose band lookup works (it is never skipped).
  const cards = all.filter((c) => c.card.bandName);
  const people = await joinRequestPeople(cards.map((c) => c.card.requestId));
  for (const { card } of cards) {
    const person = people.get(card.requestId);
    if (!person) continue;
    card.person = person;
    if (person.byLink && person.name) card.name = person.name;
  }
  // Stable: oldest first within unread, then within the rest.
  return {
    cards: [...cards.filter((c) => c.unread), ...cards.filter((c) => !c.unread)].map((c) => c.card),
    last,
    bandsError: bands.error ?? null,
  };
}

export function JoinRequestsPrompt({ userId, onDecided, onToast, hidden, away, isAdminOfBand }: JoinRequestsPromptProps) {
  const t = useT();
  const [cards, setCards] = useState<JoinRequestCard[]>([]);
  const [read, setRead] = useState(false);
  const [later, setLater] = useState<string[]>([]);
  const [busy, setBusy] = useState<'approve' | 'decline' | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Put off or gone this session: the next load pages past them.
  const skip = useRef<string[]>([]);
  // Re-review 3: only the newest load lands, and never with a card taken
  // away while it was on its way.
  const generation = useRef(0);
  const load = useCallback(() => {
    if (!userId) return;
    const mine = ++generation.current;
    void loadJoinRequestCards(userId, skip.current)
      .then((list) => {
        setRead(true);
        if (mine === generation.current) setCards(list.filter((c) => !skip.current.includes(c.requestId)));
      })
      .catch(() => setRead(true));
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

  const waiting = cards.filter((c) => !later.includes(c.requestId) && (!isAdminOfBand || isAdminOfBand(c.bandId)));
  const current = waiting[0];
  const past = current && joinRequestPast(current, t);
  // Somebody else asks too: a toast would lie over that card's own buttons, so what happened to this one is said in it.
  const [just, setJust] = useState<string | null>(null);
  const tell = (message: string, type: 'success' | 'info') => (waiting.length > 1 ? setJust(message) : onToast?.(message, type));

  /** This request is done for the session; the last one shown loads the next ones. */
  const putAway = (requestId: string, remove: boolean) => {
    skip.current = [...new Set([...skip.current, requestId])];
    if (remove) setCards((list) => list.filter((c) => c.requestId !== requestId));
    else setLater((l) => [...l, requestId]);
    if (!cards.some((c) => c.requestId !== requestId && !later.includes(c.requestId))) load();
  };

  // One thing at a time (lib/autoOpen): after an invite, before the other questions.
  const myTurn = useAutoTurn('join', 'join', !userId || hidden ? false : current ? true : read ? false : 'reading', { gate: !away });
  // Home's card, like the invite's: on another tab it covered that tab's list.
  const up = !!current && !hidden && !away && myTurn;
  // Back and Escape: "Decide later".
  useSystemBack(up, () => {
    if (current && !busy) putAway(current.requestId, false);
  }, { always: true });

  const decide = async (approve: boolean) => {
    if (!current || busy) return;
    setBusy(approve ? 'approve' : 'decline');
    setError(null);
    setJust(null);
    try {
      const status = await decideJoinRequest(current.requestId, approve);
      // Codex r3 #9: ended meanwhile (the invitation was used, expired or
      // cancelled; another admin answered): the card goes, and the toast says
      // what happened, never "joined".
      if (status !== (approve ? 'approved' : 'declined')) {
        setCards((list) => list.filter((c) => c.requestId !== current.requestId));
        tell(
          status === 'closed'
            ? t('This request closed by itself. Nothing was changed.')
            : status === 'expired'
            ? t('This request expired with its invite.')
            : status === 'approved' || status === 'declined'
              ? t('Another admin already answered this request.')
              : t('This request ended: its invite was used or canceled.'),
          'info',
        );
        if (status === 'approved') onDecided?.(true);
        return;
      }
      tell(
        approve
          ? t('{name} joined {band}', { name: current.name, band: current.bandName })
          : t('Request from {name} declined', { name: current.name }),
        approve ? 'success' : 'info',
      );
      putAway(current.requestId, true);
      onDecided?.(approve);
    } catch (e) {
      if (e instanceof InviteError && (e.code === 'invite_expired' || e.code === 'invite_not_found' || e.code === 'join_request_not_found')) {
        putAway(current.requestId, true);
        tell(e.message, 'info');
      } else {
        setError(e instanceof InviteError ? e.message : t('We couldn’t answer the request. Try again.'));
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <AnimatePresence>
      {current && up && (
        <motion.section
          key={current.requestId}
          role="dialog"
          aria-modal="false"
          aria-labelledby="join-request-title"
          data-bw-auto=""
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
          className="bw-pane-float bw-tab-float fixed left-4 right-4 bw-status-clear-inset z-[65] mx-auto max-w-md rounded-[24px] bg-sheet text-sheet-foreground p-5 flex flex-col gap-4"
          style={{ bottom: 'calc(var(--safe-bottom) + 96px)' }}
        >
          {just && <p role="status" className="bw-body-sm font-medium [overflow-wrap:anywhere] border-b border-sheet-foreground/20 pb-3">{just}</p>}
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1 flex flex-col gap-1">
              <p className="bw-label-xs text-sheet-foreground/70">
                {waiting.length > 1 ? t('{count} people ask to join', { count: waiting.length }) : t('Join request')}
              </p>
              <h2 id="join-request-title" className="bw-h3 [overflow-wrap:anywhere]">
                {t('{name} wants to join {band}', { name: current.name, band: current.bandName })}
              </h2>
              <p className="bw-body-sm text-sheet-foreground/70 [overflow-wrap:anywhere]">
                {joinRequestLine(current, t)}
              </p>
              {past && <p className="bw-body-sm font-medium [overflow-wrap:anywhere]">{past}</p>}
            </div>
            <IconButton
              label={t('Decide later')}
              variant="ghost"
              size="sm"
              icon={<X />}
              onClick={() => {
                setJust(null);
                putAway(current.requestId, false);
              }}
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

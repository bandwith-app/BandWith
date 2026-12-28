import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Loader2, Users, X } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import {
  acceptInvitation,
  declineInvitation,
  getMyPendingInvitations,
  InviteError,
  type PendingInvitation,
} from '@/lib/services/invitations';
import { useT } from '@/lib/i18n';
import { useAuth } from '@/lib/AuthContext';
import { useOptionalBand } from '@/lib/BandContext';
import { useAutoTurn } from '@/lib/autoOpen';
import { useSystemBack } from '@/lib/backStack';

interface PendingInvitesPromptProps {
  userId: string | null | undefined;
  /** Called after joining, with the band id (refresh bands, switch to it). */
  onJoined: (bandId: string, bandName: string) => void;
  onToast?: (message: string, type: 'success' | 'error' | 'info') => void;
  /** Hide while another full-screen surface is open. */
  hidden?: boolean;
  /** Another page than Home is in front: nothing comes by itself there (walk 2-L3). One asked for does. */
  away?: boolean;
}

const DISMISSED_KEY = 'bw:dismissed_invites';

function readDismissed(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(DISMISSED_KEY) || '[]');
  } catch {
    return [];
  }
}

function writeDismissed(ids: string[]) {
  try {
    sessionStorage.setItem(DISMISSED_KEY, JSON.stringify(ids));
  } catch {
    // storage unavailable: the card just comes back next launch
  }
}

// Bands whose invite was declined on this device: their notice then says
// "You already answered this invite" (the server keeps no answer for us to read).
const ANSWERED_KEY = 'bw:answered_invite_bands';

function readAnswered(): string[] {
  try {
    return JSON.parse(localStorage.getItem(ANSWERED_KEY) || '[]');
  } catch {
    return [];
  }
}

function rememberAnswered(bandId: string) {
  try {
    localStorage.setItem(ANSWERED_KEY, JSON.stringify([...readAnswered().filter((id) => id !== bandId), bandId].slice(-50)));
  } catch {
    // storage unavailable: the notice says the invite expired instead
  }
}

const REFRESH_EVENT = 'bw:refresh-invites';

interface RefreshDetail {
  /** Opened from a band-invite notice: say why when its invite is not there. */
  fromNotice?: boolean;
  /** The notice's band. */
  bandId?: string | null;
}

/**
 * A band-invite notice was tapped (Dec 20 feedback 203): the invite card
 * shows, or a line says why it can't (expired, already answered, couldn't
 * load with Try again), instead of a plain Home.
 */
export function openInviteNotice(bandId?: string | null): void {
  window.dispatchEvent(new CustomEvent<RefreshDetail>(REFRESH_EVENT, { detail: { fromNotice: true, bandId: bandId ?? null } }));
}

type NoticeProblem = { kind: 'expired' | 'answered' | 'failed'; bandId: string | null };

/**
 * Card shown to signed-in users who have a pending band invitation
 * (invite sent to an email that already has an account).
 */
export function PendingInvitesPrompt({ userId, onJoined, onToast, hidden, away }: PendingInvitesPromptProps) {
  const t = useT();
  const { refreshProfile } = useAuth();
  const [invites, setInvites] = useState<PendingInvitation[]>([]);
  // The first read has answered; asked for from its notice, the card comes without waiting in line.
  const [read, setRead] = useState(false);
  const [asked, setAsked] = useState<string | null>(null);
  const [busy, setBusy] = useState<'join' | 'decline' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<NoticeProblem | null>(null);
  const [retrying, setRetrying] = useState(false);
  // The bands I am in (none on the onboarding screens): a notice of one of
  // them was answered by joining.
  const myBands = useOptionalBand()?.bands;
  const myBandsRef = useRef(myBands);
  myBandsRef.current = myBands;
  const loadRef = useRef<(includeDismissed: boolean, notice?: RefreshDetail) => Promise<void>>(async () => {});
  // Dec 20 feedback 202: Decline asks first (it can't be undone, and the
  // admin who invited is told).
  // Which invite is asking: another one coming to the front never inherits it.
  const [confirmDeclineId, setConfirmDeclineId] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const load = (includeDismissed: boolean, notice?: RefreshDetail) =>
      getMyPendingInvitations().then(
        (list) => {
          if (cancelled) return;
          const dismissed = includeDismissed ? [] : readDismissed();
          const shown = list.filter((i) => !dismissed.includes(i.id));
          setRead(true);
          if (!notice?.fromNotice) {
            setInvites(shown);
            return;
          }
          // From a notice: its band's invite first; none open says why (203).
          const bandId = notice.bandId ?? null;
          const mine = bandId ? shown.filter((i) => i.bandId === bandId) : shown;
          if (mine.length > 0) {
            setProblem(null);
            setAsked(mine[0].id);
            setInvites([...mine, ...shown.filter((i) => !mine.includes(i))]);
            return;
          }
          setInvites(shown);
          const answered =
            !!bandId && (!!myBandsRef.current?.some((b) => String(b.id) === bandId) || readAnswered().includes(bandId));
          setProblem({ kind: answered ? 'answered' : 'expired', bandId });
        },
        () => {
          // A failed read is not "no invites": quiet on launch, said after a notice tap.
          if (cancelled) return;
          setRead(true);
          if (!notice?.fromNotice) return;
          setProblem({ kind: 'failed', bandId: notice.bandId ?? null });
        },
      );
    loadRef.current = load;
    void load(false);
    // A push about a new invite (or the app coming back) reloads the list;
    // an invite the user just got is shown even if an older one was dismissed.
    const onRefresh = (e: Event) => void load(true, (e as CustomEvent<RefreshDetail | null>).detail ?? undefined);
    const onVisible = () => { if (document.visibilityState === 'visible') void load(false); };
    window.addEventListener(REFRESH_EVENT, onRefresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.removeEventListener(REFRESH_EVENT, onRefresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [userId]);

  const current = invites[0];
  const confirmDecline = !!current && confirmDeclineId === current.id;
  // One thing at a time (lib/autoOpen): an invite comes before everything else that opens by itself.
  const myTurn = useAutoTurn('invite', 'invite', !userId || hidden ? false : current ? true : read ? false : 'reading', { gate: !away });
  const up = !!current && !hidden && (myTurn || asked === current.id);
  const problemUp = !!problem && !current && !hidden;
  // Back and Escape: "Decide later", or closing the line that says why there is no invite.
  useSystemBack(up || problemUp, () => {
    if (problemUp) setProblem(null);
    else if (!busy) handleLater();
  }, { always: true });
  // An error belongs to the invite it happened on.
  useEffect(() => {
    setError(null);
  }, [current?.id]);

  const next = () => {
    setError(null);
    setInvites((list) => list.slice(1));
  };

  const handleLater = () => {
    if (!current) return;
    writeDismissed([...readDismissed(), current.id]);
    next();
  };

  const handleJoin = async () => {
    if (!current || busy) return;
    setBusy('join');
    setError(null);
    try {
      const bandId = await acceptInvitation({ invitationId: current.id });
      // Joining switches a solo account to member (server side): read the
      // profile again so the app leaves solo mode and shows the band.
      await refreshProfile();
      onToast?.(t('You joined {band}', { band: current.bandName }), 'success');
      onJoined(bandId, current.bandName);
      next();
    } catch (e) {
      setError(e instanceof InviteError ? e.message : t('We couldn’t join the band. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  const handleDecline = async () => {
    if (!current || busy) return;
    if (!confirmDecline) {
      setConfirmDeclineId(current.id);
      return;
    }
    setBusy('decline');
    setError(null);
    try {
      await declineInvitation(current.id);
      rememberAnswered(current.bandId);
      onToast?.(t('Invite from {band} declined', { band: current.bandName }), 'info');
      setConfirmDeclineId(null);
      next();
    } catch {
      setError(t('We couldn’t decline the invite. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  const retryNotice = async () => {
    if (!problem || retrying) return;
    // The card stays (with its spinner) until the new answer replaces it.
    setRetrying(true);
    await loadRef.current(true, { fromNotice: true, bandId: problem.bandId });
    setRetrying(false);
  };

  const problemTitle =
    problem?.kind === 'failed'
      ? t('Couldn’t load the invite')
      : problem?.kind === 'answered'
        ? t('You already answered this invite')
        : t('This invite expired');

  const initials = current?.bandName
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <AnimatePresence>
      {problem && problemUp && (
        <motion.section
          key="invite-notice-problem"
          role="dialog"
          aria-modal="false"
          aria-labelledby="invite-notice-problem-title"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
          className="bw-pane-float bw-tab-float fixed left-4 right-4 bw-status-clear-inset z-[65] mx-auto max-w-md rounded-[24px] bg-sheet text-sheet-foreground p-5 flex flex-col gap-4"
          style={{ bottom: 'calc(var(--safe-bottom) + 96px)' }}
        >
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1 flex flex-col gap-1">
              <p className="bw-label-xs text-sheet-foreground/70">{t('Band invite')}</p>
              <h2 id="invite-notice-problem-title" className="bw-h3 [overflow-wrap:anywhere]">
                {problemTitle}
              </h2>
              {problem.kind === 'expired' && <p className="bw-body-sm text-sheet-foreground/70">{t('Ask the band for a new one.')}</p>}
            </div>
            {/* The others have Close as their button: once is enough. */}
            {problem.kind === 'failed' && <IconButton label={t('Close')} variant="ghost" size="sm" icon={<X />} onClick={() => setProblem(null)} className="text-sheet-foreground -mr-1 -mt-1" />}
          </div>
          {problem.kind === 'failed' ? (
            <PillButton size="md" onClick={() => void retryNotice()} loading={retrying}>
              {t('Try again')}
            </PillButton>
          ) : (
            <PillButton size="md" onClick={() => setProblem(null)}>
              {t('Close')}
            </PillButton>
          )}
        </motion.section>
      )}
      {current && up && (
        <motion.section
          key={current.id}
          role="dialog"
          aria-modal="false"
          aria-labelledby="pending-invite-title"
          data-bw-auto=""
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
          className="bw-pane-float bw-tab-float fixed left-4 right-4 bw-status-clear-inset z-[65] mx-auto max-w-md rounded-[24px] bg-sheet text-sheet-foreground p-5 flex flex-col gap-4"
          style={{ bottom: 'calc(var(--safe-bottom) + 96px)' }}
        >
          {/* Figma: Home / Pending band invite (dark card) */}
          <div className="flex items-start gap-3">
            {current.bandLogoUrl ? (
              <img src={current.bandLogoUrl} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover" />
            ) : (
              <div
                aria-hidden
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground bw-h3"
              >
                {initials}
              </div>
            )}
            <div className="min-w-0 flex-1 flex flex-col gap-1">
              <p className="bw-label-xs text-sheet-foreground/70">{t('Band invite')}</p>
              <h2 id="pending-invite-title" className="bw-h3 [overflow-wrap:anywhere]">
                {current.inviterName
                  ? t('{name} invited you to join {band}', { name: current.inviterName, band: current.bandName })
                  : t('You’re invited to join {band}', { band: current.bandName })}
              </h2>
              <p className="flex items-center gap-1.5 bw-body-sm text-sheet-foreground/70">
                <Users aria-hidden className="h-4 w-4" />
                {current.memberCount === 1
                  ? t('{count} member', { count: current.memberCount })
                  : t('{count} members', { count: current.memberCount })}
                {' · '}
                {current.role === 'admin' ? t('as admin') : t('as member')}
              </p>
            </div>
            <IconButton label={t('Decide later')} variant="ghost" size="sm" icon={<X />} onClick={handleLater} className="text-sheet-foreground -mr-1 -mt-1" />
          </div>

          {error && (
            <p role="alert" className="bw-body-sm font-medium text-destructive">
              {error}
            </p>
          )}

          {confirmDecline && (
            <p className="bw-body-sm" data-testid="decline-confirm">
              {current.inviterName
                ? t('Decline {band}? {name} will know. To join later you need a new invite.', { band: current.bandName, name: current.inviterName })
                : t('Decline {band}? The band will know. To join later you need a new invite.', { band: current.bandName })}
            </p>
          )}

          <div className="flex gap-2">
            {confirmDecline ? (
              <>
                <PillButton
                  variant="outline"
                  size="md"
                  onClick={() => setConfirmDeclineId(null)}
                  disabled={!!busy}
                  className="flex-1 border-sheet-foreground text-sheet-foreground"
                >
                  {t('Keep the invite')}
                </PillButton>
                <PillButton
                  size="md"
                  onClick={handleDecline}
                  disabled={!!busy}
                  className="flex-1 bg-destructive-solid text-white"
                >
                  {busy === 'decline' ? t('Declining…') : t('Decline invite')}
                </PillButton>
              </>
            ) : (
              <>
            <PillButton
              variant="outline"
              size="md"
              onClick={handleDecline}
              disabled={!!busy}
              className="flex-1 border-sheet-foreground text-sheet-foreground"
            >
              {busy === 'decline' ? t('Declining…') : t('Decline')}
            </PillButton>
            <PillButton
              size="md"
              onClick={handleJoin}
              disabled={!!busy}
              aria-busy={busy === 'join'}
              className="flex-[1.4]"
              icon={busy === 'join' ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : undefined}
            >
              {busy === 'join' ? t('Joining…') : t('Join')}
            </PillButton>
              </>
            )}
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}

export default PendingInvitesPrompt;

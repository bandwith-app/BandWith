import { useEffect, useRef, useState } from 'react';
import { PillButton } from '@/app/components/bw/Form';
import { useAuth } from '@/lib/AuthContext';
import { acceptInvitation, askedToJoin, InviteError, inviteErrorMessage, invitationState, previewInvitation, requestJoinWithInvite, undeclineInvitation } from '@/lib/services/invitations';
import { keptInvite } from '@/lib/pendingInvite';
import { openInviteNotice } from './PendingInvitesPrompt';
import { InviteCard } from './InviteCard';
import { useOptionalBand } from '@/lib/BandContext';
import { lookBandLink, type BandLinkLook } from '@/lib/services/bandLink';
import { BandLinkNotice } from './BandLinkNotice';
import { useT } from '@/lib/i18n';

interface InviteLinkNoticeProps {
  token: string;
  /** False: found from before (pendingInvite.ts), not tapped now. Then only an invite still open says something. */
  opened?: boolean;
  /** The invite is over, or this account's own card has it: forget the token. */
  onDone: () => void;
  /** "Not now", or asked to join: kept, but not shown again to this account by itself. */
  onLater?: () => void;
  /** Already in the band of this invite: its button to open it. */
  onOpenBand?: (bandId: string) => void;
  /** Accepted before signing in: joined now, with this account. */
  onJoined?: (bandId: string) => void;
  /** Sign out keeping the token, so the invite opens for the right account. */
  onSignOut: () => void;
}

type State =
  | { kind: 'loading' }
  | { kind: 'other-account'; email: string; band: string }
  /** Dec 20 feedback 205: asked to join with this account; an admin decides. */
  | { kind: 'asked'; band: string; member: boolean; /** Asked before, and still waiting. */ before?: boolean; /** Where "Open {band}" goes. */ bandId?: string }
  | { kind: 'link'; look: BandLinkLook }
  /** They said no to it, and it can still be opened again (348). */
  | { kind: 'declined'; band: string }
  | { kind: 'error'; message: string };

/**
 * An invite link opened while signed in. Sent to this account's email: the
 * pending-invite card shows it (asked to reload, even if dismissed earlier).
 * Sent to another address, or no longer valid: say so here, instead of
 * opening the app with nothing happening.
 */
export default function InviteLinkNotice({ token, opened = true, onDone, onLater, onOpenBand, onJoined, onSignOut }: InviteLinkNoticeProps) {
  const t = useT();
  const { user } = useAuth();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const openBandRef = useRef(onOpenBand);
  openBandRef.current = onOpenBand;
  const joinedRef = useRef(onJoined);
  joinedRef.current = onJoined;
  /** Taken back: the same link is read again. */
  const [round, setRound] = useState(0);
  const myEmail = (user?.email || '').toLowerCase();
  // An old link to a band they're in: nothing changes under them, the card offers it.
  const currentBandId = useOptionalBand()?.selectedBand?.id;
  useEffect(() => {
    let alive = true;
    setState({ kind: 'loading' });
    lookBandLink(token)
      .catch((e) => {
        if (e instanceof InviteError && e.code === 'network') throw e;
        return null;
      })
      .then(async (look) => {
        if (look) {
          if (!alive) return;
          // Found from before: only one they can still ask with says something.
          if (!opened && (look.me || look.state !== 'on')) onDoneRef.current();
          else setState({ kind: 'link', look });
          return;
        }
        const invite = await previewInvitation(token);
        if (!alive) return;
        if ((invite.email || '').toLowerCase() === myEmail) {
          const kept = keptInvite();
          // They said yes before signing in (Google and Apple load the page again): not asked twice (2-A1).
          if (kept?.token === token && kept.accepted) {
            const bandId = await acceptInvitation({ token }).catch(() => null);
            if (bandId) {
              onDoneRef.current();
              joinedRef.current?.(bandId);
              return;
            }
            if (!alive) return;
          }
          // Tapped just now: asked for, so its card comes wherever they are, as from its notice.
          if (opened) openInviteNotice(invite.band.id);
          else window.dispatchEvent(new Event('bw:refresh-invites'));
          onDoneRef.current();
          return;
        }
        // Asked already (P3): nothing to ask again.
        const before = !!user?.id && (await askedToJoin(invite.id, user.id).catch(() => false));
        if (!alive) return;
        setState(before ? { kind: 'asked', band: invite.band.name, member: false, before } : { kind: 'other-account', email: invite.email, band: invite.band.name });
      })
      .catch(async (e) => {
        if (!alive) return;
        const code = e instanceof InviteError ? e.code : 'network';
        // No answer, and nobody asked now: it is read again next time.
        if (!opened && (code === 'network' || code === 'server')) return;
        // Not open any more: what became of it, so somebody who used it isn't told that it "isn't valid".
        const was = code === 'invite_not_found' ? await invitationState(token) : null;
        if (!alive) return;
        if (!opened) {
          onDoneRef.current();
          return;
        }
        if (was?.state === 'member' && was.bandId) setState({ kind: 'asked', band: was.bandName ?? '', member: true, bandId: was.bandId }); else if (was?.state === 'declined' && was.canUndo) setState({ kind: 'declined', band: was.bandName ?? '' });
        else if (was?.state === 'accepted') setState({ kind: 'error', message: t('It was already used. Ask your band admin for a new one.') });
        else if (was?.state === 'expired') setState({ kind: 'error', message: inviteErrorMessage('invite_expired') });
        else setState({ kind: 'error', message: e instanceof InviteError ? e.message : inviteErrorMessage('network') });
      });
    return () => {
      alive = false;
    };
    // `t` only words an answer already on its way.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, myEmail, opened, round]);

  const open = state.kind !== 'loading';
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  // 205: join with the account you're in, instead of only signing out. The
  // band's admins approve it (256), so the invite's address stays theirs.
  const askToJoin = async () => {
    if (state.kind !== 'other-account' || asking) return;
    setAsking(true);
    setAskError(null);
    try {
      const r = await requestJoinWithInvite(token);
      setState({ kind: 'asked', band: state.band, member: r.status === 'member' });
      if (r.status === 'member') window.dispatchEvent(new Event('bw:refresh-invites'));
    } catch (e) {
      setAskError(e instanceof InviteError ? e.message : t('We couldn’t send your request. Try again.'));
    } finally {
      setAsking(false);
    }
  };

  const takeBack = async () => {
    if (asking) return;
    setAsking(true);
    setAskError(null);
    try {
      await undeclineInvitation(token);
      setRound((n) => n + 1);
    } catch (e) {
      setAskError(e instanceof InviteError ? e.message : t('We couldn’t open the invite again. Try again.'));
    } finally {
      setAsking(false);
    }
  };

  const toOpen = state.kind === 'asked' && state.member && state.bandId && state.bandId !== currentBandId ? state.bandId : null;
  const close = (state.kind === 'asked' && !state.member) || state.kind === 'other-account' || (state.kind === 'link' && !state.look.me && state.look.state === 'on') ? onLater ?? onDone : onDone;
  return (
    // Tapped now: in front of the open page. Found from before: a card that takes nothing away.
    <InviteCard open={open} front={opened} cardKey="invite-link-notice" labelledBy="invite-link-title" onBack={() => { if (!asking) close(); }} onElsewhere={() => { if (!asking) close(); }}>
          {state.kind === 'link' ? <BandLinkNotice look={state.look} onDone={onDone} onLater={onLater ?? onDone} /> : (<>
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1 flex flex-col gap-1">
              <p className="bw-label-xs text-sheet-foreground/70">{t('Band invite')}</p>
              <h2 id="invite-link-title" className="bw-h3 [overflow-wrap:anywhere]">
                {state.kind === 'other-account'
                  ? t('This invite is for {email}', { email: state.email })
                  : state.kind === 'asked'
                    ? state.member
                      ? t('You’re already in {band}', { band: state.band })
                      : state.before
                        ? t('Request sent, waiting for {band}', { band: state.band })
                        : t('Request sent to {band}', { band: state.band })
                    : state.kind === 'declined'
                      ? t('You declined this invite')
                      : t('This invite can’t be opened')}
              </h2>
              <p className="bw-body-sm text-sheet-foreground/70 [overflow-wrap:anywhere]">
                {state.kind === 'other-account'
                  ? t('You’re signed in as {account}. Ask to join {band} with this account, or sign out and open the invite with {email}.', {
                      account: user?.email || '',
                      band: state.band,
                      email: state.email,
                    })
                  : state.kind === 'asked'
                    ? state.member
                      ? null
                      : t('An admin of {band} approves it. You’ll get a notification.', { band: state.band })
                  : state.kind === 'declined'
                    ? t('Changed your mind? Open it again and join {band}.', { band: state.band })
                  : state.kind === 'error'
                    ? state.message
                    : null}
              </p>
            </div>
          </div>
          {askError && (
            <p role="alert" className="bw-body-sm font-medium text-destructive">{askError}</p>
          )}
          {state.kind === 'other-account' ? (
            <div className="flex flex-col gap-2">
              <PillButton size="md" onClick={() => void askToJoin()} loading={asking}>
                {t('Ask to join with this email')}
              </PillButton>
              <div className="flex gap-2">
                <PillButton variant="outline" size="md" onClick={onLater ?? onDone} disabled={asking} className="flex-1 border-sheet-foreground text-sheet-foreground">
                  {t('Not now')}
                </PillButton>
                <PillButton variant="outline" size="md" onClick={onSignOut} disabled={asking} className="flex-1 border-sheet-foreground text-sheet-foreground">
                  {t('Sign out')}
                </PillButton>
              </div>
            </div>
          ) : state.kind === 'declined' ? (
            <div className="flex gap-2">
              <PillButton variant="outline" size="md" onClick={onDone} disabled={asking} className="flex-1 border-sheet-foreground text-sheet-foreground">
                {t('Close')}
              </PillButton>
              <PillButton size="md" onClick={() => void takeBack()} loading={asking} className="flex-1">
                {t('Open it again')}
              </PillButton>
            </div>
          ) : toOpen && state.kind === 'asked' ? (
            <div className="flex flex-col gap-2">
              <PillButton size="md" onClick={() => { openBandRef.current?.(toOpen); onDone(); }}>
                {t('Open {band}', { band: state.band })}
              </PillButton>
              <PillButton variant="outline" size="md" onClick={onDone} className="border-sheet-foreground text-sheet-foreground">
                {t('Close')}
              </PillButton>
            </div>
          ) : (
            <PillButton size="md" onClick={state.kind === 'asked' && !state.member ? onLater ?? onDone : onDone}>
              {t('Close')}
            </PillButton>
          )}
          </>)}
    </InviteCard>
  );
}

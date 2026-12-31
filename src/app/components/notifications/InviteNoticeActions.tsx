import React, { useEffect, useRef } from 'react';
import { PillButton } from '@/app/components/bw/Form';
import { useT } from '@/lib/i18n';
import { useAuth } from '@/lib/AuthContext';
import { onLeaveCancelled } from '@/lib/unsavedGuard';
import { AlreadyInBandError, decideJoinRequest, InviteError, inviteToBand, joinRequestStatus, type JoinRequestStatus } from '@/lib/services/invitations';
import { joinRequestPeople, type JoinRequestPerson } from '@/lib/services/bandLink';
import { joinRequestPast } from './JoinRequestsPrompt';

/** The inbox notices this answers (Dec 20 feedback 202, 206, 291). */
export const inviteNoticeKind = (n: { type: string; data?: Record<string, unknown> }): 'join_request' | 'invite_declined' | null => {
  const kind = n.data?.kind;
  if (kind === 'join_request' && typeof n.data?.request_id === 'string') return 'join_request';
  if (kind === 'invite_declined' && typeof n.data?.invitation_id === 'string') return 'invite_declined';
  return null;
};

const OPEN_INVITE_KEY = 'bw:members-open-invite';

/** Band members opens with its Invite sheet (from "Invite someone else"). */
export function requestInviteSheet() {
  try {
    sessionStorage.setItem(OPEN_INVITE_KEY, '1');
  } catch {
    /* storage blocked: Members just opens */
  }
  window.dispatchEvent(new Event(OPEN_INVITE_KEY));
}

/** Band members: asked to open its Invite sheet? Asks once. */
export function takeInviteSheetRequest(): boolean {
  try {
    if (sessionStorage.getItem(OPEN_INVITE_KEY) !== '1') return false;
    sessionStorage.removeItem(OPEN_INVITE_KEY);
    return true;
  } catch {
    return false;
  }
}
export const INVITE_SHEET_EVENT = OPEN_INVITE_KEY;

const OPEN_DELETE_KEY = 'bw:members-open-delete-band';

/** Band members opens with its Delete band sheet (Settings, alone in the band: 216). */
export function requestDeleteBandSheet(bandId: string) {
  try {
    sessionStorage.setItem(OPEN_DELETE_KEY, bandId);
  } catch {
    /* storage blocked: Members just opens */
  }
  window.dispatchEvent(new Event(OPEN_DELETE_KEY));
}

/** Band members: asked to open this band's Delete sheet? Asks once: any request is used up. */
export function takeDeleteBandSheetRequest(bandId: string): boolean {
  try {
    const asked = sessionStorage.getItem(OPEN_DELETE_KEY);
    if (!asked) return false;
    sessionStorage.removeItem(OPEN_DELETE_KEY);
    return asked === bandId;
  } catch {
    return false;
  }
}
export const DELETE_BAND_SHEET_EVENT = OPEN_DELETE_KEY;

/*
 * A request waits for Members however long that takes (a slow load, "Save changes?" left up). It ends with
 * what makes it moot, never by the clock: "Keep editing", another page or tab opened, Members closed.
 */
const dropSheetRequests = () => {
  try {
    sessionStorage.removeItem(OPEN_INVITE_KEY);
    sessionStorage.removeItem(OPEN_DELETE_KEY);
  } catch {
    /* storage blocked: nothing was kept */
  }
};
onLeaveCancelled(dropSheetRequests);

type Shown = { id: string; key: number } | null;
/** The place on screen, as far as a request cares (nav/navModel.Place). */
interface Front { tab: string; hub: Shown; detail: Shown; over?: Shown }

/** Run where the app's navigation is: ends the requests as the person goes elsewhere. */
export function useSheetRequestsEnd(front: Front) {
  const before = useRef<Front | null>(null);
  useEffect(() => {
    const prev = before.current;
    before.current = front;
    const layers = (p: Front) => [p.hub, p.detail, p.over ?? null].filter((l): l is NonNullable<Shown> => !!l);
    const members = (p: Front) => layers(p).some((l) => l.id === 'members');
    // Left over from before a reload.
    if (!prev) return dropSheetRequests();
    if (members(front)) return;
    const opened = layers(front).some((l) => !layers(prev).some((was) => was.key === l.key));
    if (members(prev) || opened || front.tab !== prev.tab) dropSheetRequests();
  }, [front]);
}

/**
 * The buttons of an invite notice's page:
 * - someone asked to join with another email (206): Approve, Decline, Decide
 *   later (the request stays in the inbox and in Band members);
 * - an invite was declined (202 / 291): Invite someone else, Send again.
 */
export const InviteNoticeActions: React.FC<{
  notification: { id: string; type: string; data?: Record<string, unknown>; band_id?: string };
  /** Back to the list, or close: nothing decided. */
  onLater: () => void;
  laterLabel: string;
  /** Opens Band members (its Invite sheet asked for first). */
  onOpenMembers?: () => void;
}> = ({ notification, onLater, laterLabel, onOpenMembers }) => {
  const t = useT();
  const { profile } = useAuth();
  const kind = inviteNoticeKind(notification);
  const d = notification.data ?? {};
  const name = String(d.name ?? d.email ?? '');
  const band = String(d.band_name ?? '');
  const [busy, setBusy] = React.useState<'approve' | 'decline' | 'again' | null>(null);
  const [done, setDone] = React.useState<{ text: string; warn?: boolean } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  // Nobody comes back unseen (349): said here too, where it can be approved with one tap.
  const [person, setPerson] = React.useState<JoinRequestPerson | undefined>();
  // Answered already, on Home's card or by another admin: what became of it, and no buttons.
  const [answer, setAnswer] = React.useState<JoinRequestStatus | null>(null);
  const requestId = kind === 'join_request' ? String(d.request_id) : null;
  React.useEffect(() => {
    let alive = true;
    setPerson(undefined);
    setAnswer(null);
    if (!requestId) return;
    const read = () =>
      void Promise.all([joinRequestPeople([requestId]), joinRequestStatus(requestId).catch(() => null)]).then(([people, status]) => {
        if (!alive) return;
        setPerson(people.get(requestId));
        setAnswer(status);
      });
    read();
    // Answered elsewhere while this is open (the card on Home).
    window.addEventListener('bw:refresh-invites', read);
    return () => {
      alive = false;
      window.removeEventListener('bw:refresh-invites', read);
    };
  }, [requestId]);
  const past = joinRequestPast({ person }, t);
  const closedWords = t('This request closed by itself. Nothing was changed.');
  const outcome = (status: JoinRequestStatus | null) =>
    status === 'closed'
      ? closedWords
      : status === 'approved' || status === 'member'
        ? t('{name} joined {band}', { name, band })
        : status === 'declined'
          ? t('Request from {name} declined', { name })
          : status === 'expired'
            ? t('This request expired with its invite.')
            : status === 'cancelled'
              ? t('Request withdrawn')
              : null;
  const answered = outcome(person?.closed ? 'closed' : answer);
  const over = done ?? (answered ? { text: answered, warn: false } : null);

  const decide = async (approve: boolean) => {
    if (busy) return;
    setBusy(approve ? 'approve' : 'decline');
    setError(null);
    try {
      const status = await decideJoinRequest(String(d.request_id), approve);
      setDone({
        text:
          status === (approve ? 'approved' : 'declined') || status === 'closed' || status === 'expired'
            ? outcome(status)!
            : t('Another admin already answered this request.'),
      });
      window.dispatchEvent(new Event('bw:refresh-invites'));
    } catch (e) {
      setError(e instanceof InviteError ? e.message : t('We couldn’t answer the request. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  const sendAgain = async () => {
    if (busy) return;
    setBusy('again');
    setError(null);
    try {
      const bandId = String(d.band_id ?? notification.band_id ?? '');
      // Review L3: by its id (the server keeps its role), with the admin's name for the email.
      const result = await inviteToBand({
        bandId,
        invitationId: String(d.invitation_id),
        ...(profile?.full_name ? { inviterName: profile.full_name } : {}),
      });
      // Re-review N4: refused as sent minutes ago is not "Email not sent".
      setDone(
        result.emailRecent
          ? { text: t('Email already sent to {name} a few minutes ago.', { name }) }
          : result.emailSent
          ? { text: t('Invite sent again to {email}.', { email: name.replace(/\.+$/, '') }) }
          : { text: t('Invite renewed for {name}. Email not sent: share the link from Members.', { name }), warn: true },
      );
    } catch (e) {
      // Joined meanwhile: nothing to send again (review L1).
      if (e instanceof AlreadyInBandError) {
        setDone({ text: t('{name} is already in this band', { name }) });
        return;
      }
      // Cancelled meanwhile (invite-member: 404 Invitation not found).
      const status = (e as { status?: number; context?: { status?: number } } | null);
      setError(
        status?.context?.status === 404 || status?.status === 404
          ? t('This invite was canceled. Invite them again from Members.')
          : t('We couldn’t send the invite. Try again.'),
      );
    } finally {
      setBusy(null);
    }
  };

  if (!kind) return null;
  return (
    <div className="flex flex-col gap-3" data-testid="invite-notice-actions">
      {over && (
        <p role={over.warn ? 'alert' : 'status'} className="bw-body-sm">{over.text}</p>
      )}
      {error && <p role="alert" className="bw-body-sm text-destructive">{error}</p>}
      {over ? (
        <PillButton variant="dark" onClick={onLater}>{laterLabel}</PillButton>
      ) : kind === 'join_request' ? (
        <>
          {past && <p className="bw-body-sm font-medium">{past}</p>}
          <div className="flex items-center gap-3">
            <PillButton variant="outline" className="flex-[0_0_40%]" disabled={!!busy} onClick={() => void decide(false)}>
              {busy === 'decline' ? t('Declining…') : t('Decline')}
            </PillButton>
            <PillButton className="flex-1" disabled={!!busy} loading={busy === 'approve'} onClick={() => void decide(true)}>
              {t('Approve')}
            </PillButton>
          </div>
          <PillButton variant="ghost" size="sm" onClick={onLater} disabled={!!busy}>
            {t('Decide later')}
          </PillButton>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <PillButton
            variant="outline"
            fullWidth={false}
            className="flex-[1_0_auto]"
            disabled={!!busy || !onOpenMembers}
            onClick={() => {
              requestInviteSheet();
              onOpenMembers?.();
            }}
          >
            {t('Invite someone else')}
          </PillButton>
          <PillButton fullWidth={false} className="flex-[1_0_auto]" disabled={!!busy} loading={busy === 'again'} onClick={() => void sendAgain()}>
            {t('Send again')}
          </PillButton>
        </div>
      )}
    </div>
  );
};

import React from 'react';
import { Card } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { useT } from '@/lib/i18n';
import { decideJoinRequest, InviteError } from '@/lib/services/invitations';
import { loadJoinRequestCards, type JoinRequestCard } from '@/app/components/notifications/JoinRequestsPrompt';

/**
 * Band members → "Asked to join" (admins only; Dec 20 feedback 206): someone
 * opened an invite signed in with another email and asked to join. "Decide
 * later" on the floating card no longer loses them: they wait here, with
 * Approve and Decline, until an admin answers. Shows nothing when no one asks.
 */
export const JoinRequestsSection: React.FC<{
  userId: string;
  bandId: string;
  /** After an approval: the members list reloads. */
  onApproved?: () => void;
}> = ({ userId, bandId, onApproved }) => {
  const t = useT();
  const [cards, setCards] = React.useState<JoinRequestCard[]>([]);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [error, setError] = React.useState<{ id: string; message: string } | null>(null);

  const load = React.useCallback(() => {
    void loadJoinRequestCards(userId)
      .then((list) => setCards(list.filter((c) => c.bandId === bandId)))
      .catch(() => {});
  }, [userId, bandId]);

  React.useEffect(() => {
    load();
    window.addEventListener('bw:refresh-invites', load);
    return () => window.removeEventListener('bw:refresh-invites', load);
  }, [load]);

  const decide = async (card: JoinRequestCard, approve: boolean) => {
    if (busy) return;
    setBusy(card.requestId);
    setError(null);
    try {
      const status = await decideJoinRequest(card.requestId, approve);
      setCards((list) => list.filter((c) => c.requestId !== card.requestId));
      setNotice(
        status === (approve ? 'approved' : 'declined')
          ? approve
            ? t('{name} joined {band}', { name: card.name, band: card.bandName })
            : t('Request from {name} declined', { name: card.name })
          : t('Another admin already answered this request.'),
      );
      if (status === 'approved') onApproved?.();
      // The floating card and the inbox follow.
      window.dispatchEvent(new Event('bw:refresh-invites'));
    } catch (e) {
      if (e instanceof InviteError && (e.code === 'invite_expired' || e.code === 'invite_not_found' || e.code === 'join_request_not_found')) {
        setCards((list) => list.filter((c) => c.requestId !== card.requestId));
        setNotice(e.message);
      } else {
        setError({ id: card.requestId, message: e instanceof InviteError ? e.message : t('We couldn’t answer the request. Try again.') });
      }
    } finally {
      setBusy(null);
    }
  };

  if (cards.length === 0 && !notice) return null;
  return (
    <section aria-labelledby="join-requests-title" className="flex flex-col gap-3 pt-2" data-testid="join-requests">
      <h2 id="join-requests-title" className="bw-h3">{t('Asked to join')}</h2>
      {cards.length > 0 && (
        <ul className="flex flex-col gap-3" aria-label={t('Asked to join')}>
          {cards.map((c) => (
            <li key={c.requestId}>
              <Card className="gap-3">
                <div className="flex flex-col gap-1 min-w-0">
                  <span className="bw-label-md [overflow-wrap:anywhere]">{t('{name} wants to join', { name: c.name })}</span>
                  <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
                    {t('With a different email ({email}).', { email: c.email })}
                  </span>
                </div>
                {error?.id === c.requestId && <p role="alert" className="bw-body-sm text-destructive">{error.message}</p>}
                <div className="flex flex-wrap gap-2">
                  <PillButton size="sm" fullWidth={false} disabled={!!busy} loading={busy === c.requestId} onClick={() => void decide(c, true)}>
                    {t('Approve')}
                  </PillButton>
                  <PillButton size="sm" variant="outline" fullWidth={false} disabled={!!busy} onClick={() => void decide(c, false)}>
                    {t('Decline')}
                  </PillButton>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {notice && (
        <Card className="py-3">
          <p role="status" className="bw-body-sm">{notice}</p>
        </Card>
      )}
    </section>
  );
};

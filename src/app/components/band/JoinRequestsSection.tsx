import React from 'react';
import { Card } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { PERSON_NAME } from '@/app/components/home/HomeLabel';
import { useT } from '@/lib/i18n';
import { decideJoinRequest, InviteError } from '@/lib/services/invitations';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { joinRequestLine, joinRequestPast, loadJoinRequestCards, type JoinRequestCard } from '@/app/components/notifications/JoinRequestsPrompt';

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

  // A failed read is not "no one asked" (b2 rule): it says so, with Try again.
  const [failed, setFailed] = React.useState(false);
  const [retrying, setRetrying] = React.useState(false);

  const load = React.useCallback(() => {
    return loadJoinRequestCards(userId, [], bandId)
      .then((list) => {
        setCards(list.filter((c) => c.bandId === bandId));
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, [userId, bandId]);

  const retry = () => {
    setRetrying(true);
    void load().finally(() => setRetrying(false));
  };

  React.useEffect(() => {
    void load();
    const onRefresh = () => void load();
    window.addEventListener('bw:refresh-invites', onRefresh);
    return () => window.removeEventListener('bw:refresh-invites', onRefresh);
  }, [load]);

  const decide = async (card: JoinRequestCard, approve: boolean) => {
    if (busy) return;
    setBusy(card.requestId);
    setError(null);
    try {
      const status = await decideJoinRequest(card.requestId, approve);
      setCards((list) => list.filter((c) => c.requestId !== card.requestId));
      setNotice(
        status === 'closed'
          ? t('This request closed by itself. Nothing was changed.')
          : status === (approve ? 'approved' : 'declined')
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

  if (cards.length === 0 && !notice && !failed) return null;
  return (
    <section aria-labelledby="join-requests-title" className="flex flex-col gap-3 pb-2" data-testid="join-requests">
      <h2 id="join-requests-title" className="bw-h3">{t('Asked to join')}</h2>
      {cards.length > 0 && (
        <ul className="flex flex-col gap-3" aria-label={t('Asked to join')}>
          {cards.map((c) => (
            <li key={c.requestId}>
              <Card className="gap-3">
                <div className="flex flex-col gap-1 min-w-0">
                  <span className={PERSON_NAME}>{t('{name} wants to join', { name: c.name })}</span>
                  <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
                    {joinRequestLine(c, t)}
                  </span>
                  {joinRequestPast(c, t) && <span className="bw-body-sm font-medium [overflow-wrap:anywhere]">{joinRequestPast(c, t)}</span>}
                </div>
                {error?.id === c.requestId && <p role="alert" className="bw-body-sm text-destructive">{error.message}</p>}
                <div className="flex flex-wrap gap-2">
                  <PillButton size="sm" variant="dark" fullWidth={false} disabled={!!busy} loading={busy === c.requestId} onClick={() => void decide(c, true)}>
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
      {failed && <LoadFailed message={t('Couldn’t load the requests to join.')} onRetry={retry} retrying={retrying} />}
      {notice && (
        <Card className="py-3">
          <p role="status" className="bw-body-sm">{notice}</p>
        </Card>
      )}
    </section>
  );
};

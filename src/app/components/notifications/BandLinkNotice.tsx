import React, { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { PillButton } from '@/app/components/bw/Form';
import { deadLinkWords, newLinkPlease, turnedDownWords } from '@/app/components/onboarding/bandLinkWords';
import { useAuth } from '@/lib/AuthContext';
import { useBand } from '@/lib/BandContext';
import { instrumentText } from '@/lib/instruments';
import { InviteError } from '@/lib/services/invitations';
import { askByBandLink, type BandLinkLook } from '@/lib/services/bandLink';
import { shareText } from '@/lib/shareText';
import { useT } from '@/lib/i18n';

/** Inside InviteLinkNotice's card: a band's link (349) opened by somebody who is in the app already. */
export const BandLinkNotice: React.FC<{ look: BandLinkLook; onDone: () => void; onLater: () => void }> = ({ look: opened, onDone, onLater }) => {
  const t = useT();
  const { user, profile } = useAuth();
  const { refreshBands, selectBand } = useBand();
  const [look, setLook] = useState(opened);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const band = look.bandName;
  const outline = 'flex-1 border-sheet-foreground text-sheet-foreground';

  const ask = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await askByBandLink(look.token);
      // Invited to this address too: in at once.
      if (r.status === 'member') await refreshBands();
      setLook((l) => ({ ...l, me: r.status, bandId: r.bandId, requestId: r.requestId }));
    } catch (e) {
      const code = e instanceof InviteError ? e.code : null;
      if (code === 'invite_not_found' || code === 'invite_expired') setLook((l) => ({ ...l, state: code === 'invite_expired' ? 'expired' : 'off' }));
      else setError(e instanceof InviteError ? e.message : t('We couldn’t send your request. Try again.'));
    } finally {
      setBusy(false);
    }
  };
  const open = () => {
    if (look.bandId) void selectBand(look.bandId);
    window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'home' } }));
    onDone();
  };

  const canAsk = !look.me && look.state === 'on';
  const words =
    look.me === 'member'
      ? { title: t('You’re already in {band}', { band }), body: null }
      : look.me === 'pending'
        ? { title: t('Request sent to {band}', { band }), body: t('An admin of {band} approves it. You’ll get a notification.', { band }) }
        : look.me === 'declined'
          ? turnedDownWords(band, t)
          : !canAsk
            ? deadLinkWords(look, t)
            : {
                title: t('Ask to join {band}?', { band }),
                body: [
                  look.inviterName ? t('{name} invited you', { name: look.inviterName }) + '.' : null,
                  t('The admins of {band} see your name, what you play and {email}.', { band, email: user?.email ?? '' }),
                ].filter(Boolean).join(' '),
              };
  return (
    <>
      <div className="flex flex-col gap-1 min-w-0">
        <p className="bw-label-xs text-sheet-foreground/70">{t('Band invite')}</p>
        <h2 id="invite-link-title" className="bw-h3 [overflow-wrap:anywhere]">{words.title}</h2>
        {words.body && <p className="bw-body-sm text-sheet-foreground/70 [overflow-wrap:anywhere]">{words.body}</p>}
        {look.me === 'pending' && !Capacitor.isNativePlatform() && (
          <p className="bw-body-sm text-sheet-foreground/70">{t('Have BandWith on your phone? The band appears there too once an admin says yes.')}</p>
        )}
        {canAsk && (profile?.full_name || profile?.instrument) && (
          <p className="bw-body-sm font-medium [overflow-wrap:anywhere]">{[profile?.full_name, instrumentText(profile?.instrument)].filter(Boolean).join(' · ')}</p>
        )}
      </div>
      {error && <p role="alert" className="bw-body-sm font-medium text-destructive">{error}</p>}
      <div className="flex gap-2">
        {canAsk ? (
          <>
            <PillButton variant="outline" size="md" onClick={onLater} disabled={busy} className={outline}>{t('Not now')}</PillButton>
            <PillButton size="md" onClick={() => void ask()} loading={busy} className="flex-[1.4]">{t('Ask to join')}</PillButton>
          </>
        ) : look.me === 'member' ? (
          <>
            <PillButton variant="outline" size="md" onClick={onDone} className={outline}>{t('Close')}</PillButton>
            <PillButton size="md" onClick={open} className="flex-[1.4]">{t('Open')}</PillButton>
          </>
        ) : look.me ? (
          <PillButton size="md" onClick={onDone}>{t('Close')}</PillButton>
        ) : (
          <>
            <PillButton variant="outline" size="md" onClick={onDone} className={outline}>{t('Close')}</PillButton>
            <PillButton size="md" className="flex-[1.4]" onClick={() => void shareText('BandWith', newLinkPlease(band, t)).then((r) => setCopied(r === 'copied'))}>
              {copied ? t('Copied') : t('Ask for one')}
            </PillButton>
          </>
        )}
      </div>
    </>
  );
};

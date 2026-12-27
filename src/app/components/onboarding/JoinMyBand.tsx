import React, { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { ArrowRight, Check, Send } from '@/app/components/icons';
import { AuthScreen, BackButton, Kicker, PillButton, PillField } from '@/app/components/bw/Form';
import { PendingInvitesPrompt } from '@/app/components/notifications/PendingInvitesPrompt';
import { PageAction } from '@/app/components/bw/PageAction';
import { CLOCK_CLEAR_END } from './OnboardingChrome';
import { useAuth } from '@/lib/AuthContext';
import { useT } from '@/lib/i18n';

interface JoinMyBandProps {
  onBack: () => void;
  /** Checks a pasted invite code or link; on success the invite is shown. */
  onSubmitCode: (code: string) => void;
  loading: boolean;
  error: string | null;
  /** Joined from an invite sent to this account's email (PendingInvitesPrompt). */
  onJoined: () => void;
  /** Nobody has invited them yet: into the app meanwhile, on their own. */
  onGoHome?: () => void;
}

/**
 * "Join my band" on "What brings you here?" (UX review 12-13, #5/#6): a
 * musician who heard of BandWith from their bandleader and tapped Get
 * started instead of the invite link. Signed in already, so: paste the code
 * or link, or ask the bandleader for an invite to this email (it shows up
 * here, as on "What brings you here?", once it is sent). Nothing here makes
 * a band.
 */
export const JoinMyBand: React.FC<JoinMyBandProps> = ({ onBack, onSubmitCode, loading, error, onJoined, onGoHome }) => {
  const t = useT();
  const { user } = useAuth();
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  // A new key re-mounts the prompt: it asks the server again for invites to this email.
  const [checkKey, setCheckKey] = useState(0);
  const email = user?.email ?? '';

  const submit = () => {
    if (code.trim().length < 2 || loading) return;
    onSubmitCode(code.trim());
  };

  const askBandleader = async () => {
    const text = email
      ? t('Hi! Invite me to our band on BandWith. My email is {email}.', { email })
      : t('Hi! Invite me to our band on BandWith.');
    try {
      if (Capacitor.isNativePlatform()) {
        const { Share } = await import('@capacitor/share');
        await Share.share({ title: t('Invite me to the band'), text });
      } else if (navigator.share) {
        await navigator.share({ title: t('Invite me to the band'), text });
      } else {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Share sheet closed.
    }
  };

  return (
    <AuthScreen
      top={<BackButton onClick={onBack} />}
      head={
        <>
          <Kicker overline={t('Your band')} title={t('Join my band')} className={CLOCK_CLEAR_END} />
          <p className="bw-auth-lede text-[16px] leading-[1.45] tracking-[-0.003em] text-muted-foreground max-w-[340px]">
            {t('Your bandleader sends the invite from BandWith. Open its link, or paste the code here.')}
          </p>
        </>
      }
      bodyClassName="pt-5 pb-0 gap-5"
    >
      <div className="flex flex-col gap-3">
        <PillField
          label={t('Invite code or link')}
          type="text"
          inputMode="text"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={code}
          error={error}
          onChange={(e) => setCode(e.target.value)}
          placeholder={t('Paste invite code or link')}
          enterKeyHint="go"
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit();
          }}
        />
      </div>

      {/* At the foot of the page, in reach whatever is above it; for Tab it comes right after the code. */}
      <PageAction wholeScreen className="order-last">
        <PillButton onClick={submit} disabled={code.trim().length < 2} loading={loading} icon={<ArrowRight className="w-5 h-5" />}>
          {t('Join band')}
        </PillButton>
      </PageAction>

      <section className="flex flex-col gap-3 pt-2" aria-labelledby="join-no-invite">
        <h2 id="join-no-invite" className="bw-label-md text-foreground">
          {t('No invite yet?')}
        </h2>
        <p className="bw-body-sm text-muted-foreground break-words">
          {email
            ? t('Ask your bandleader to invite {email}. It shows up here as soon as it’s sent.', { email })
            : t('Ask your bandleader to invite you. It shows up here as soon as it’s sent.')}
        </p>
        <div className="flex flex-col gap-2">
          <PillButton
            variant="outline"
            size="md"
            icon={copied ? <Check className="w-4 h-4" /> : <Send className="w-4 h-4" />}
            onClick={askBandleader}
          >
            {copied ? t('Copied') : t('Ask my bandleader')}
          </PillButton>
          <PillButton
            variant="outline"
            size="md"
            onClick={() => {
              setCheckKey((k) => k + 1);
              window.dispatchEvent(new Event('bw:refresh-invites'));
            }}
          >
            {t('Check again')}
          </PillButton>
        </div>
      </section>

      {onGoHome && (
        <section className="flex flex-col gap-3 pt-2" aria-labelledby="join-meanwhile">
          <h2 id="join-meanwhile" className="bw-label-md text-foreground">
            {t('In the meantime')}
          </h2>
          <p className="bw-body-sm text-muted-foreground">{t('Start with your own songs and dates. The invite shows up in the app when it arrives.')}</p>
          <PillButton variant="outline" size="md" onClick={onGoHome}>
            {t('Go to Home')}
          </PillButton>
        </section>
      )}

      <PendingInvitesPrompt key={checkKey} userId={user?.id} onJoined={() => onJoined()} />
    </AuthScreen>
  );
};

export default JoinMyBand;

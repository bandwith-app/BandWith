/**
 * First arrival (2.0): the account is there, and before anything is typed the app asks how to start. An
 * invite, a band of one's own, or no band: nobody makes a band by mistake, or makes one up to get in.
 */
import React, { useState } from 'react';
import { Link, Loader2, User, Users } from '@/app/components/icons';
import { useAuth } from '@/lib/AuthContext';
import { AuthScreen, BackButton, FormError, Kicker } from '@/app/components/bw/Form';
import { HubGroup, HubRow } from '@/app/components/band/hub/HubGroup';
import { signOutCancelled } from '@/lib/signOutGate';
import { useWaitingSiteSetlist } from '@/app/hooks/useWaitingSiteSetlist';
import { useT } from '@/lib/i18n';
import { CLOCK_CLEAR_END } from './OnboardingChrome';

interface HowToStartProps {
  onBack: () => void;
  onInvite: () => void;
  onCreateBand: () => void;
  onNoBand: () => void;
  /** No band: the account is being set up, then Home. */
  loading?: boolean;
  /** It couldn't be set up; the same row tries again. */
  error?: string | null;
}

export const HowToStart: React.FC<HowToStartProps> = ({ onBack, onInvite, onCreateBand, onNoBand, loading = false, error = null }) => {
  const t = useT();
  const { user, signOut } = useAuth();
  const siteList = useWaitingSiteSetlist(user?.id);
  const [signingOut, setSigningOut] = useState(false);
  const leaveAccount = async () => {
    if (signingOut) return;
    setSigningOut(true);
    const res = await signOut();
    if (res.error || signOutCancelled(res)) setSigningOut(false);
  };
  const go = (f: () => void) => () => {
    if (!loading) f();
  };
  return (
    <AuthScreen
      top={<BackButton onClick={onBack} />}
      head={
        <>
          <Kicker overline={t('Your account is ready')} title={t('How do you start?')} className={CLOCK_CLEAR_END} />
          <p className="bw-auth-lede text-[16px] leading-[1.45] tracking-[-0.003em] text-muted-foreground max-w-[340px]">
            {t('You can do the others later too.')}
          </p>
        </>
      }
      bodyClassName="pt-6 gap-6"
    >
      <HubGroup title={t('Pick one')}>
        <HubRow icon={<Link />} title={t('I have an invite')} line={t('Paste the link or the code')} onClick={go(onInvite)} />
        <HubRow
          icon={<Users />}
          title={t('Create a band')}
          line={siteList ? t('Your setlist from the website comes with it') : t('For the one who runs it')}
          onClick={go(onCreateBand)}
        />
        <HubRow
          icon={<User />}
          title={t('No band yet')}
          line={t('Your own songs and dates')}
          arrow={loading ? <Loader2 className="w-5 h-5 shrink-0 animate-spin" aria-label={t('Loading…')} /> : undefined}
          onClick={go(onNoBand)}
        />
      </HubGroup>
      {error && <FormError>{error}</FormError>}
      {user?.email && (
        // At the foot of the page: quiet, and never across the fold of a Duo in laptop pose.
        <p className="mt-auto bw-body-sm text-muted-foreground break-words">
          {t('Signed in as {account}', { account: user.email })}
          {' · '}
          <button type="button" onClick={() => void leaveAccount()} disabled={signingOut} className="underline underline-offset-4 text-foreground disabled:opacity-40 min-h-11">
            {t('Sign out')}
          </button>
        </p>
      )}
    </AuthScreen>
  );
};

export default HowToStart;

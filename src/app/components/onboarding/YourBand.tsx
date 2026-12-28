/**
 * First arrival (2.0): who chose "Create a band". Its name and what you play are enough to reach Home,
 * where songs, bandmates and the first date are a short list.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ListMusic, Plus, RefreshCw, User } from '@/app/components/icons';
import { useOnboarding } from '@/lib/OnboardingContext';
import { useAuth } from '@/lib/AuthContext';
import { AuthScreen, FormError, PillButton, PillField, PINNED_FOOT } from '@/app/components/bw/Form';
import { BandFormFields, useBandForm } from '@/app/components/band/BandForm';
import { isAppleAccount } from '@/lib/appleAccount';
import { signOutCancelled } from '@/lib/signOutGate';
import { useWaitingSiteSetlist } from '@/app/hooks/useWaitingSiteSetlist';
import { siteEncoreSets, siteTitleKey } from '@/lib/siteSetlist';
import { siteSetlistName } from '@/lib/services/siteSetlistApply';
import { useT } from '@/lib/i18n';
import { useFormDraft } from '@/lib/formDraft';
import { yourBandKey, yourBandTyped, type YourBandTyped } from '@/lib/yourBandDraft';
import { WizardTop, wizardStep } from './OnboardingChrome';

export interface AboutYou {
  fullName: string;
  instruments: string[];
}

interface YourBandProps {
  onBack: () => void;
  /** The band is saved: on to Home. */
  onBandReady: (you: AboutYou) => void;
  /** Setting up the account failed: said above the button, which tries again. */
  error?: string | null;
  loading?: boolean;
}

export const YourBand: React.FC<YourBandProps> = ({ onBack, onBandReady, error = null, loading = false }) => {
  const t = useT();
  const { path, bandData, profileData, saveBand, seedSiteSetlist, songs = [], siteListNotice } = useOnboarding();
  const { user, profile, signOut } = useAuth();
  const siteList = useWaitingSiteSetlist(user?.id);
  const fromSite = songs.filter((s) => s.siteKey).length;
  const encores = siteList && fromSite ? siteEncoreSets(siteList.list, new Set(songs.map((s) => siteTitleKey(s.title)))) : [];
  // The setlist made on the website is saved with the band.
  useEffect(() => seedSiteSetlist(), [seedSiteSetlist, siteList?.id]);

  const [typed] = useState(() => (bandData?.name ? null : yourBandTyped(user?.id)));
  const form = useBandForm({ name: bandData?.name ?? typed?.band, photo: bandData?.avatarUrl, currency: bandData?.currency ?? typed?.currency, plays: profileData?.instruments ?? typed?.plays });

  const knownName: string = profile?.full_name || user?.user_metadata?.full_name || '';
  const [name, setName] = useState(profileData?.fullName || knownName || typed?.name || '');
  // Asked only when nobody gave it: the sign-up form, Google and most Apple accounts did.
  const [askName] = useState(() => (profileData?.fullName || knownName).trim().length < 2);
  // Apple's name is saved just after the sign-in: it can land while this screen is open.
  useEffect(() => {
    if (knownName) setName((n) => (n.trim() ? n : knownName));
  }, [knownName]);
  const nameOptional = isAppleAccount(user);

  const plays = form.allPlays();
  const draft = useFormDraft<YourBandTyped>(
    yourBandKey(user?.id),
    { band: form.name, plays, name: askName ? name : '', currency: form.currency },
    form.name.trim() !== (bandData?.name ?? '').trim() || plays.join() !== (profileData?.instruments ?? []).join() || (askName && name.trim() !== knownName.trim()),
    500,
    true,
  );

  const [noName, setNoName] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bandError, setBandError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const busy = saving || loading;

  const createBand = async () => {
    if (busy) return;
    // The button always answers: it says what is missing and takes you there, from the top down.
    const gap = form.gap();
    const nameGap = gap !== 'band' && askName && !nameOptional && name.trim().length < 2;
    setNoName(nameGap);
    form.show(nameGap ? null : gap);
    if (nameGap) nameRef.current?.focus();
    if (gap || nameGap) return;
    setSaving(true);
    setBandError(null);
    const saved = await saveBand({ name: form.name.trim(), avatarUrl: form.photo || undefined, currency: form.currency });
    setSaving(false);
    if (!saved.ok) {
      setBandError(saved.error);
      return;
    }
    draft.clear();
    onBandReady({ fullName: name.trim(), instruments: form.allPlays() });
  };

  const leaveAccount = async () => {
    if (signingOut) return;
    setSigningOut(true);
    const res = await signOut();
    if (res.error || signOutCancelled(res)) setSigningOut(false);
  };

  const { step, total } = wizardStep(path, 'band');
  const failed = bandError ?? error;

  return (
    <AuthScreen
      // The button stays in reach under the choices, on a phone and in a short computer window (onboarding-desktop.css).
      className={PINNED_FOOT}
      top={<WizardTop onBack={onBack} step={step} total={total} title={t('Your band')} />}
      head={
        <p className="bw-auth-lede text-[16px] leading-[1.45] tracking-[-0.003em] text-muted-foreground max-w-[340px]">
          {t('Songs, bandmates and your first date come next, on Home.')}
        </p>
      }
      bodyClassName="pt-6 gap-6"
      footer={
        <>
          {failed && <FormError>{failed}</FormError>}
          <PillButton onClick={() => void createBand()} loading={busy} aria-busy={busy} icon={failed ? <RefreshCw className="w-5 h-5" /> : <Plus className="w-5 h-5" />}>
            {failed ? t('Try again') : t('Create band')}
          </PillButton>
        </>
      }
    >
      <BandFormFields
        form={form}
        busy={busy}
        after={
          <>
            {siteListNotice && (
              <p role="status" className="px-4 py-3 rounded-[24px] bg-card bw-body-md text-foreground">
                {siteListNotice === 'gone'
                  ? t('The setlist from the website has expired, so its songs were taken off.')
                  : t('A newer setlist from the website replaced the earlier one.')}
              </p>
            )}

            {fromSite > 0 && siteList && (
              <div role="status" className="flex items-center gap-3 px-4 py-3 rounded-[24px] bg-card min-w-0">
                <ListMusic className="w-5 h-5 shrink-0" aria-hidden />
                <p className="flex-1 min-w-0 flex flex-col gap-1">
                  <span className="bw-h3 [overflow-wrap:anywhere]">{siteSetlistName(siteList.list)}</span>
                  <span className="bw-label-sm text-muted-foreground">
                    {fromSite === 1 ? t('{count} song from your setlist', { count: fromSite }) : t('{count} songs from your setlist', { count: fromSite })}
                  </span>
                  {encores.length > 0 && (
                    <span className="bw-body-sm text-muted-foreground">
                      {encores.length === 1 ? t('The encore becomes Set {n}.', { n: encores[0] }) : t('The encores become sets {list}.', { list: encores.join(', ') })}
                    </span>
                  )}
                </p>
              </div>
            )}
          </>
        }
      >
        {askName && (
          <PillField
            ref={nameRef}
            label={nameOptional ? t('Your name (optional)') : t('Your name')}
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setNoName(false);
            }}
            placeholder={t('Your name')}
            autoComplete="name"
            autoCapitalize="words"
            enterKeyHint="done"
            icon={<User className="w-5 h-5" strokeWidth={1.75} />}
            error={noName ? t('Your bandmates need a name to call you.') : null}
          />
        )}
      </BandFormFields>

      {user?.email && (
        <p className="bw-body-sm text-muted-foreground break-words">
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

export default YourBand;

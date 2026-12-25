/**
 * First arrival (2.0): after the account, one screen. The band's name and what you play are enough to
 * reach Home, where songs, bandmates and the first date are a short list. Two ways out for who has an
 * invite or no band yet, so nobody has to make up a band to get in.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Camera, ChevronDown, InstrumentIcon, Link, ListMusic, User, X } from '@/app/components/icons';
import { useOnboarding, INSTRUMENTS } from '@/lib/OnboardingContext';
import { useAuth } from '@/lib/AuthContext';
import { AuthScreen, FormError, Kicker, PillButton, PillField, Selector } from '@/app/components/bw/Form';
import { HubGroup, HubRow } from '@/app/components/band/hub/HubGroup';
import { CurrencyPicker } from '@/app/components/bw/CurrencyPicker';
import { cn } from '@/app/components/ui/utils';
import { placeCurrency, type CurrencyCode } from '@/lib/currency';
import { resizeImageToDataUrl } from '@/lib/imageResize';
import { isAppleAccount } from '@/lib/appleAccount';
import { signOutCancelled } from '@/lib/signOutGate';
import { useWaitingSiteSetlist } from '@/app/hooks/useWaitingSiteSetlist';
import { siteEncoreSets, siteTitleKey } from '@/lib/siteSetlist';
import { siteSetlistName } from '@/lib/services/siteSetlistApply';
import { useT } from '@/lib/i18n';
import { WizardTop, wizardStep, CLOCK_CLEAR_END } from './OnboardingChrome';

export interface AboutYou {
  fullName: string;
  instruments: string[];
}

interface YourBandProps {
  onBack: () => void;
  /** The band is saved: on to Home. */
  onBandReady: (you: AboutYou) => void;
  onNoBand: (you: AboutYou) => void;
  onInvite: () => void;
  /** Setting up the account failed: said above the button, which tries again. */
  error?: string | null;
  loading?: boolean;
}

type Missing = 'band' | 'name' | 'instrument' | null;

export const YourBand: React.FC<YourBandProps> = ({ onBack, onBandReady, onNoBand, onInvite, error = null, loading = false }) => {
  const t = useT();
  const { path, bandData, profileData, saveBand, seedSiteSetlist, songs = [], siteListNotice } = useOnboarding();
  const { user, profile, signOut } = useAuth();
  const siteList = useWaitingSiteSetlist(user?.id);
  const fromSite = songs.filter((s) => s.siteKey).length;
  const encores = siteList && fromSite ? siteEncoreSets(siteList.list, new Set(songs.map((s) => siteTitleKey(s.title)))) : [];
  // The setlist made on the website is saved with the band.
  useEffect(() => seedSiteSetlist(), [seedSiteSetlist, siteList?.id]);

  const [band, setBand] = useState(bandData?.name ?? '');
  const [photo, setPhoto] = useState(bandData?.avatarUrl ?? '');
  const [currency, setCurrency] = useState<CurrencyCode>(() => bandData?.currency ?? placeCurrency());
  const [more, setMore] = useState(false);

  const knownName: string = profile?.full_name || user?.user_metadata?.full_name || '';
  const [name, setName] = useState(profileData?.fullName || knownName);
  // Asked only when nobody gave it: the sign-up form, Google and most Apple accounts did.
  const [askName] = useState(() => (profileData?.fullName || knownName).trim().length < 2);
  // Apple's name is saved just after the sign-in: it can land while this screen is open.
  useEffect(() => {
    if (knownName) setName((n) => (n.trim() ? n : knownName));
  }, [knownName]);
  const nameOptional = isAppleAccount(user);

  const [plays, setPlays] = useState<string[]>(profileData?.instruments ?? []);
  const [other, setOther] = useState<string | null>(null);
  const [missing, setMissing] = useState<Missing>(null);
  const [saving, setSaving] = useState(false);
  const [bandError, setBandError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const bandRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const playsRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = saving || loading;

  const labels: Record<string, string> = {
    guitar: t('Guitar'),
    bass: t('Bass'),
    drums: t('Drums'),
    vocals: t('Vocals'),
    keys: t('Keys'),
    saxophone: t('Saxophone'),
    trumpet: t('Trumpet'),
    violin: t('Violin'),
  };
  const toggle = (id: string) => {
    setMissing((m) => (m === 'instrument' ? null : m));
    setPlays((all) => (all.includes(id) ? all.filter((i) => i !== id) : [...all, id]));
  };
  /** What was typed after "Other…" counts, with or without Add. */
  const allPlays = () => {
    const typed = other?.trim();
    return typed && !plays.includes(typed) ? [...plays, typed] : plays;
  };
  const addOther = () => {
    setPlays(allPlays());
    setOther(null);
  };

  const pickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setPhoto(await resizeImageToDataUrl(file, 256));
    } catch {
      // Not an image the browser can read: keep what was there.
    }
  };

  const goHome = async () => {
    if (busy) return;
    const instruments = allPlays();
    // The button always answers: it says what is missing and takes you there.
    const gap: Missing = band.trim().length < 2 ? 'band' : askName && !nameOptional && name.trim().length < 2 ? 'name' : !instruments.length ? 'instrument' : null;
    setMissing(gap);
    if (gap) {
      if (gap === 'band') bandRef.current?.focus();
      else if (gap === 'name') nameRef.current?.focus();
      else playsRef.current?.querySelector('button')?.focus();
      return;
    }
    setSaving(true);
    setBandError(null);
    const saved = await saveBand({ name: band.trim(), avatarUrl: photo || undefined, currency });
    setSaving(false);
    if (!saved.ok) {
      setBandError(saved.error);
      return;
    }
    onBandReady({ fullName: name.trim(), instruments });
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
      className="bw-auth-pin-cta [&>.shrink-0:last-child]:sticky [&>.shrink-0:last-child]:bottom-0 [&>.shrink-0:last-child]:z-[2] [&>.shrink-0:last-child]:bg-background"
      top={<WizardTop onBack={onBack} step={step} total={total} />}
      bodyClassName="pt-2 gap-6"
      footer={
        <>
          {failed && <FormError>{failed}</FormError>}
          <PillButton onClick={() => void goHome()} loading={busy} aria-busy={busy} trailingIcon={<ArrowUpRight className="w-5 h-5" />}>
            {failed ? t('Try again') : t('Go to Home')}
          </PillButton>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        <Kicker overline={t('Last step')} title={t('Your band')} className={CLOCK_CLEAR_END} />
        <p className="bw-auth-lede text-[16px] leading-[1.45] tracking-[-0.003em] text-muted-foreground max-w-[340px]">
          {t('Songs, bandmates and your first date come next, on Home.')}
        </p>
      </div>

      <PillField
        ref={bandRef}
        label={t('Band name')}
        type="text"
        value={band}
        onChange={(e) => {
          setBand(e.target.value);
          if (missing === 'band') setMissing(null);
        }}
        placeholder={t('The name on the poster')}
        maxLength={50}
        autoCapitalize="words"
        enterKeyHint="done"
        error={missing === 'band' ? t('Give your band a name: at least 2 characters.') : null}
      />

      {askName && (
        <PillField
          ref={nameRef}
          label={nameOptional ? t('Your name (optional)') : t('Your name')}
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (missing === 'name') setMissing(null);
          }}
          placeholder={t('Your name')}
          autoComplete="name"
          autoCapitalize="words"
          enterKeyHint="done"
          icon={<User className="w-5 h-5" strokeWidth={1.75} />}
          error={missing === 'name' ? t('Your bandmates need a name to call you.') : null}
        />
      )}

      <div className="flex flex-col gap-3">
        <p id="you-play" className="bw-label-sm text-muted-foreground">
          {t('What do you play?')}
        </p>
        <div ref={playsRef} role="group" aria-labelledby="you-play" className="flex flex-wrap gap-2">
          {INSTRUMENTS.map((i) => (
            <Selector
              key={i.id}
              size="md"
              selected={i.id === 'other' ? other !== null : plays.includes(i.id)}
              icon={plays.includes(i.id) ? undefined : <InstrumentIcon instrumentId={i.id} className="w-4 h-4" aria-hidden />}
              onClick={() => (i.id === 'other' ? setOther((o) => (o === null ? '' : null)) : toggle(i.id))}
            >
              {i.id === 'other' ? t('Other…') : labels[i.id] ?? i.label}
            </Selector>
          ))}
          {plays
            .filter((p) => !INSTRUMENTS.some((i) => i.id === p))
            .map((p) => (
              <Selector key={p} size="md" action ariaLabel={t('Remove {name}', { name: p })} icon={<X className="w-3.5 h-3.5" />} onClick={() => toggle(p)}>
                {p}
              </Selector>
            ))}
        </div>
        {other !== null && (
          <div className="flex items-end gap-2">
            <PillField
              label={t('Other instrument')}
              hideLabel
              type="text"
              value={other}
              onChange={(e) => setOther(e.target.value)}
              placeholder={t('Enter instrument…')}
              className="flex-1 min-w-0"
              autoFocus
              enterKeyHint="done"
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                addOther();
              }}
            />
            <PillButton variant="dark" size="md" fullWidth={false} className="h-[52px]" onClick={addOther} disabled={!other.trim()}>
              {t('Add')}
            </PillButton>
          </div>
        )}
        {missing === 'instrument' && (
          <p role="alert" className="text-destructive text-[14px] leading-[1.4]">
            {t('Pick at least one, so your band knows who plays what.')}
          </p>
        )}
      </div>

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

      <div className="flex flex-col gap-4">
        <button
          type="button"
          aria-expanded={more}
          aria-controls="band-more"
          onClick={() => setMore((m) => !m)}
          className="self-start min-h-11 inline-flex items-center gap-2 bw-label-sm text-foreground rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t('Photo and currency')} · {currency}
          <ChevronDown className={cn('w-4 h-4 transition-transform', more && 'rotate-180')} aria-hidden />
        </button>
        {more && (
          <div id="band-more" className="flex flex-col gap-5">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label={photo ? t('Change band avatar') : t('Add band avatar photo')}
                className="w-20 h-20 shrink-0 rounded-[24px] border-[1.5px] border-dashed border-foreground text-foreground flex items-center justify-center overflow-hidden active:scale-[var(--press-scale,0.97)] transition-transform"
              >
                {photo ? <img src={photo} alt={t('Band avatar')} className="w-full h-full object-cover" /> : <Camera className="w-6 h-6" />}
              </button>
              <p className="bw-body-sm text-muted-foreground max-w-[220px]">{t('The band’s photo or logo. You can add it later too.')}</p>
              <input ref={fileRef} type="file" accept="image/*" onChange={(e) => void pickPhoto(e)} className="hidden" />
            </div>
            <CurrencyPicker value={currency} onChange={setCurrency} disabled={busy} />
          </div>
        )}
      </div>

      <HubGroup title={t('Or')} label={t('Other ways in')}>
        <HubRow
          icon={<Link />}
          title={t('I have an invite')}
          line={t('Paste the link or the code')}
          onClick={() => !busy && onInvite()}
        />
        <HubRow
          icon={<User />}
          title={t('No band yet')}
          line={t('Your own songs and dates')}
          onClick={() => !busy && onNoBand({ fullName: name.trim(), instruments: allPlays() })}
        />
      </HubGroup>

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

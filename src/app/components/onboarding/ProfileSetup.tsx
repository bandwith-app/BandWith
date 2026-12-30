import React, { useEffect, useState } from 'react';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { motion } from 'motion/react';
import { ArrowRight, Crown, InstrumentIcon, Send, User, X } from '@/app/components/icons';
import { useOnboarding, INSTRUMENTS } from '@/lib/OnboardingContext';
import { useAuth } from '@/lib/AuthContext';
import { AuthScreen, Kicker, PillButton, PillField } from '@/app/components/bw/Form';
import { ChoicePill, WizardTop, wizardStep, CLOCK_CLEAR_END } from './OnboardingChrome';
import { useT } from '@/lib/i18n';
import { inviteDetails } from '@/lib/services/invitations';
import { isAppleAccount, isHiddenAppleEmail } from '@/lib/appleAccount';

interface ProfileSetupProps {
  onBack: () => void;
  onComplete: (you: { fullName: string; instruments: string[] }) => void;
  /** What the button does, when it isn't joining or going on: a request to the band (349). */
  send?: { words: string; about: string; busy: boolean };
  /** Above the button, at the end of the page. */
  note?: React.ReactNode;
}

export const ProfileSetup: React.FC<ProfileSetupProps> = ({
  onBack,
  onComplete,
  send,
  note,
}) => {
  const t = useT();
  const { setProfileData, profileData, path, bandData, inviteToken, inviteData } = useOnboarding();
  const { user, profile } = useAuth();

  // Pre-fill from OAuth if available
  const knownName: string = profile?.full_name || user?.user_metadata?.full_name || '';
  const [fullName, setFullName] = useState(profileData?.fullName || knownName);
  // Sign in with Apple gives the name once, or not at all: the name is never
  // required from an Apple account, it can be added here or later.
  const fromApple = isAppleAccount(user);
  const [selectedInstruments, setSelectedInstruments] = useState<string[]>(
    profileData?.instruments || []
  );
  const [customInstrument, setCustomInstrument] = useState(
    profileData?.customInstrument || ''
  );
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // The name is asked once (UX review 12-13, #5): the one typed on Create
  // account, or given by Google / Apple, shows here with a way to change it.
  const [editingName, setEditingName] = useState(() => !fromApple && fullName.trim().length < 2);

  // Apple's name is saved just after the sign-in: it can land while this screen is open.
  useEffect(() => {
    if (!knownName || fullName.trim()) return;
    setFullName(knownName);
    setEditingName(false);
    // Only when the known name arrives: a name cleared by hand stays cleared.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [knownName]);

  // Dec 20 feedback 220: joining from an invite, the name and instrument the
  // admin typed fill in what is still empty, marked "From your invite".
  const [fromInvite, setFromInvite] = useState<{ name: boolean; instrument: boolean }>({ name: false, instrument: false });
  useEffect(() => {
    if (path !== 'joiner' || !inviteToken) return;
    let alive = true;
    void inviteDetails(inviteToken).then((d) => {
      if (!alive || !d) return;
      if (d.name && fullName.trim().length < 2) {
        setFullName(d.name);
        setEditingName(false);
        setFromInvite((f) => ({ ...f, name: true }));
      }
      if (d.instrument && selectedInstruments.length === 0) {
        const picks = d.instrument
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean)
          .map((p) => INSTRUMENTS.find((i) => i.id !== 'other' && (i.id === p.toLowerCase() || i.label.toLowerCase() === p.toLowerCase()))?.id ?? p);
        if (picks.length) {
          setSelectedInstruments(picks);
          setFromInvite((f) => ({ ...f, instrument: true }));
        }
      }
    });
    return () => {
      alive = false;
    };
    // Once per invite: what the person changes afterwards stays theirs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, inviteToken]);

  const isCreator = path === 'creator';
  const isValid = (fromApple || fullName.trim().length >= 2) && selectedInstruments.length > 0;
  const noName = !fullName.trim();

  const toggleInstrument = (id: string) => {
    if (id === 'other') {
      setShowCustomInput(true);
      return;
    }

    setSelectedInstruments((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const addCustomInstrument = () => {
    if (customInstrument.trim()) {
      setSelectedInstruments((prev) => [...prev, customInstrument.trim()]);
      setCustomInstrument('');
      setShowCustomInput(false);
    }
  };

  const handleSubmit = async () => {
    if (!isValid) return;

    setIsSubmitting(true);

    setProfileData({
      fullName: fullName.trim(),
      instruments: selectedInstruments,
      customInstrument: customInstrument || undefined,
    });

    // Small delay for animation
    await new Promise((resolve) => setTimeout(resolve, 300));

    setIsSubmitting(false);
    onComplete({ fullName: fullName.trim(), instruments: selectedInstruments });
  };

  const { step, total } = wizardStep(path, 'profile');
  // Display names for the instrument ids (the ids are what gets saved).
  const instrumentLabel: Record<string, string> = {
    guitar: t('Guitar'),
    bass: t('Bass'),
    drums: t('Drums'),
    vocals: t('Vocals'),
    keys: t('Keys'),
    saxophone: t('Saxophone'),
    trumpet: t('Trumpet'),
    violin: t('Violin'),
  };

  return (
    <AuthScreen
      top={<WizardTop onBack={onBack} step={step} total={total} />}
      bodyClassName="pt-2 gap-5"
      footer={send ? (
        <BottomAction tells words={send.words} about={send.about} spoken={`${send.words}: ${send.about}`} onClick={handleSubmit} disabled={!isValid || isSubmitting} loading={isSubmitting || send.busy} icon={<Send className="w-4 h-4 shrink-0" />} />
      ) : (
        <BottomAction words={path === 'joiner' && inviteData?.band?.name ? t('Join') : t('Continue')} about={path === 'joiner' ? inviteData?.band?.name : null} spoken={path === 'joiner' && inviteData?.band?.name ? t('Join {band}', { band: inviteData.band.name }) : undefined}
          onClick={handleSubmit}
          disabled={!isValid || isSubmitting}
          loading={isSubmitting}
          icon={<ArrowRight className="w-5 h-5" />}
         />
      )}
    >
      <Kicker overline={t('Your profile')} title={t('Tell us about you')} className={CLOCK_CLEAR_END} />

      {/* Name: asked only when it isn't known yet */}
      {editingName ? (
        <PillField
          label={fromApple ? t('Your name') : t('Your name *')}
          type="text"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder={t('Your name')}
          autoComplete="name"
          autoCapitalize="words"
          enterKeyHint="done"
          icon={<User className="w-5 h-5" strokeWidth={1.75} />}
        />
      ) : (
        <div className="flex items-center gap-3 min-h-14 px-4 rounded-full border border-border">
          <User className="w-5 h-5 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
          <div className="flex flex-col min-w-0 flex-1">
            <span className="bw-label-sm text-muted-foreground">{fromInvite.name ? t('Your name · from your invite') : t('Your name')}</span>
            <span className={noName ? 'bw-body-md text-foreground truncate' : 'text-[16px] leading-[1.35] font-medium text-foreground truncate'}>
              {noName ? t('No name yet') : fullName}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setEditingName(true)}
            aria-label={noName ? `${t('Add')}: ${t('Your name')}` : t('Change your name')}
            className="bw-label-sm underline underline-offset-4 text-foreground shrink-0 min-h-11 min-w-11 px-1 text-right"
          >
            {noName ? t('Add') : t('Change')}
          </button>
        </div>
      )}
      {!editingName && noName && path !== 'solo' && (
        <p className="bw-body-sm text-muted-foreground -mt-3 px-4">
          {isHiddenAppleEmail(user?.email) ? t('Your band sees “Member” until you do.') : t('Your band sees your email until you do.')}
        </p>
      )}

      {/* Instruments */}
      <div className="flex flex-col gap-3">
        <p id="instrument-label" className="bw-label-sm text-muted-foreground">
          {fromInvite.instrument ? t('Your instrument * · from your invite') : t('Your instrument *')}
        </p>

        <div role="group" aria-labelledby="instrument-label" className="flex flex-wrap gap-2">
          {INSTRUMENTS.map((instrument) => (
            <ChoicePill
              key={instrument.id}
              selected={selectedInstruments.includes(instrument.id)}
              onClick={() => toggleInstrument(instrument.id)}
            >
              <InstrumentIcon instrumentId={instrument.id} className="w-3.5 h-3.5 shrink-0" aria-hidden />
              {instrument.id === 'other' ? t('Other…') : instrumentLabel[instrument.id] ?? instrument.label}
            </ChoicePill>
          ))}

          {/* Custom instruments added */}
          {selectedInstruments
            .filter((i) => !INSTRUMENTS.find((inst) => inst.id === i))
            .map((custom) => (
              <ChoicePill
                key={custom}
                selected
                aria-label={t('Remove {name}', { name: custom })}
                onClick={() => setSelectedInstruments((prev) => prev.filter((i) => i !== custom))}
              >
                {custom}
                <X className="w-3 h-3" strokeWidth={2} />
              </ChoicePill>
            ))}
        </div>

        {/* Custom instrument input */}
        {showCustomInput && (
          <motion.div
            className="flex items-end gap-2"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
          >
            <PillField
              label={t('Other instrument')}
              hideLabel
              type="text"
              value={customInstrument}
              onChange={(e) => setCustomInstrument(e.target.value)}
              placeholder={t('Enter instrument…')}
              className="flex-1 min-w-0"
              autoFocus
              enterKeyHint="done"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addCustomInstrument();
                }
              }}
            />
            <PillButton
              variant="dark"
              size="md"
              fullWidth={false}
              className="h-[52px]"
              onClick={addCustomInstrument}
              disabled={!customInstrument.trim()}
            >
              {t('Add')}
            </PillButton>
            <PillButton
              variant="ghost"
              size="md"
              fullWidth={false}
              className="h-[52px] px-3 text-muted-foreground"
              onClick={() => setShowCustomInput(false)}
            >
              {t('Cancel')}
            </PillButton>
          </motion.div>
        )}
      </div>

      {/* Role Badge (Creator only) */}
      {isCreator && (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2, duration: 0.4 }}
          className="bg-card rounded-[24px] p-4 flex items-center gap-4"
        >
          <div className="w-11 h-11 rounded-full bg-accent text-accent-foreground flex items-center justify-center shrink-0">
            <Crown className="w-[22px] h-[22px]" />
          </div>
          <div className="flex flex-col gap-1 min-w-0">
            <p className="bw-label-md text-foreground">{t('You’re the band admin')}</p>
            <p className="bw-body-sm text-muted-foreground">{t('Full control over settings, events and members.')}</p>
          </div>
        </motion.div>
      )}

      {/* Band info for joiner */}
      {!isCreator && bandData && (
        <motion.div
          className="bg-card rounded-[24px] p-4 flex flex-col gap-1"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2, duration: 0.4 }}
        >
          <p className="bw-label-sm text-muted-foreground">{t('Joining')}</p>
          <h3 className="bw-h3 text-foreground truncate">{bandData.name}</h3>
        </motion.div>
      )}
      {note}
    </AuthScreen>
  );
};

export default ProfileSetup;

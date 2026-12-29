import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { User, Camera, InstrumentIcon, Loader2, Check, ArrowLeft, Lock, X } from '@/app/components/icons';
import { IconButton, NavBackButton } from '@/app/components/bw/Screen';
import { PillButton, PillField, Selector, FormError } from '@/app/components/bw/Form';
import { useAuth } from '@/lib/AuthContext';
import { supabase } from '@/lib/supabase';
import { personInitials, realName } from '@/lib/personName';
import { t, useT } from '@/lib/i18n';
import { uploadAvatar } from '@/lib/avatarUpload';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { SaveStatus } from '@/app/components/bw/SaveStatus';
import { requireWritten, useSaveAction } from '@/lib/saveAction';
import { useSystemBack } from '@/lib/backStack';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { cn } from '@/app/components/ui/utils';
import { pickerAccept } from '@/lib/filePick';

interface EditProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProfileUpdated?: () => void;
  /** Whether the form differs from the saved profile (something typed or picked). */
  onDirtyChange?: (dirty: boolean) => void;
}

/**
 * Primary instrument chips. Figma set first (Vocals, Guitar, Bass, Drums,
 * Keys, Sax), then the extra roles, Other last. `aliases` keep older stored
 * values selected: this modal used to save "Keyboard"/"Saxophone" and
 * onboarding saves lowercase ids ("keys", "saxophone", "guitar, vocals").
 */
const INSTRUMENT_OPTIONS: { value: string; aliases?: string[] }[] = [
  { value: 'Vocals', aliases: ['vocal', 'voice', 'singer'] },
  { value: 'Guitar' },
  { value: 'Bass' },
  { value: 'Drums' },
  { value: 'Keys', aliases: ['keyboard', 'keyboards'] },
  { value: 'Sax', aliases: ['saxophone'] },
  { value: 'Piano' },
  { value: 'Trumpet' },
  { value: 'Violin' },
  { value: 'Cello' },
  { value: 'DJ' },
  { value: 'Producer' },
  { value: 'Other' },
];

/** The chip of one stored part ("keys", "Keyboard" → Keys), or null for a free-text one ("Accordion"). */
const instrumentOptionFor = (part: string): string | null => {
  const p = part.trim().toLowerCase();
  if (!p) return null;
  const hit = INSTRUMENT_OPTIONS.find((o) => o.value !== 'Other' && (o.value.toLowerCase() === p || o.aliases?.includes(p)));
  return hit ? hit.value : null;
};

/**
 * Every instrument of the stored comma list, as onboarding saves it (several,
 * plus free text): chips for the known ones, the rest kept as typed (E-8).
 */
export const instrumentParts = (stored: string): string[] => {
  const out: string[] = [];
  for (const raw of stored.split(',')) {
    const part = raw.trim();
    if (!part) continue;
    const v = instrumentOptionFor(part) ?? part;
    if (!out.some((x) => x.toLowerCase() === v.toLowerCase())) out.push(v);
  }
  return out;
};

export const EditProfileModal: React.FC<EditProfileModalProps> = ({
  isOpen,
  onClose,
  onProfileUpdated,
  onDirtyChange,
}) => {
  const { user, profile, refreshProfile } = useAuth();
  const tr = useT();
  const laptop = useLaptopPose();

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [instrument, setInstrument] = useState('');
  const [showOther, setShowOther] = useState(false);
  const [otherText, setOtherText] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  /** The photo's own errors (it saves at once); the form's are by Save. */
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Fill the form when it opens. Not on every profile refresh: uploading a
  // photo refreshes the profile and must not undo the name typed meanwhile.
  const filledRef = useRef(false);
  useEffect(() => {
    if (!isOpen) {
      filledRef.current = false;
      return;
    }
    if (profile && !filledRef.current) {
      filledRef.current = true;
      setFullName(realName(profile.full_name, profile.email));
      setPhone(profile.phone || '');
      setInstrument(profile.instrument || '');
      setBio(profile.bio || '');
      setAvatarUrl(profile.avatar_url || null);
    }
  }, [isOpen, profile]);

  // Something typed or picked that is not saved yet (the photo saves at once).
  const dirty =
    !!profile &&
    filledRef.current &&
    (fullName !== realName(profile.full_name, profile.email) ||
      phone !== (profile.phone || '') ||
      instrument !== (profile.instrument || '') ||
      bio !== (profile.bio || ''));
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    if (file.type && !['image/jpeg', 'image/png'].includes(file.type)) {
      setError(t('Use a JPG or PNG image'));
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (file.size > 8 * 1024 * 1024) {
      setError(t('Image must be smaller than 8MB'));
      return;
    }

    setUploadingAvatar(true);
    setError(null);

    try {
      // The 256 px JPEG goes to Storage, not the original photo
      // (src/lib/avatarUpload.ts); inline thumbnail if Storage is unreachable.
      const finalAvatarUrl = await uploadAvatar(user.id, file);

      // Persist the avatar URL in profiles table
      const { error: updateError } = await supabase
        .from('profiles')
        .update({ avatar_url: finalAvatarUrl, updated_at: new Date().toISOString() })
        .eq('id', user.id);

      if (updateError) throw updateError;

      setAvatarUrl(finalAvatarUrl);
      if (refreshProfile) await refreshProfile();
      if (onProfileUpdated) onProfileUpdated();
    } catch {
      setError(t('Failed to upload photo'));
    } finally {
      setUploadingAvatar(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Saved only when the server really changed the row (270): a refused
  // update answers no rows and no error.
  const writeProfile = async () => {
    if (!user) throw new Error('No user');
    const res = await supabase
      .from('profiles')
      .update({
        full_name: fullName.trim() || null,
        phone: phone.trim() || null,
        instrument: instrument.trim() || null,
        bio: bio.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.id)
      .select('id');
    requireWritten(res, t('Your profile was not saved. Try again.'), { own: true });
    if (refreshProfile) await refreshProfile();
  };
  // "Saved" as the toast once it closes; a failure stays by the button with Try again.
  const persist = useSaveAction(writeProfile, {
    fallback: t('Your profile was not saved'),
    toast: true,
    onSaved: () => {
      onProfileUpdated?.();
      onClose();
    },
  });
  const saving = persist.saving;
  const handleSave = () => {
    if (!user) return;
    void persist.run();
  };
  // A new value: an old "not saved" no longer applies to it.
  const { reset: resetSave } = persist;
  useEffect(() => {
    resetSave();
  }, [fullName, phone, instrument, bio, resetSave]);

  // Something typed: every way out asks the same question first (21).
  const guard = useLeaveGuard({
    dirty: isOpen && dirty,
    busy: saving,
    onSave: () => persist.run(),
    saveError: persist.error,
    onLeave: onClose,
  });
  const goBack = () => {
    if (!saving) guard.leave(onClose);
  };
  // Android Back and Escape: the same question, before the app's own Back closes it.
  useSystemBack(isOpen, () => {
    goBack();
    return true;
  });

  if (!isOpen) return null;

  // E-8: several instruments and free text, as in onboarding; nothing stored is dropped.
  const parts = instrumentParts(instrument);
  const customParts = parts.filter((p) => !instrumentOptionFor(p));
  const setParts = (next: string[]) => setInstrument(next.join(', '));
  const toggleInstrument = (value: string) => {
    if (value === 'Other') {
      setShowOther((v) => !v);
      return;
    }
    setParts(parts.includes(value) ? parts.filter((p) => p !== value) : [...parts, value]);
  };
  const addOther = () => {
    const v = otherText.trim();
    if (!v) return;
    if (!parts.some((p) => p.toLowerCase() === v.toLowerCase())) setParts([...parts, v]);
    setOtherText('');
    setShowOther(false);
  };
  // Chip labels only — the saved value stays the English option.
  const instrumentLabel: Record<string, string> = {
    Vocals: tr('Vocals'),
    Guitar: tr('Guitar'),
    Bass: tr('Bass'),
    Drums: tr('Drums'),
    Keys: tr('Keys'),
    Sax: tr('Sax'),
    Piano: tr('Piano'),
    Trumpet: tr('Trumpet'),
    Violin: tr('Violin'),
    Cello: tr('Cello'),
    DJ: tr('DJ'),
    Producer: tr('Producer'),
    Other: tr('Other'),
  };

  const initials = personInitials({ full_name: fullName, email: user?.email });

  const photo = (
    <div className="flex flex-col gap-3">
      <div className="relative w-[92px] h-[92px]">
        {avatarUrl ? (
          <img src={avatarUrl} alt={tr('Profile')} className="w-full h-full rounded-full object-cover" />
        ) : (
          <div className="w-full h-full rounded-full bg-accent text-accent-foreground flex items-center justify-center bw-h1">
            {initials}
          </div>
        )}
        <IconButton
          label={tr('Upload photo')}
          variant="filled"
          size="sm"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploadingAvatar}
          icon={uploadingAvatar ? <Loader2 className="animate-spin" /> : <Camera />}
          className="absolute -bottom-1 -right-3"
        />
      </div>
      <p className="bw-label-xs text-muted-foreground">{tr('Max 8 MB · JPG or PNG')}</p>
    </div>
  );
  const photoError = error && <FormError>{error}</FormError>;
  // To read, not to change.
  const emailRead = (
    <div className="flex flex-col gap-2">
      <span className="bw-label-sm text-muted-foreground">{tr('Email')}</span>
      {/* To read, not a field: a long address goes on the next line, never cut. */}
      <p className="flex items-center gap-3 min-h-[52px] py-3 px-4 rounded-[26px] bg-foreground/[0.06] bw-body-lg text-muted-foreground">
        <Lock className="w-5 h-5 shrink-0" aria-hidden />
        <span className="min-w-0 [overflow-wrap:anywhere]">{user?.email}</span>
      </p>
      <p className="bw-body-sm text-muted-foreground">{tr('Linked to your sign-in.')}</p>
    </div>
  );
  const instruments = (
    <fieldset className="flex flex-col gap-2">
      <legend className="bw-label-sm text-muted-foreground mb-2">{tr('Instruments / roles')}</legend>
      <div className="flex flex-wrap gap-x-2 gap-y-4">
        {INSTRUMENT_OPTIONS.map(({ value }) => {
          const isSelected = value === 'Other' ? showOther : parts.includes(value);
          return (
            <Selector
              key={value}
              selected={isSelected}
              onClick={() => toggleInstrument(value)}
              icon={<InstrumentIcon instrumentId={value} className="w-3.5 h-3.5 shrink-0" aria-hidden />}
            >
              {value === 'Other' ? tr('Other…') : instrumentLabel[value] ?? value}
            </Selector>
          );
        })}
        {customParts.map((custom) => (
          <Selector
            key={`custom-${custom}`}
            selected
            ariaLabel={tr('Remove {name}', { name: custom })}
            onClick={() => setParts(parts.filter((p) => p !== custom))}
            icon={<X className="w-3 h-3 shrink-0" aria-hidden />}
          >
            {custom}
          </Selector>
        ))}
      </div>
      {showOther && (
        <div className="flex items-end gap-2">
          <PillField
            label={tr('Other instrument')}
            hideLabel
            type="text"
            value={otherText}
            onChange={(e) => setOtherText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOther(); } }}
            placeholder={tr('Enter instrument…')}
            className="flex-1"
          />
          <PillButton variant="outline" fullWidth={false} onClick={addOther} disabled={!otherText.trim()}>
            {tr('Add')}
          </PillButton>
        </div>
      )}
    </fieldset>
  );

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="bw-pane-detail bw-pane-one bw-identity-detail bw-fold-form fixed inset-0 z-[100] flex flex-col overflow-hidden bg-background text-foreground"
      >
        {/* ═══ HEADER (Figma: Identity / Edit profile — back + H2 title) ═══
            As Band details: on the Duo as a laptop the photo, the name as it is typed and the address are on the upright half,
            under the title; every field and Save on the Deck, the same in each pose: the hinge moved while typing leaves the
            keyboard up. Typing, the page scrolls as one. */}
        <div className={cn('shrink-0 flex flex-col', laptop && 'max-h-[var(--bw-display-h)]')}>
          <header className="px-4 shrink-0 bg-background" style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}>
            <div className="max-w-xl mx-auto w-full flex items-center gap-3 min-h-11">
              <NavBackButton label={tr('Go back')} onClick={goBack} />
              <h2 className="bw-h2 text-foreground min-w-0 [overflow-wrap:anywhere]">{tr('Edit profile')}</h2>
            </div>
          </header>
          {laptop && (
            <div className="flex-1 min-h-0 overflow-y-auto px-4">
              <div className="pt-6 pb-3 max-w-xl mx-auto w-full flex flex-col gap-6">
                <div className="flex items-start gap-8">
                  {photo}
                  <div className="flex-1 min-w-0 flex flex-col gap-2">
                    <p className="bw-h1 [overflow-wrap:anywhere]">{fullName.trim() || tr('Your full name')}</p>
                    {parts.length > 0 && <p className="bw-body-md text-muted-foreground">{parts.map((p) => instrumentLabel[p] ?? p).join(', ')}</p>}
                  </div>
                </div>
                {photoError}
                {emailRead}
              </div>
            </div>
          )}
        </div>

        {/* ═══ CONTENT ═══ */}
        <div className="flex-1 overflow-y-auto px-4">
          <div className={cn('max-w-xl mx-auto w-full flex flex-col', laptop ? 'pt-3 pb-3 gap-5' : 'pt-6 pb-6 gap-6')}>
            {/* Kept here in every pose: the Duo folded while a photo is being chosen doesn't lose it. */}
            <input ref={fileInputRef} type="file" accept={pickerAccept('image/jpeg,image/png')} className="hidden" onChange={handleAvatarUpload} />
            {!laptop && photo}
            {!laptop && photoError}

            <PillField
              label={tr('Full name')}
              icon={<User className="w-5 h-5" />}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder={tr('Your full name')}
              autoComplete="name"
            />

            {!laptop && emailRead}

            <PillField
              label={tr('Phone number')}
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="(201) 555-0123"
              autoComplete="tel"
              hint={tr('Your bands see your phone and bio.')}
            />

            {instruments}

            {/* Bio */}
            <label className="flex flex-col gap-2 p-4 rounded-[24px] bg-field border border-border focus-within:border-foreground transition-colors">
              <span className="bw-label-xs text-muted-foreground">{tr('Bio & background')}</span>
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder={tr('Share your musical background, credits, experience…')}
                rows={3}
                className="w-full bg-transparent bw-body-lg text-foreground placeholder:text-muted-foreground/60 outline-none resize-none"
              />
            </label>
          </div>
        </div>

        {/* ═══ FOOTER ═══ */}
        <div className="shrink-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
          <div className="max-w-xl mx-auto w-full flex flex-col gap-2">
            <SaveStatus save={persist} />
            <PillButton spoken={tr('Save changes')} onClick={handleSave} loading={saving} idle={!dirty && !persist.unsettled} icon={<Check className="w-[18px] h-[18px]" />}>
              {tr('Save')}
            </PillButton>
          </div>
        </div>
        {guard.sheet}
      </motion.div>
    </AnimatePresence>
  );
};

export default EditProfileModal;
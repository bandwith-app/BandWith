import React, { useId, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { X, Users, Check, Plus } from '@/app/components/icons';
import { HeaderAction, IconButton } from '@/app/components/bw/Screen';
import { RailCover } from '@/lib/railActions';
import { useFocusTrap } from '@/lib/focusTrap';
import { PillButton, PillField, FormError } from '@/app/components/bw/Form';
import { VenueAutocomplete } from '@/app/components/ui/VenueAutocomplete';
import { userMessage } from '@/lib/userError';
import { PeekingScrollContainer } from '@/app/components/ui/PeekingScrollContainer';
import { createBand, type Band as BandRecord } from '@/lib/services/bands';
import { useBand } from '@/lib/BandContext';
import { useAuth } from '@/lib/AuthContext';
import { t, useT } from '@/lib/i18n';
import { useToastClear } from '@/app/hooks/useToastClear';
import { useSystemBack } from '@/lib/backStack';
import { CurrencyPicker } from '@/app/components/bw/CurrencyPicker';
import { placeCurrency, type CurrencyCode } from '@/lib/currency';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';

interface CreateBandModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Called with the new band's id and its inserted row, after the bands list was refreshed. */
  onBandCreated?: (bandId: string, band: BandRecord) => void;
}

export const CreateBandModal: React.FC<CreateBandModalProps> = ({
  isOpen,
  onClose,
  onBandCreated
}) => {
  const { refreshBands } = useBand();
  const { refreshProfile } = useAuth();
  const tr = useT();
  // A message ("Practice stopped · Resume") shows above its buttons.
  const barRef = useToastClear();
  const titleId = useId();
  // Full screen: keyboard focus moves in and stays inside until it closes.
  const layerRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(layerRef, isOpen);

  const [name, setName] = useState('');
  // The hub's band editor asks for the same three things, with the same names (UX audit 12-15 E-9).
  const [city, setCity] = useState('');
  const [description, setDescription] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>(() => placeCurrency());
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Dec 20 feedback 215: something typed asks before X or Back lose it
  // ("Leave without saving?"; creating a band stays its own button).
  const dirty = isOpen && !success && (name.trim() !== '' || city.trim() !== '' || description.trim() !== '');
  // While the band is being created, a way out waits for it (busy).
  const guard = useLeaveGuard({ dirty, busy: saving, onDiscard: () => resetForm() });
  const close = () => {
    if (!saving) guard.leave(onClose);
  };

  // Android Back / Escape close this form first: it can open on top of
  // another one ("Add personal gig" → "Create a free band"), whose draft must
  // stay (audit 10 #4). Not while the band is being created.
  useSystemBack(isOpen, () => {
    close();
    return true;
  });

  const handleCreate = async () => {
    if (!name.trim()) {
      setError(t('Band name is required'));
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const { data, error: createError } = await createBand({
        name: name.trim(),
        currency,
        ...(city.trim() ? { home_base_address: city.trim() } : {}),
        ...(description.trim() ? { description: description.trim() } : {}),
      });

      if (createError) throw createError;

      setSuccess(true);
      
      // Refresh bands list, and the profile: a solo account is now a band
      // member (trigger 034), so the app must leave solo mode.
      await Promise.all([refreshBands(), refreshProfile()]);

      setTimeout(() => {
        if (data) {
          onBandCreated?.(data.id, data);
        }
        onClose();
        resetForm();
      }, 1000);
    } catch (err) {
      // A plan refusal (161 bands_as_admin) also opens the plan prompt.
      setError(userMessage(err, t('Failed to create band')));
    } finally {
      setSaving(false);
    }
  };

  const resetForm = () => {
    setName('');
    setCity('');
    setDescription('');
    setCurrency(placeCurrency());
    setSuccess(false);
    setError(null);
  };

  if (!isOpen) return null;

  const initials = name?.split(' ').filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase() || '??';
  // Every new band starts on Free (product name, stays English); Settings → Plan shows the rest.
  const planName = 'Free';
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      // A modal dialog: on the Duo it opens beside the docked band switcher,
      // whose focus trap hands over to it.
      ref={layerRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      // Laptop pose: header on the Display, fields and Create band on the Deck (`.bw-fold-form`),
      // so the city field never rests across the fold.
      className="bw-pane-detail bw-fold-form fixed inset-0 z-[115] flex flex-col overflow-hidden bg-background text-foreground outline-none"
    >
      {/* Header (Figma: Band / Create band — Kicker + Outline close) */}
      <header className="px-4 shrink-0 bg-background" style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}>
        <div className="max-w-xl mx-auto w-full flex items-end gap-3">
          <div className="flex-1 min-w-0 flex flex-col gap-1">
            <p className="bw-label-sm text-muted-foreground">{tr('Start another band')}</p>
            <h2 id={titleId} className="bw-display-lg text-foreground">{tr('New band')}</h2>
          </div>
          <RailCover pane />
          <HeaderAction pane label={tr('Close')} icon={<X />} onClick={close} />
        </div>
      </header>

      <PeekingScrollContainer className="flex-1">
        <div className="px-4 pt-4 pb-6 max-w-xl mx-auto w-full flex flex-col gap-6">
          {/* Preview card */}
          <div className="p-5 rounded-[24px] bg-surface-inverse text-surface-inverse-foreground flex items-center gap-4">
            <div className="w-16 h-16 rounded-full bg-accent text-accent-foreground flex items-center justify-center bw-h2 shrink-0">
              {initials}
            </div>
            <div className="min-w-0 flex flex-col gap-1">
              <h3 className="bw-h2 [overflow-wrap:anywhere]">{name || tr('Band name')}</h3>
              <p className="bw-body-sm opacity-85 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 shrink-0" />
                {[city.trim(), tr('1 member'), planName].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>

          {error && <FormError>{error}</FormError>}

          <PillField
            label={tr('Band name')}
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={tr('e.g. The Jazz Collective')}
          />

          {/* Home base city with place suggestions, as in the hub's band editor. */}
          <div className="flex flex-col gap-2 w-full">
            <label htmlFor="new-band-city" className="bw-label-sm text-muted-foreground">
              {tr('Home base city')}
            </label>
            <div className="flex items-center gap-3 h-[52px] px-4 rounded-full border bg-field border-border text-foreground focus-within:border-2 focus-within:border-foreground">
              <VenueAutocomplete
                inputId="new-band-city"
                value={city}
                onChange={setCity}
                onSelect={(place) => setCity([place.city || place.name, place.country].filter(Boolean).join(', ') || place.name)}
                heading={tr('Suggested places')}
                placeholder={tr('Start typing a city')}
                className="text-[18px] font-medium normal-case"
              />
            </div>
          </div>

          <PillField
            id="new-band-bio"
            label={tr('Band bio / tagline (optional)')}
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={tr('e.g. Live Funk, Soul & Disco Collective')}
          />

          <CurrencyPicker value={currency} onChange={setCurrency} disabled={saving} />

        </div>
      </PeekingScrollContainer>

      {/* Footer */}
      <div ref={barRef} className="shrink-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
        <div className="max-w-xl mx-auto w-full">
          <PillButton
            onClick={handleCreate}
            disabled={!name.trim()}
            loading={saving}
            variant={success ? 'dark' : 'primary'}
            icon={success ? <Check className="w-[18px] h-[18px]" /> : <Plus className="w-[18px] h-[18px]" />}
          >
            {success ? tr('Created') : tr('Create band')}
          </PillButton>
        </div>
      </div>
      {guard.sheet}
    </motion.div>
  );
};

export default CreateBandModal;

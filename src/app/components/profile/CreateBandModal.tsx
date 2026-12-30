import React, { useId, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Check, Plus, RefreshCw } from '@/app/components/icons';
import { NavBackButton } from '@/app/components/bw/Screen';
import { useFocusTrap } from '@/lib/focusTrap';
import { PillButton, FormError } from '@/app/components/bw/Form';
import { BandFormFields, playsOf, useBandForm } from '@/app/components/band/BandForm';
import { userMessage } from '@/lib/userError';
import { PeekingScrollContainer } from '@/app/components/ui/PeekingScrollContainer';
import { createBand, type Band as BandRecord } from '@/lib/services/bands';
import { storeOnboardingBandLogo } from '@/lib/onboardingBandLogo';
import { useBand } from '@/lib/BandContext';
import { useAuth } from '@/lib/AuthContext';
import { t, useT } from '@/lib/i18n';
import { useToastClear } from '@/app/hooks/useToastClear';
import { useSystemBack } from '@/lib/backStack';
import { useLeavesWithList } from '@/app/nav/useLeavesWithList';
import { FitText } from '@/app/components/bw/FitText';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { cn } from '@/app/components/ui/utils';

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
  const { refreshBands, bands } = useBand();
  const { profile, refreshProfile } = useAuth();
  const tr = useT();
  const laptop = useLaptopPose();
  // A message ("Practice stopped · Resume") shows above its buttons.
  const barRef = useToastClear();
  const titleId = useId();
  // Full screen: keyboard focus moves in and stays inside until it closes.
  const layerRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(layerRef, isOpen);

  // The same form as on first arrival (Dec 26); what they play is what their profile says, until they change it.
  const form = useBandForm({ plays: playsOf(profile?.instrument) });
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  // Walk H7: the same name twice can't be told apart. Said, still allowed.
  const typed = form.name.trim().toLocaleLowerCase();
  const twin = saving || success ? undefined : bands?.find((b) => b.name.trim().toLocaleLowerCase() === typed);
  const [error, setError] = useState<string | null>(null);

  // Dec 20 feedback 215: something typed asks before X or Back lose it
  // ("Leave without saving?"; creating a band stays its own button).
  const dirty = isOpen && !success && form.dirty;
  // While the band is being created, a way out waits for it (busy).
  const guard = useLeaveGuard({ dirty, busy: saving });
  const close = () => {
    if (!saving) guard.leave(onClose);
  };

  // Android Back / Escape close this form first: it can open on top of
  // another one ("New personal gig" → "Create a free band"), whose draft must
  // stay (audit 10 #4). Not while the band is being created.
  useLeavesWithList(isOpen, onClose, { ownRow: true, typed: true });
  useSystemBack(isOpen, () => {
    close();
    return true;
  });

  const handleCreate = async () => {
    if (saving || success) return;
    const gap = form.gap();
    form.show(gap);
    if (gap) return;

    setSaving(true);
    setError(null);

    try {
      const { data, error: createError } = await createBand({
        name: form.name.trim(),
        currency: form.currency,
        logo_url: form.photo || undefined,
        instrument: form.allPlays().join(', '),
      });

      if (createError) throw createError;

      if (data) await storeOnboardingBandLogo(data.id, form.photo);

      setSuccess(true);

      // Refresh bands list, and the profile: a solo account is now a band
      // member (trigger 034), so the app must leave solo mode.
      await Promise.all([refreshBands(), refreshProfile()]);

      setTimeout(() => {
        if (data) {
          onBandCreated?.(data.id, data);
        }
        onClose();
      }, 1000);
    } catch (err) {
      // A plan refusal (161 bands_as_admin) also opens the plan prompt.
      setError(userMessage(err, t('Failed to create band')));
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  const next = (
    <p className="text-[16px] leading-[1.45] tracking-[-0.003em] text-muted-foreground max-w-[340px]">
      {tr('Songs, bandmates and your first date come next, on Home.')}
    </p>
  );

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
      // Laptop pose: the title and the name as it is typed on the Display; the fields and Create band on the Deck
      // (`.bw-fold-form`), in every pose the same ones: the hinge moved while typing leaves the keyboard up.
      // In front of whatever Band has beside it (Prices & quotes, z 130) and of the bands' sheet (z 135) it opens from.
      className="bw-pane-detail bw-fold-form fixed inset-0 z-[140] flex flex-col overflow-hidden bg-background text-foreground outline-none"
    >
      {/* The same head as New gig and New rehearsal: the arrow, then the name in small. */}
      <div className={cn('shrink-0 flex flex-col', laptop && 'max-h-[var(--bw-display-h)]')}>
        <header className="shrink-0 bg-background" style={{ paddingTop: 'var(--wizard-header-pt, calc(var(--safe-top) + 8px))' }}>
          <div className="h-14 px-4 max-w-[608px] mx-auto w-full flex items-center gap-3 bw-status-clear">
            <NavBackButton pane onClick={close} />
            <h2 id={titleId} className="bw-h2 flex-1 min-w-0 truncate">{tr('New band')}</h2>
          </div>
        </header>
        {laptop && (
          <div className="flex-1 min-h-0 overflow-y-auto">
            <div className="px-4 pt-4 pb-3 max-w-[608px] mx-auto w-full flex flex-col gap-4">
              {form.photo && <img src={form.photo} alt="" className="w-20 h-20 rounded-[24px] object-cover" />}
              <FitText text={form.name.trim() || tr('The name on the poster')} sizes={[56, 48, 40, 32, 24]} maxLines={3} wholeWords className={cn('bw-display !leading-[0.95]', !form.name.trim() && 'text-muted-foreground')} />
              {next}
            </div>
          </div>
        )}
      </div>

      <PeekingScrollContainer className="flex-1">
        <div className="px-4 pt-4 pb-6 max-w-[608px] mx-auto w-full flex flex-col gap-6">
          {!laptop && next}
          <BandFormFields form={form} busy={saving} />
          {twin && <p role="status" className="bw-body-md text-foreground">{tr('You already have a band called {name}.', { name: twin.name })}</p>}
        </div>
      </PeekingScrollContainer>

      {/* Footer */}
      <div ref={barRef} className="shrink-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
        <div className="max-w-xl mx-auto w-full flex flex-col gap-3">
          {error && <FormError>{error}</FormError>}
          <PillButton onClick={() => void handleCreate()} loading={saving} variant={success ? 'dark' : 'primary'} icon={success ? <Check className="w-5 h-5" /> : error ? <RefreshCw className="w-5 h-5" /> : <Plus className="w-5 h-5" />}>
            {success ? tr('Created') : error ? tr('Try again') : tr('Create band')}
          </PillButton>
        </div>
      </div>
      {guard.sheet}
    </motion.div>
  );
};

export default CreateBandModal;

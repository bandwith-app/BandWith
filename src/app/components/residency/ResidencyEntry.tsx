/**
 * The way into a residency from the gig wizard (250): "One night | Residency"
 * at the top of its first step, and the residency form in a layer of its own over
 * the wizard (portaled to body, so it covers every Duo posture). One tap there
 * creates every night; the wizard closes after.
 */
import { FormTitle } from '@/app/components/bw/FormTitle';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronRight, Repeat } from '@/app/components/icons';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';
import { NavBackButton } from '@/app/components/bw/Screen';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { useSystemBack } from '@/lib/backStack';
import { useFocusTrap } from '@/lib/focusTrap';
import type { CreatedResidency } from '@/lib/services/residency';
import { ResidencyForm, type ResidencyFormProps, type ResidencyFormValue, type ResidencyPreview } from './ResidencyForm';
import { Segmented } from '@/app/components/composer/Composer';

export interface ResidencyEntryProps extends Omit<ResidencyFormProps, 'onCreated' | 'onPreview'> {
  /** Every night was created: close the wizard, refresh, say so. */
  onCreated: ResidencyFormProps['onCreated'];
  /** The residency as typed, for the wizard's live preview; null once the form is closed. */
  onPreview?: (preview: ResidencyPreview | null) => void;
  className?: string;
  /** One row of the new gig's optional parts (2.0), instead of the two-way choice. */
  asRow?: boolean;
}

export const ResidencyEntry: React.FC<ResidencyEntryProps> = ({ onCreated, onPreview, className, asRow, initial, onChange, onSaving, ...form }) => {
  const t = useT();
  const [open, setOpen] = useState(false);
  // While the nights are being made the form stays: closed and opened again, it could make them twice.
  const [busy, setBusy] = useState(false);
  const leave = () => {
    if (!busy) setOpen(false);
  };
  const previewRef = useRef(onPreview);
  previewRef.current = onPreview;
  // Dec 20 feedback 98: what was typed stays when the form closes ("One
  // night", Back) and comes back when it opens again. The wizard may hold it
  // (`initial` + `onChange`: it keeps it in its draft); otherwise it is kept here.
  const [own, setOwn] = useState<ResidencyFormValue | null>(initial ?? null);
  const kept = onChange ? initial ?? null : own;
  const keep = (v: ResidencyFormValue | null) => (onChange ? onChange(v) : setOwn(v));
  // Closed: the wizard's preview goes back to the one-night gig.
  useEffect(() => {
    if (!open) previewRef.current?.(null);
  }, [open]);
  const layerRef = useRef<HTMLDivElement>(null);
  useFocusTrap(layerRef, open);
  useSystemBack(open, () => {
    leave();
    return true;
  });

  return (
    <>
      {asRow ? (
        <section data-testid="residency-entry" className={className}>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="w-full min-h-[64px] px-4 py-3 flex items-center gap-3 text-left cursor-pointer rounded-[24px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground"
          >
            <span className="flex-1 min-w-0 flex flex-col gap-1">
              <span className={ROW_TITLE}>{t('Repeats every week')}</span>
              <span className="bw-body-sm text-muted-foreground">{t('No · one night')}</span>
            </span>
            <ChevronRight className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </section>
      ) : (
      <div data-testid="residency-entry" className={cn('flex flex-col gap-1.5', className)}>
        <Segmented
          label={t('How often')}
          value={open ? 'residency' : 'one'}
          onChange={(v) => (v === 'residency' ? setOpen(true) : leave())}
          options={[
            { value: 'one', label: t('One night') },
            { value: 'residency', label: t('Residency'), icon: <Repeat className="w-4 h-4 shrink-0" aria-hidden /> },
          ]}
        />
        <p className="bw-body-sm text-muted-foreground px-1">{t('Same venue every week? A residency creates every night at once, with one invite for the lineup.')}</p>
      </div>
      )}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                key="residency-layer"
                ref={layerRef}
                role="dialog"
                aria-modal="true"
                aria-label={t('New residency')}
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ type: 'tween', duration: 0.28, ease: 'easeOut' }}
                className="bw-pane-detail bw-deck-only fixed inset-0 z-[110] bg-background text-foreground flex flex-col overflow-hidden"
                data-testid="residency-layer"
              >
                <header className="shrink-0 px-4" style={{ paddingTop: 'var(--safe-top)' }}>
                  <div className="h-14 flex items-center gap-3">
                    <NavBackButton pane label={t('Back')} onClick={leave} />
                    <FormTitle title={t('New residency')} />
                  </div>
                </header>
                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-2" style={{ paddingBottom: 'calc(var(--safe-bottom, 0px) + 24px)' }}>
                  <div className="max-w-[640px] mx-auto w-full">
                    <ResidencyForm
                      {...form}
                      initial={kept}
                      onChange={keep}
                      onSaving={(saving) => {
                        setBusy(saving);
                        onSaving?.(saving);
                      }}
                      onPreview={(p) => previewRef.current?.(p)}
                      onCreated={(...made) => {
                        setBusy(false);
                        setOpen(false);
                        onCreated(...made);
                      }}
                    />
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
};

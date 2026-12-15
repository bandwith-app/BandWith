/**
 * The way into a residency from the gig wizard (250): a row "Same venue every
 * week?" on its first step, and the residency form in a layer of its own over
 * the wizard (portaled to body, so it covers every Duo posture). One tap there
 * creates every night; the wizard closes after.
 */
import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronRight, Repeat } from '@/app/components/icons';
import { NavBackButton } from '@/app/components/bw/Screen';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { useSystemBack } from '@/lib/backStack';
import { useFocusTrap } from '@/lib/focusTrap';
import type { CreatedResidency } from '@/lib/services/residency';
import { ResidencyForm, type ResidencyFormProps } from './ResidencyForm';

export interface ResidencyEntryProps extends Omit<ResidencyFormProps, 'onCreated'> {
  /** Every night was created: close the wizard, refresh, say so. */
  onCreated: (created: CreatedResidency) => void;
  className?: string;
}

export const ResidencyEntry: React.FC<ResidencyEntryProps> = ({ onCreated, className, ...form }) => {
  const t = useT();
  const [open, setOpen] = useState(false);
  const layerRef = useRef<HTMLDivElement>(null);
  useFocusTrap(layerRef, open);
  useSystemBack(open, () => {
    setOpen(false);
    return true;
  });

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-testid="residency-entry"
        className={cn(
          'w-full min-h-[56px] flex items-center gap-3 rounded-[20px] border border-border px-4 py-3 text-left active:scale-[0.99] transition-transform',
          className,
        )}
      >
        <Repeat className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className="bw-label-md">{t('Same venue every week?')}</span>
          <span className="bw-body-sm text-muted-foreground">{t('Create a residency: every night at once, one invite for the lineup.')}</span>
        </span>
        <ChevronRight className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
      </button>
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
                className="bw-pane-detail fixed inset-0 z-[110] bg-background text-foreground flex flex-col overflow-hidden"
                data-testid="residency-layer"
              >
                <header className="shrink-0 px-4" style={{ paddingTop: 'var(--safe-top)' }}>
                  <div className="h-14 flex items-center gap-3">
                    <NavBackButton pane label={t('Back')} size="sm" onClick={() => setOpen(false)} />
                    <h2 className="bw-h2 flex-1 min-w-0 truncate">{t('New residency')}</h2>
                  </div>
                </header>
                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-2" style={{ paddingBottom: 'calc(var(--safe-bottom, 0px) + 24px)' }}>
                  <div className="max-w-[640px] mx-auto w-full">
                    <ResidencyForm
                      {...form}
                      onCreated={(c) => {
                        setOpen(false);
                        onCreated(c);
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

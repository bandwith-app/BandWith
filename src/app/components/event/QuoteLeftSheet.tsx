import React, { useEffect, useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { AlertCircle } from '@/app/components/icons';
import { useT } from '@/lib/i18n';

/**
 * Dec 20 feedback #114: a date deleted whose quote could not go with it. Says
 * so (never "Event deleted"), and offers Try again (the quote delete again)
 * and Open the quote (in Quotes, where it still is).
 */
export interface QuoteLeftSheetProps {
  open: boolean;
  /** Deletes the quote again; resolves true when it is gone. */
  onRetry: () => Promise<boolean>;
  onOpenQuote: () => void;
  onClose: () => void;
  zIndex?: number;
}

export const QuoteLeftSheet: React.FC<QuoteLeftSheetProps> = ({ open, onRetry, onOpenQuote, onClose, zIndex = 190 }) => {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [failedAgain, setFailedAgain] = useState(false);
  // A later, unrelated sheet starts on the first message (review L4).
  useEffect(() => {
    if (open) setFailedAgain(false);
  }, [open]);
  const retry = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const gone = await onRetry();
      setFailedAgain(!gone);
    } finally {
      setBusy(false);
    }
  };
  return (
    <BwSheet
      open={open}
      onClose={onClose}
      title={t('Date deleted. The quote is still in Quotes.')}
      tone="light"
      zIndex={zIndex}
      footer={
        <div className="flex flex-col gap-2">
          <PillButton onClick={() => void retry()} loading={busy}>
            {t('Try again')}
          </PillButton>
          <PillButton variant="outline" onClick={onOpenQuote} disabled={busy}>
            {t('Open the quote')}
          </PillButton>
        </div>
      }
    >
      <div data-testid="quote-left" className="flex items-start gap-3 bw-body-md text-muted-foreground">
        <AlertCircle className="w-5 h-5 shrink-0 text-foreground" aria-hidden />
        <p>
          {failedAgain
            ? t('The quote could not be deleted this time either. Open it to delete it from Quotes.')
            : t('The date is gone from the calendar. Its quote could not be deleted with it.')}
        </p>
      </div>
    </BwSheet>
  );
};

import React from 'react';
import { ConfirmSheet } from '@/app/components/bw/Sheets';
import { useBandRequiredMessage, type BandRequiredReason } from '@/app/components/band/BandRequired';
import { useT } from '@/lib/i18n';

interface NoBandRehearsalModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenUpgrade: () => void;
  /** What was asked for: proposing a rehearsal (default), the chat, or another band screen. */
  reason?: BandRequiredReason;
}

/** "Band required", from the bottom as every other question. */
export const NoBandRehearsalModal: React.FC<NoBandRehearsalModalProps> = ({ isOpen, onClose, onOpenUpgrade, reason = 'rehearsal' }) => {
  const t = useT();
  const message = useBandRequiredMessage(reason);
  return (
    <ConfirmSheet
      open={isOpen}
      title={t('Band required')}
      body={message}
      confirmLabel={t('Create a band')}
      cancelLabel={t('Maybe later')}
      onConfirm={() => {
        onClose();
        onOpenUpgrade();
      }}
      onCancel={onClose}
    />
  );
};

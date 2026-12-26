import { t } from '@/lib/i18n';

/**
 * A gig not confirmed yet has one name on every page, "Possible gig" (Home, the inbox, the
 * calendar, chat, its own page). Where its quote stands comes after it, as a fact.
 */
export const quoteStands = (status: string | null | undefined): string | null => {
  switch (String(status || 'draft').toLowerCase()) {
    case 'draft': return t('Quote not sent yet');
    case 'sent': return t('Quote sent');
    case 'viewed': return t('Quote opened');
    case 'negotiating': return t('Quote being discussed');
    case 'accepted': return t('Quote accepted');
    case 'declined':
    case 'rejected': return t('Quote declined');
    case 'expired': return t('Quote expired');
    default: return null;
  }
};

/**
 * The toast after something new is saved (owner, Dec 15): it names what was
 * made and opens it, instead of a generic "Event created!" that left the user
 * on Home without seeing what they made. Dec 20 feedback 113: the same for
 * every kind (rehearsal, date on hold, quote), always with Open.
 */
type T = (source: string, vars?: Record<string, string | number>) => string;

export interface CreatedToast {
  message: string;
  type: 'success';
  action?: { label: string; onClick: () => void };
}

export type CreatedKind = 'gig' | 'rehearsal' | 'quote' | 'other';

export function createdToast(t: T, kind: CreatedKind, open?: () => void, vars?: { number?: string | null }): CreatedToast {
  const message =
    kind === 'gig' ? t('Gig created')
      : kind === 'rehearsal' ? t('Rehearsal created')
      : kind === 'quote' ? (vars?.number ? t('Quote {number} saved', { number: vars.number }) : t('Quote saved'))
      : t('Event created');
  return open ? { message, type: 'success', action: { label: t('OPEN'), onClick: open } } : { message, type: 'success' };
}

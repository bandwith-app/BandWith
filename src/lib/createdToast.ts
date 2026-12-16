/**
 * The toast after a new gig is saved (owner, Dec 15): it says "Gig created"
 * and opens the gig, instead of a generic "Event created!" that left the user
 * on Home without seeing what they made. Other kinds keep the old words.
 */
type T = (source: string, vars?: Record<string, string | number>) => string;

export interface CreatedToast {
  message: string;
  type: 'success';
  action?: { label: string; onClick: () => void };
}

export function createdToast(t: T, kind: 'gig' | 'other', open?: () => void): CreatedToast {
  const message = kind === 'gig' ? t('Gig created') : t('Event created!');
  return open ? { message, type: 'success', action: { label: t('OPEN'), onClick: open } } : { message, type: 'success' };
}

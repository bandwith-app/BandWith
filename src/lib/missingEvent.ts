import type { TranslateVars } from '@/lib/i18n';

/**
 * Why the server gave no row for an event:
 * 'cancelled' and 'deleted' only when a notice of mine says so; 'quote' it isn't confirmed (178: only its
 * band's admins read it); 'unknown' otherwise: never that an admin deleted it.
 */
export type MissingWhy = 'cancelled' | 'quote' | 'deleted' | 'unknown';

/** `hidden`: bw_event_quote_hidden's answer (null: none). It says true or false, nothing of the quote. */
export const missingWhy = (o: { cancelled: boolean; deleted: boolean; hidden: boolean | null }): MissingWhy =>
  o.deleted ? 'deleted' : o.cancelled ? 'cancelled' : o.hidden ? 'quote' : 'unknown';

export interface MissingEvent {
  why: MissingWhy;
  rehearsal: boolean;
  /** “Harbor Lights”, or "This gig". */
  name: string;
  /** "Sat, Nov 28", when a notice has it. */
  day: string | null;
}

/** The words for it: that an admin deleted it only when that is known. */
export function missingEventWords({ why, rehearsal, name, day }: MissingEvent, t: (source: string, vars?: TranslateVars) => string): { title: string; message: string } {
  if (why === 'cancelled') {
    return {
      title: rehearsal ? t('Rehearsal canceled') : t('Gig canceled'),
      message: day
        ? t("{name} on {day} was canceled by an admin, so it's no longer on the calendar. Nothing else to do.", { name, day })
        : t("{name} was canceled by an admin, so it's no longer on the calendar. Nothing else to do.", { name }),
    };
  }
  if (why === 'deleted') {
    return {
      title: rehearsal ? t('Rehearsal removed') : t('Event removed'),
      message: day
        ? t("{name} on {day} was deleted by an admin, so it's no longer on the calendar. Nothing else to do.", { name, day })
        : t("{name} was deleted by an admin, so it's no longer on the calendar. Nothing else to do.", { name }),
    };
  }
  if (why === 'quote') {
    return {
      title: t('Not confirmed yet'),
      message: day
        ? t("{name} on {day} isn't confirmed. If an admin confirms it, it comes back to your calendar by itself.", { name, day })
        : t("{name} isn't confirmed. If an admin confirms it, it comes back to your calendar by itself.", { name }),
    };
  }
  return { title: t('Not on your calendar'), message: t("{name} isn't on your calendar now. Ask an admin if you expected it.", { name }) };
}

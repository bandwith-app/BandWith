import type { Lang } from '../src/langs';
import SLOTS from './slots.json';

/**
 * An app label keeps its {placeholder}: "Actions for {name}". A reader sees the
 * word for what goes there, in their language, or an example number ("3 of 5
 * packed"), and never the braces. The
 * handbook reads the same slots.json (docs/handbook/slots.py). A new
 * placeholder needs its word here: academy/seo/slots.test.ts looks.
 */
export const slotWord = (name: string, lang: Lang): string => (SLOTS as Record<string, Partial<Record<Lang, string>>>)[name]?.[lang] ?? name;

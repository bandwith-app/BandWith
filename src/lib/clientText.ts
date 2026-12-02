/**
 * Text that reaches a client or a venue (quote PDF, the quote page, contract,
 * invoice, receipt, rider): what the band wrote, never the app's own words.
 *
 * Partner feedback 12-02 (#5): a quote line read "1pc band · Includes 2 sets
 * … · admin". The quote wizard filled a musician's instrument with their
 * band role (band_members.role, 'admin' / 'member') when no instrument was
 * set, and the PDF printed it. The wizard no longer does that, and every
 * client document passes free text through here, so quotes already saved
 * with a role as instrument print clean too.
 */
import { translate, type Locale } from '@/lib/i18n';

/**
 * Words the app uses for people's roles and placeholders, never something a
 * band plays: band_members.role values, the wizard's old 'Member' fallback,
 * and the like (any case).
 */
const SYSTEM_WORDS = new Set([
  'admin',
  'administrator',
  'owner',
  'member',
  'members',
  'band member',
  'manager',
  'deputy',
  'sub',
  'guest',
  'viewer',
  'editor',
  'user',
  'null',
  'undefined',
  'tbd',
  'n/a',
]);

/** True when `value` is an app role or placeholder rather than the band's own words. */
export const isSystemLabel = (value: unknown): boolean => {
  if (typeof value !== 'string') return true;
  const s = value.trim().toLowerCase();
  return !s || SYSTEM_WORDS.has(s);
};

/**
 * A musician's instrument as a client may read it, or '' when it is empty
 * or an app role. "Guitar · admin" keeps "Guitar".
 */
export const clientInstrument = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  const parts = value
    .split(/\s*[·•|]\s*/)
    .map((p) => p.trim())
    .filter((p) => p && !isSystemLabel(p));
  return parts.join(' · ');
};

/** The distinct instruments of a lineup for a client document, in order. */
export const clientInstruments = (musicians: readonly { instrument?: unknown }[] | null | undefined): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of musicians || []) {
    const v = clientInstrument(m?.instrument);
    const k = v.toLowerCase();
    if (v && !seen.has(k)) {
      seen.add(k);
      out.push(v);
    }
  }
  return out;
};

/**
 * The size of the lineup in words: "Solo", "Duo", "Trio", then
 * "5-piece band" (never "1pc band" or "1 musicians").
 */
export const lineupName = (count: number, lang: Locale): string => {
  const n = Math.max(1, Math.round(Number(count) || 1));
  if (n === 1) return translate(lang, 'Solo');
  if (n === 2) return translate(lang, 'Duo');
  if (n === 3) return translate(lang, 'Trio');
  return translate(lang, '{count}-piece band', { count: n });
};

/** "1 musician" / "4 musicians". */
export const musiciansCount = (count: number, lang: Locale): string => {
  const n = Math.max(1, Math.round(Number(count) || 1));
  return n === 1 ? translate(lang, '{count} musician', { count: n }) : translate(lang, '{count} musicians', { count: n });
};

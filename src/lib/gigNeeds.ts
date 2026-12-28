/**
 * Whether a new gig asks for a rider and a contract (events.not_needed, 307).
 * It goes by the kind of gig: a wedding, a corporate event and a festival ask
 * for both, any other gig for neither. What the band changes is remembered for
 * that kind (bands.gig_not_needed, 364) and on this device. A gig made any other
 * way (a quote, an older app) starts with nobody's choice, so everything is asked.
 *
 * Read and written on its own: before 364 the choice stays on this device.
 */
import { supabase } from '@/lib/supabase';
import { notNeededOf, type ReadinessKey } from '@/lib/readiness';

/** What the gig form asks about. The setlist and its lyrics are about one gig: left out on its own page. */
export const FORM_NEEDS: readonly ReadinessKey[] = ['rider', 'contract'];
const ASKED_KINDS = new Set(['wedding', 'corporate', 'festival']);
const formKeys = (v: unknown): ReadinessKey[] => notNeededOf(v).filter((k) => FORM_NEEDS.includes(k));

type Kinds = Record<string, ReadinessKey[]>;
/** `unsent`: kinds changed here and not saved for the band yet. */
interface Kept { kinds: Kinds; unsent: string[] }

const key = (bandId: string) => `bw_gig_needs_${bandId}`;
const kindOf = (kind: string | null | undefined) => (kind || 'gig').toLowerCase();
const kindsOf = (v: unknown): Kinds =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, k]) => Array.isArray(k)).map(([n, k]) => [n, formKeys(k)])) : {};

function kept(bandId: string): Kept {
  try {
    const v = JSON.parse(localStorage.getItem(key(bandId)) || '{}');
    return { kinds: kindsOf(v?.kinds), unsent: Array.isArray(v?.unsent) ? v.unsent.map(String) : [] };
  } catch {
    return { kinds: {}, unsent: [] };
  }
}
function keep(bandId: string, v: Kept): void {
  try {
    localStorage.setItem(key(bandId), JSON.stringify(v));
  } catch {
    /* storage full or off: read from the server next time */
  }
}

/** What a new gig of this kind goes without, as known on this device. */
export function knownNotNeeded(bandId: string | null | undefined, kind: string | null | undefined): ReadinessKey[] {
  const k = kindOf(kind);
  return (bandId && kept(bandId).kinds[k]) || (ASKED_KINDS.has(k) ? [] : [...FORM_NEEDS]);
}

/** The band's choices read again, and the ones made here with no signal sent. False when they can't be read. */
export async function syncGigNeeds(bandId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase.from('bands').select('gig_not_needed').eq('id', bandId).maybeSingle();
    if (error || !data) return false;
    const { kinds: here, unsent } = kept(bandId);
    const kinds = { ...kindsOf((data as { gig_not_needed?: unknown }).gig_not_needed), ...Object.fromEntries(unsent.filter((k) => here[k]).map((k) => [k, here[k]])) };
    keep(bandId, { kinds, unsent });
    if (unsent.length === 0) return true;
    const { error: failed } = await supabase.from('bands').update({ gig_not_needed: kinds }).eq('id', bandId);
    // A kind changed again meanwhile is still to be sent.
    const now = kept(bandId);
    if (!failed) keep(bandId, { ...now, unsent: now.unsent.filter((k) => String(now.kinds[k]) !== String(kinds[k])) });
    return true;
  } catch {
    return false;
  }
}

/** The next gig of this kind starts the same way. Nothing is written when it already does. */
export function rememberNotNeeded(bandId: string | null | undefined, kind: string | null | undefined, keys: unknown): void {
  if (!bandId) return;
  const k = kindOf(kind);
  const next = formKeys(keys);
  if (String(next) === String(knownNotNeeded(bandId, k))) return;
  const was = kept(bandId);
  keep(bandId, { kinds: { ...was.kinds, [k]: next }, unsent: [...was.unsent.filter((x) => x !== k), k] });
  void syncGigNeeds(bandId);
}

/**
 * The kind of a gig was changed on its page: what the new kind needs is asked
 * from now on. Null when nothing changes: nobody chose, or somebody chose by hand.
 */
export function neededByNewKind(bandId: string | null | undefined, from: string | null | undefined, to: string, now: unknown): ReadinessKey[] | null {
  if (!Array.isArray(now) || kindOf(from) === kindOf(to)) return null;
  const left = notNeededOf(now);
  if (String(formKeys(now)) !== String(knownNotNeeded(bandId, from))) return null;
  const out = knownNotNeeded(bandId, to);
  const next = left.filter((k) => !FORM_NEEDS.includes(k) || out.includes(k));
  return next.length < left.length ? next : null;
}

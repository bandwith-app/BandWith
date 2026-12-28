/**
 * Whether a new gig asks for a rider and a contract (events.not_needed, 307).
 * It goes by the kind of gig: a wedding, a corporate event and a festival ask
 * for both, a private party for the contract, any other gig for neither. What the band changes is remembered for
 * that kind (bands.gig_not_needed, 364) and on this device. A gig made any other
 * way (a quote, an older app) starts with nobody's choice, so everything is asked.
 *
 * Read and written on its own: before 364 the choice stays on this device.
 */
import { supabase } from '@/lib/supabase';
import { notNeededOf, type ReadinessKey } from '@/lib/readiness';

/** What the gig form asks about. The setlist and its lyrics are about one gig: left out on its own page. */
export const FORM_NEEDS: readonly ReadinessKey[] = ['rider', 'contract'];
/** What a new gig asks for until the band changes it. A private party pays, so there is a contract; no rider. */
const ASKED: Record<string, readonly ReadinessKey[]> = { wedding: ['rider', 'contract'], corporate: ['rider', 'contract'], festival: ['rider', 'contract'], private: ['contract'] };
const formKeys = (v: unknown): ReadinessKey[] => notNeededOf(v).filter((k) => FORM_NEEDS.includes(k));

type Kinds = Record<string, ReadinessKey[]>;
/** Needed or not, for the ones somebody changed. */
type Taps = Partial<Record<ReadinessKey, boolean>>;
/** `kinds`: the band's, as last read. `unsent`: what was changed here and isn't saved for the band yet. */
interface Kept { kinds: Kinds; unsent: Record<string, Taps> }

const key = (bandId: string) => `bw_gig_needs_${bandId}`;
const kindOf = (kind: string | null | undefined) => (kind || 'gig').toLowerCase();
const startOf = (k: string) => FORM_NEEDS.filter((n) => !(ASKED[k] ?? []).includes(n));
const kindsOf = (v: unknown): Kinds =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, k]) => Array.isArray(k)).map(([n, k]) => [n, formKeys(k)])) : {};
/** The list with the taps made on it: only what was tapped moves. */
const tapped = (list: readonly ReadinessKey[], taps: Taps = {}): ReadinessKey[] => FORM_NEEDS.filter((n) => (taps[n] === undefined ? list.includes(n) : !taps[n]));

function kept(bandId: string): Kept {
  try {
    const v = JSON.parse(localStorage.getItem(key(bandId)) || '{}');
    return { kinds: kindsOf(v?.kinds), unsent: v?.unsent && typeof v.unsent === 'object' ? v.unsent : {} };
  } catch {
    return { kinds: {}, unsent: {} };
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
  if (!bandId) return startOf(k);
  const { kinds, unsent } = kept(bandId);
  return tapped(kinds[k] ?? startOf(k), unsent[k]);
}

/** The band's choices read again, and the ones made here with no signal sent. False when they can't be read. */
export async function syncGigNeeds(bandId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase.from('bands').select('gig_not_needed').eq('id', bandId).maybeSingle();
    if (error || !data) return false;
    const { unsent } = kept(bandId);
    const read = kindsOf((data as { gig_not_needed?: unknown }).gig_not_needed);
    keep(bandId, { kinds: read, unsent });
    if (Object.keys(unsent).length === 0) return true;
    // On the band's own list of now, so another admin's choice stays.
    const kinds = { ...read, ...Object.fromEntries(Object.entries(unsent).map(([k, taps]) => [k, tapped(read[k] ?? startOf(k), taps)])) };
    const { error: failed } = await supabase.from('bands').update({ gig_not_needed: kinds }).eq('id', bandId);
    // A kind changed again meanwhile is still to be sent.
    const now = kept(bandId);
    if (!failed) keep(bandId, { kinds, unsent: Object.fromEntries(Object.entries(now.unsent).filter(([k, taps]) => JSON.stringify(taps) !== JSON.stringify(unsent[k]))) });
    return true;
  } catch {
    return false;
  }
}

/** The next gig of this kind starts the same way. False when it already does: nothing is written. */
export function rememberNotNeeded(bandId: string | null | undefined, kind: string | null | undefined, keys: unknown): boolean {
  if (!bandId) return false;
  const k = kindOf(kind);
  const was = knownNotNeeded(bandId, k);
  const next = formKeys(keys);
  const changed = FORM_NEEDS.filter((n) => was.includes(n) !== next.includes(n));
  if (changed.length === 0) return false;
  const here = kept(bandId);
  keep(bandId, { ...here, unsent: { ...here.unsent, [k]: { ...here.unsent[k], ...Object.fromEntries(changed.map((n) => [n, !next.includes(n)])) } } });
  void syncGigNeeds(bandId);
  return true;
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

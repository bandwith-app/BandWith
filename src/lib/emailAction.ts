/**
 * Buttons in the quiet band reminder email (migration 230,
 * supabase/functions/_shared/band-nudge.ts) open the app on a step:
 * `/?go=invite|gig|setlist&band=<band id>`.
 *
 * App.tsx reads the link on load and keeps the step here (it survives a
 * sign-in, a sign-up or a reload); AuthenticatedApp takes it once the bands
 * are loaded and opens the screen in that band, asking to switch first when
 * another band is active. Only these three steps exist: anything else in
 * `go` is ignored.
 */

export type EmailActionStep = 'invite' | 'gig' | 'setlist';
export interface EmailAction {
  step: EmailActionStep;
  bandId: string | null;
}

/** Taken off the address bar once read, so a refresh doesn't run the step again. */
export const EMAIL_ACTION_PARAMS = ['go', 'band'];

const KEY = 'bw_pending_email_action';
const MAX_AGE_MS = 24 * 3600_000;
const STEPS: readonly EmailActionStep[] = ['invite', 'gig', 'setlist'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function emailActionFromUrl(href: string): EmailAction | null {
  try {
    const p = new URL(href).searchParams;
    const step = (p.get('go') ?? '').trim().toLowerCase() as EmailActionStep;
    if (!STEPS.includes(step)) return null;
    const band = (p.get('band') ?? '').trim().toLowerCase();
    return { step, bandId: UUID_RE.test(band) ? band : null };
  } catch {
    return null;
  }
}

let memory: { action: EmailAction; at: number } | null = null;

export function savePendingEmailAction(action: EmailAction, now = Date.now()): void {
  memory = { action, at: now };
  try {
    localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    /* private mode: the step still runs in this session */
  }
}

/** The waiting step, removed as it is read; null when none or older than a day. */
export function takePendingEmailAction(now = Date.now()): EmailAction | null {
  let saved = memory;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) saved = JSON.parse(raw);
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  memory = null;
  if (!saved || typeof saved.at !== 'number' || now - saved.at > MAX_AGE_MS) return null;
  const { step, bandId } = saved.action ?? ({} as EmailAction);
  if (!STEPS.includes(step)) return null;
  return { step, bandId: typeof bandId === 'string' && UUID_RE.test(bandId) ? bandId : null };
}

/** The `push-navigate` screen that opens a step (AuthenticatedApp). */
export function emailActionScreen(step: EmailActionStep): 'bandMembers' | 'newGig' | 'repertoire' {
  return step === 'invite' ? 'bandMembers' : step === 'gig' ? 'newGig' : 'repertoire';
}

/**
 * UX audit 12-15 · E-17: "Enable Face ID?" comes AFTER a password sign-in
 * that worked, never before the password is checked. Sign in leaves a note
 * for this tab; the signed-in app reads it once and asks (QuickSignInOffer).
 */
const KEY = 'bw_quick_signin_offer';

export type QuickSignInOfferNote = {
  email: string;
  /** Quick sign-in already signs in another account on this device. */
  replacing?: string;
};

export function leaveQuickSignInOffer(note: QuickSignInOfferNote) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(note));
  } catch {
    /* storage blocked: not offered this time */
  }
}

/** The note, once: reading it removes it. */
export function takeQuickSignInOffer(): QuickSignInOfferNote | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    return v && typeof v.email === 'string' && v.email ? { email: v.email, replacing: typeof v.replacing === 'string' ? v.replacing : undefined } : null;
  } catch {
    return null;
  }
}

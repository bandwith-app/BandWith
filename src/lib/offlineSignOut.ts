/**
 * Signing out with no internet (owner, 12-11): the sign-out empties this
 * phone, and getting back in (password, Google, Apple, Face ID quick sign-in)
 * needs the network. So it asks first: "Stay signed in" / "Sign out anyway".
 * The sheet that asks registers itself here (OfflineSignOutSheet); AuthContext
 * asks before every sign-out. No sheet mounted, or online: no question.
 */
type Gate = () => Promise<boolean>;

let gate: Gate | null = null;

/** The sheet that asks; returns its unregister. */
export function setOfflineSignOutGate(next: Gate): () => void {
  gate = next;
  return () => {
    if (gate === next) gate = null;
  };
}

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

/** true: go on signing out (online, or the person chose to). */
export async function askOfflineSignOut(): Promise<boolean> {
  if (!gate || !isOffline()) return true;
  return gate();
}

/**
 * Signing out with no internet (owner, 12-11): the sign-out empties this
 * phone, and getting back in (password, Google, Apple, Face ID quick sign-in)
 * needs the network. So it asks first: "Stay signed in" / "Sign out anyway".
 * The sheet that asks registers itself here (OfflineSignOutSheet); AuthContext
 * asks before every sign-out. No sheet mounted, or online: no question.
 */
import { getIsNetworkOnline, probeServer } from './offline/networkState';

type Gate = () => Promise<boolean>;

let gate: Gate | null = null;

/** The sheet that asks; returns its unregister. */
export function setOfflineSignOutGate(next: Gate): () => void {
  gate = next;
  return () => {
    if (gate === next) gate = null;
  };
}

/**
 * No internet: the device says so, the app already knows (a request that
 * hung, A4), or the server doesn't answer now (Wi-Fi with no internet, where
 * the device still says online: Codex review 12-13 A17). The last one is one
 * small request with a 5 s deadline, asked only when the rest says online.
 */
async function isOffline(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (!getIsNetworkOnline()) return true;
  return !(await probeServer());
}

/** true: go on signing out (online, or the person chose to). */
export async function askOfflineSignOut(): Promise<boolean> {
  if (!gate || !(await isOffline())) return true;
  return gate();
}

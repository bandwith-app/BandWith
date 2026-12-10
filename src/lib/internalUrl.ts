/**
 * Addresses Capacitor serves to the app itself ("/_capacitor_…"). No link
 * ever points there, so one that does is neither saved nor opened
 * (GHSA-rvm3-566m-v7fv; the native side is fixed by the Capacitor version).
 */
export const isInternalAppUrl = (input: string): boolean => {
  let path: string;
  try {
    path = new URL(input, 'https://localhost').pathname;
  } catch {
    return false;
  }
  try {
    path = decodeURIComponent(path);
  } catch {
    /* a stray "%": compare it as written */
  }
  return /^\/+_capacitor_/i.test(path);
};

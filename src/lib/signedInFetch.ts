/**
 * A request from somebody signed in never goes out as nobody's.
 *
 * With a weak signal the hourly token can't always be renewed in time (authRefresh.ts). The sign-in library then
 * sends the request with the app's public key instead, and the server answers "not allowed": a change that was
 * waiting for the signal read it as a refusal for good, and a chat locked (seen on one phone for 25 s, Dec 30).
 * Here such a request asks for the token once more, and with none it ends as any other with no signal: what is on
 * the screen stays, and what waits goes later. With no session on the device (signed out, the sign-in pages)
 * nothing changes.
 */
export const NOT_SIGNED_IN_YET = 'Failed to fetch (the sign-in is being renewed)';

const OURS = /\/(rest|storage|functions)\/v1\//;
const urlOf = (input: RequestInfo | URL): string => (typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);

export const signedInFetch =
  (inner: typeof fetch, o: { publicKey: string; hasSession: () => Promise<boolean>; token: () => Promise<string | null> }): typeof fetch =>
  async (input, init) => {
    if (!OURS.test(urlOf(input))) return inner(input, init);
    const headers = new Headers(init?.headers);
    if (headers.get('Authorization') !== `Bearer ${o.publicKey}` || !(await o.hasSession())) return inner(input, init);
    const token = await o.token();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
      return inner(input, { ...init, headers });
    }
    // The session ended meanwhile: as signed out.
    if (!(await o.hasSession())) return inner(input, init);
    throw new TypeError(NOT_SIGNED_IN_YET);
  };

// Sign in with Apple, at account deletion (App Store guideline 5.1.1(v)):
// the code Apple's sheet just gave is exchanged for a token, and the token is
// revoked, so BandWith leaves the person's Apple Account too. No Apple token
// is ever stored. No Deno here, so vitest runs it with Apple mocked.
// https://developer.apple.com/documentation/signinwithapplerestapi/revoke-tokens

/**
 * Who asked Apple for the code: the iPhone and iPad app's bundle ID. The web
 * signs in with another client (the Services ID) and sends no code.
 */
export const APPLE_APP_ID = 'app.bandwith.mobile';
const APPLE = 'https://appleid.apple.com';
/** Per request: the deletion never waits long for Apple. */
const TIMEOUT_MS = 5000;

export interface AppleKey {
  teamId: string;
  keyId: string;
  /** The .p8 file's text. */
  privateKey: string;
}

/** Null when a secret is missing: the deletion goes on without Apple. */
export function appleKeyFrom(env: (name: string) => string | undefined): AppleKey | null {
  // The team is the one the app's pushes are signed for.
  const teamId = env('APNS_TEAM_ID')?.trim();
  const keyId = env('APPLE_SIGNIN_KEY_ID')?.trim();
  const privateKey = env('APPLE_SIGNIN_PRIVATE_KEY')?.trim();
  return teamId && keyId && privateKey ? { teamId, keyId, privateKey } : null;
}

type Identity = { provider?: string; id?: string; identity_data?: { sub?: unknown } | null };

/** The account's Apple user ID, or null when it never signed in with Apple. */
export function appleSubject(identities: Identity[] | null | undefined): string | null {
  const apple = identities?.find((i) => i.provider === 'apple');
  const sub = apple?.identity_data?.sub ?? apple?.id;
  return typeof sub === 'string' && sub ? sub : null;
}

/**
 * delete-account's step: how it went, for the app to tell the person; nothing
 * (as before) without a code (web, Android, older apps) or without the secrets.
 */
export async function revokeAtDeletion(
  { code, env, identities, fetcher }: {
    code: unknown;
    env: (name: string) => string | undefined;
    /** The account's sign-ins, read only when there is something to revoke. */
    identities: () => PromiseLike<Identity[] | null | undefined>;
    fetcher?: typeof fetch;
  },
): Promise<{ apple?: 'revoked' | 'not_revoked' }> {
  const key = appleKeyFrom(env);
  if (!key || typeof code !== 'string' || !code || code.length > 2000) return {};
  let subject: string | null = null;
  try {
    subject = appleSubject(await identities());
  } catch {
    // Not known whose it is: nothing is revoked, and the log says so.
  }
  return { apple: await revokeAppleLink({ code, subject, key, fetcher }) };
}

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const utf8 = (text: string) => new TextEncoder().encode(text);

async function clientSecret(key: AppleKey): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const unsigned = [
    { alg: 'ES256', kid: key.keyId },
    { iss: key.teamId, iat: now, exp: now + 300, aud: APPLE, sub: APPLE_APP_ID },
  ].map((part) => b64url(utf8(JSON.stringify(part)))).join('.');
  // However the dashboard kept it: real line breaks, \n written out, one line, in quotes.
  const der = atob(key.privateKey.replace(/\\[rn]/g, '').replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/[^A-Za-z0-9+/=]/g, ''));
  const signer = await crypto.subtle.importKey(
    'pkcs8',
    Uint8Array.from(der, (c) => c.charCodeAt(0)),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signer, utf8(unsigned));
  return `${unsigned}.${b64url(new Uint8Array(signature))}`;
}

/** Whose token it is. It comes straight from Apple, so it is only read. */
function subjectOf(idToken: unknown): string | null {
  try {
    const part = String(idToken).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const sub = (JSON.parse(atob(part)) as { sub?: unknown }).sub;
    return typeof sub === 'string' && sub ? sub : null;
  } catch {
    return null;
  }
}

const APPLE_ERRORS = ['invalid_request', 'invalid_client', 'invalid_grant', 'unauthorized_client', 'unsupported_grant_type', 'invalid_scope'];

/**
 * Never throws and never blocks the deletion: 'not_revoked' means the person
 * removes BandWith themselves (the app tells them where). The log says which
 * step failed and Apple's error code, never who, nor anything they sent.
 */
export async function revokeAppleLink(
  { code, subject, key, fetcher = fetch }: { code: string; subject: string | null; key: AppleKey; fetcher?: typeof fetch },
): Promise<'revoked' | 'not_revoked'> {
  let step = 'key';
  const failed = (why: string) => {
    console.warn(`delete-account: Apple not revoked (${step}: ${why})`);
    return 'not_revoked' as const;
  };
  const post = async (path: string, form: Record<string, string>) => {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
    try {
      const res = await fetcher(`${APPLE}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(form).toString(),
        signal: stop.signal,
      });
      const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      return { ok: res.ok, body, why: `${res.status} ${APPLE_ERRORS.find((e) => e === body?.error) ?? ''}`.trim() };
    } finally {
      clearTimeout(timer);
    }
  };
  try {
    const client = { client_id: APPLE_APP_ID, client_secret: await clientSecret(key) };
    step = 'exchange';
    const exchange = await post('/auth/token', { ...client, code, grant_type: 'authorization_code' });
    if (!exchange.ok) return failed(exchange.why);
    const { refresh_token: refresh, access_token: access, id_token: idToken } = exchange.body ?? {};
    const token = refresh || access;
    if (typeof token !== 'string') return failed('no token');
    // Another person's Apple Account on this device: theirs stays as it is.
    if (!subject || subjectOf(idToken) !== subject) return failed('another Apple Account');
    step = 'revoke';
    const revoke = await post('/auth/revoke', { ...client, token, token_type_hint: refresh ? 'refresh_token' : 'access_token' });
    return revoke.ok ? 'revoked' : failed(revoke.why);
  } catch {
    return failed(step === 'key' ? 'unreadable' : 'no answer');
  }
}

/**
 * Where the Supabase client connects, and where it keeps the session.
 *
 * The web app talks to the project's custom domain (VITE_SUPABASE_WEB_URL,
 * https://auth.bandwith.fun), so Google's account chooser names BandWith's
 * own domain instead of the raw `<ref>.supabase.co` host. Both addresses
 * serve the same project. Native apps keep VITE_SUPABASE_URL (the project
 * host) until they get native Google sign-in.
 */
export function supabaseClientUrl(opts: {
  projectUrl: string | undefined;
  webUrl: string | undefined;
  native: boolean;
}): string | undefined {
  const web = opts.webUrl?.trim();
  if (!opts.native && web) return web;
  return opts.projectUrl;
}

/**
 * The session's storage key, always taken from the project host.
 * supabase-js derives it from the client URL (`sb-<first label>-auth-token`),
 * so a client on auth.bandwith.fun would look for `sb-auth-auth-token` and
 * every signed-in web user would be signed out by the switch.
 */
export function authStorageKey(projectUrl: string | undefined): string | undefined {
  if (!projectUrl) return undefined;
  try {
    const ref = new URL(projectUrl).hostname.split('.')[0];
    return ref ? `sb-${ref}-auth-token` : undefined;
  } catch {
    return undefined;
  }
}

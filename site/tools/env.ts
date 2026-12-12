/**
 * The two public settings the site needs at build time: the Supabase URL and
 * the publishable key. With them the pages read the store switches
 * (bw_store_banner: the store banner, the Get page's Apple door); without them
 * a production build still works but never asks, so the App Store door would
 * stay "on its way" after the app is out. A build without them is refused.
 *
 * Both are public by design (the key ships in the bundle and grants only what
 * Row Level Security allows). A secret key must never get here: it is refused
 * too, before it can be written into a script anyone can read.
 */
export type PublicEnv = { VITE_SUPABASE_URL?: string; VITE_SUPABASE_PUBLISHABLE_KEY?: string };

/** The role inside a legacy JWT key ("anon" is public, "service_role" is not); null when it is not a JWT. */
function jwtRole(key: string): string | null {
  const part = key.split('.')[1];
  if (!part || key.split('.').length !== 3) return null;
  try {
    const json = Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    return String((JSON.parse(json) as { role?: unknown }).role ?? '');
  } catch { return null; }
}

/** What is wrong with the public settings; an empty list when the build may go on. */
export function publicEnvProblems(env: PublicEnv): string[] {
  const out: string[] = [];
  const url = (env.VITE_SUPABASE_URL ?? '').trim();
  const key = (env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();
  if (!url) out.push('VITE_SUPABASE_URL is missing');
  else if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)) out.push('VITE_SUPABASE_URL is not a https://<project>.supabase.co address');
  if (!key) out.push('VITE_SUPABASE_PUBLISHABLE_KEY is missing');
  else {
    const role = jwtRole(key);
    const secret = /^sb_secret_/.test(key) || (role != null && role !== 'anon');
    if (secret) out.push('VITE_SUPABASE_PUBLISHABLE_KEY holds a secret key: only the publishable key (sb_publishable_…) may be built into the site');
    else if (!/^sb_publishable_/.test(key) && role !== 'anon') out.push('VITE_SUPABASE_PUBLISHABLE_KEY is not a publishable key (sb_publishable_…)');
  }
  return out;
}

export const publicEnvError = (problems: string[]) =>
  `The site cannot be built without its public Supabase settings:\n  - ${problems.join('\n  - ')}\n` +
  'They come from .env.production at the repository root (tracked, public values) or from the host\'s own variables.';

/**
 * Imported first by main.tsx: its imports run before every other module's, so
 * the list is off the address before the Supabase client, analytics or crash
 * reports can read it (see siteSetlist.ts).
 */
import { captureSiteSetlist, waitingSiteSetlist } from './siteSetlist';

if (typeof window !== 'undefined') {
  captureSiteSetlist();
  // Reading it drops one that has expired.
  waitingSiteSetlist();
  // The app already open on the same address: only the part after # changes.
  window.addEventListener('hashchange', () => captureSiteSetlist());
}

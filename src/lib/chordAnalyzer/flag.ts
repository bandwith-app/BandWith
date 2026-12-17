/**
 * The chord analyzer prototype (12-15) is a local developer option, not an
 * app flag: app_flags can turn features on when it fails, and this one must
 * stay off for everyone until the owner says so. A production build never
 * shows it; a development build shows it after
 *   localStorage.setItem('bw-dev-chord-analyzer', '1')
 */
export const CHORD_ANALYZER_KEY = 'bw-dev-chord-analyzer';

export function chordAnalyzerOn(): boolean {
  if (!import.meta.env.DEV) return false;
  try {
    return localStorage.getItem(CHORD_ANALYZER_KEY) === '1';
  } catch {
    return false;
  }
}

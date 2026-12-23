/**
 * "Find lyrics": a web search for the song (title + artist), opened in the
 * in-app browser on a phone and in a new tab on a computer (openLink.ts).
 *
 * The app stops there: it never reads the results, never opens a lyrics site
 * by name and never fetches words. The person finds them, copies them and
 * brings them in with Paste lyrics (songImport.ts, Terms §4).
 */
export function lyricsSearchUrl(title: string, artist?: string | null): string {
  const q = [title, artist, 'lyrics'].map((s) => (s || '').trim()).filter(Boolean).join(' ');
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}

/**
 * Recordings from links (12-20 feedback, cases 49 and 50): a share link of
 * Dropbox, Google Drive or OneDrive plays like an uploaded file (the lyrics
 * follow it); a YouTube video plays in YouTube's own small player, visible
 * next to the lyrics (its terms don't allow the sound alone); a Spotify
 * track plays in Spotify's player (no lyrics follow: its time isn't ours to
 * read). Pure: no React, no network.
 */

export type RecordingSource = 'file' | 'link' | 'youtube' | 'spotify';

/** Add a recording: the ways, in order, with what each does in Practice (labels in English: t() them). */
export const RECORDING_SOURCES: readonly { key: RecordingSource; label: string; hint?: string }[] = [
  { key: 'file', label: 'Upload a file' },
  { key: 'link', label: 'Dropbox or Drive link', hint: 'Follows the lyrics' },
  { key: 'youtube', label: 'YouTube', hint: 'Video stays visible' },
  { key: 'spotify', label: 'Spotify', hint: 'Its own player' },
];

const hostOf = (url: string): string | null => {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
};

/** Google Drive's file id in a share or download link ("…/file/d/<id>/view", "open?id=<id>", "uc?id=<id>"). */
export const googleDriveFileId = (url: string): string | null => {
  try {
    const u = new URL(url);
    if (!/(^|\.)drive\.google\.com$|(^|\.)docs\.google\.com$|drive\.usercontent\.google\.com$/.test(u.hostname)) return null;
    const m = u.pathname.match(/\/file\/d\/([\w-]{10,})/);
    return m?.[1] || u.searchParams.get('id');
  } catch {
    return null;
  }
};

const base64Url = (s: string): string => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/=+$/, '').replace(/\//g, '_').replace(/\+/g, '-');
};

/**
 * The address that gives the file itself for a share link: Dropbox with
 * dl=1, Drive through its download address, OneDrive through its shares
 * API. Any other link is returned as it is.
 */
export function directAudioUrl(url: string): string {
  const host = hostOf(url);
  if (!host) return url;
  const drive = googleDriveFileId(url);
  if (drive) return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(drive)}&export=download`;
  if (host === 'dropbox.com' || host === 'www.dropbox.com') {
    const u = new URL(url);
    u.searchParams.delete('raw');
    u.searchParams.set('dl', '1');
    return u.toString();
  }
  if (host === '1drv.ms' || host === 'onedrive.live.com') return `https://api.onedrive.com/v1.0/shares/u!${base64Url(url)}/root/content`;
  return url;
}

/** A YouTube video's id from any of its links (watch, youtu.be, shorts, embed, live); null for anything else. */
export function youTubeId(url: string | null | undefined): string | null {
  const v = (url || '').trim();
  const host = hostOf(v);
  if (!host) return null;
  const ID = /^[\w-]{11}$/;
  if (host === 'youtu.be') {
    const id = new URL(v).pathname.slice(1).split('/')[0];
    return ID.test(id) ? id : null;
  }
  if (!/(^|\.)youtube(-nocookie)?\.com$/.test(host)) return null;
  const u = new URL(v);
  const q = u.searchParams.get('v');
  if (q && ID.test(q)) return q;
  const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/);
  return m ? m[1] : null;
}

/** The page address YouTube gets as the embedding site when the app's own is not a web one (capacitor://localhost). */
export const APP_WEB_ORIGIN = 'https://app.bandwith.fun';

/**
 * YouTube's privacy-enhanced player for the video (no cookies until it plays).
 * In the iPhone and iPad app the page's origin is capacitor://localhost, which
 * YouTube refuses to embed in ("Error 153"): `pageOrigin` not being http(s),
 * the app's web address is given as origin and widget_referrer.
 */
export function youTubeEmbedUrl(url: string | null | undefined, pageOrigin?: string): string | null {
  const id = youTubeId(url);
  if (!id) return null;
  const base = `https://www.youtube-nocookie.com/embed/${id}?playsinline=1&rel=0`;
  if (!pageOrigin || /^https?:\/\//.test(pageOrigin)) return base;
  return `${base}&origin=${encodeURIComponent(APP_WEB_ORIGIN)}&widget_referrer=${encodeURIComponent(APP_WEB_ORIGIN)}`;
}

/** The video in YouTube itself (the fallback when the small player won't play it). */
export const youTubeWatchUrl = (url: string | null | undefined): string | null => {
  const id = youTubeId(url);
  return id ? `https://www.youtube.com/watch?v=${id}` : null;
};

/** Spotify's player for a track (songs.spotify_id, or a track link). */
export function spotifyEmbedUrl(idOrLink: string | null | undefined): string | null {
  const v = (idOrLink || '').trim();
  const id = /^[A-Za-z0-9]{10,40}$/.test(v) ? v : v.match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?track\/([A-Za-z0-9]{10,40})/)?.[1];
  return id ? `https://open.spotify.com/embed/track/${id}` : null;
}

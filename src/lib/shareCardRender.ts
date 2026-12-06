/**
 * Paints the share card of a gig on a real canvas, with the brand fonts.
 *
 * Geist (SIL OFL 1.1, src/styles/fonts/OFL.txt) is only used on the card, so
 * it is not part of the app's stylesheet: the two files are fetched from the
 * app's own bundle the first time a card is drawn. Nothing goes to a server.
 */
import geistLatin from '@/styles/fonts/geist-latin.woff2?url';
import geistLatinExt from '@/styles/fonts/geist-latin-ext.woff2?url';
import { WORDMARK_PATHS } from '@/app/components/bw/BrandMark';
import { SHARE_CARD_FONT, SHARE_CARD_SIZE, drawShareCard, type ShareCardData, type ShareCardFormat } from '@/lib/shareCard';

// The same subsets as Geist Mono (src/styles/geist-mono.css).
const LATIN =
  'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
const LATIN_EXT =
  'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF';

let fonts: Promise<void> | null = null;

/** Resolves once the card's fonts are ready; without them the card falls back to the system font. */
export function loadShareCardFonts(): Promise<void> {
  if (fonts) return fonts;
  fonts = (async () => {
    if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) return;
    const faces = [
      new FontFace(SHARE_CARD_FONT.sans, `url(${geistLatin}) format('woff2')`, { weight: '100 900', style: 'normal', unicodeRange: LATIN }),
      new FontFace(SHARE_CARD_FONT.sans, `url(${geistLatinExt}) format('woff2')`, { weight: '100 900', style: 'normal', unicodeRange: LATIN_EXT }),
    ];
    await Promise.all(faces.map(async (face) => document.fonts.add(await face.load())));
    // Geist Mono is in the stylesheet; a canvas does not wait for it by itself.
    await Promise.all([500, 600].map((w) => document.fonts.load(`${w} 26px "${SHARE_CARD_FONT.mono}"`)));
  })().catch(() => {
    fonts = null;
  });
  return fonts;
}

/** Draws the card on `canvas` at its full size (1080 px wide); CSS scales it down for a preview. */
export async function paintShareCard(canvas: HTMLCanvasElement, format: ShareCardFormat, data: ShareCardData): Promise<boolean> {
  await loadShareCardFonts();
  const { width, height } = SHARE_CARD_SIZE[format];
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  drawShareCard(ctx, format, data, WORDMARK_PATHS);
  return true;
}

/** The card as a PNG file. */
export async function renderShareCard(format: ShareCardFormat, data: ShareCardData): Promise<Blob> {
  const canvas = document.createElement('canvas');
  if (!(await paintShareCard(canvas, format, data))) throw new Error('This device cannot draw the card');
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('This device cannot draw the card'))), 'image/png'),
  );
}

/** A file name from the public title: "rooftop-session-feed.png". */
export const shareCardFileName = (title: string, format: ShareCardFormat) =>
  `${
    title
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'gig'
  }-${format}.png`;

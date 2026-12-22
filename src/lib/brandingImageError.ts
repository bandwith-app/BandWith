import { t } from '@/lib/i18n';
import { userMessage } from '@/lib/userError';

/**
 * Why a logo or signature picture was not taken (Dec 20 feedback 134), in
 * the app's words, for the line under its button ("Choose another").
 * normalizeBrandingImage (services/pricing.ts) throws "Unsupported image"
 * for a file it can't read and "Image too large" when even a small JPEG is
 * over the limit.
 */
export function brandingImageError(error: unknown, fallback: string): string {
  const msg = error instanceof Error ? error.message : '';
  if (msg === 'Unsupported image') return t('This picture can’t be opened. Choose a JPG or PNG.');
  if (msg === 'Image too large') return t('This picture is too large. Choose a smaller one.');
  return userMessage(error, fallback);
}

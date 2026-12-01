import { describe, expect, it } from 'vitest';
import { brandTheme, contrastRatio, normalizeBrandColor, quoteBrandOf, safeBrandLogo } from '../quoteBrand';

/**
 * The client's quote and invoice wear the band's colour when it sets one
 * (BandWith ink + lime otherwise). Whatever colour the band picks, the
 * words on the ticket stay readable: the text colour is picked by contrast.
 */
describe('brandTheme', () => {
  it('no colour: the BandWith look (ink quote ticket, lime invoice ticket)', () => {
    const t = brandTheme(null);
    expect(t.isDefault).toBe(true);
    expect(t.quote.bg).toBe('#050505');
    expect(t.quote.accent).toBe('#D5FB46');
    expect(t.invoice.bg).toBe('#D5FB46');
    expect(t.invoice.fg).toBe('#050505');
    expect(t.action.bg).toBe('#D5FB46');
  });

  it('a dark band colour: the ticket in that colour with white words', () => {
    const t = brandTheme('#0E5E6F');
    expect(t.isDefault).toBe(false);
    expect(t.quote.bg).toBe('#0E5E6F');
    expect(t.quote.fg).toBe('#FFFFFF');
    expect(t.invoice.bg).toBe('#0E5E6F');
    expect(t.action).toEqual({ bg: '#0E5E6F', fg: '#FFFFFF' });
  });

  it('a light band colour: ink words on it', () => {
    const t = brandTheme('#F7C948');
    expect(t.quote.fg).toBe('#050505');
    expect(t.action.fg).toBe('#050505');
  });

  it('a near-white colour would vanish on the page: ink ticket, the colour as its accent', () => {
    const t = brandTheme('#FAFAF5');
    expect(t.quote.bg).toBe('#050505');
    expect(t.quote.accent).toBe('#FAFAF5');
  });

  it.each(['#0E5E6F', '#F7C948', '#C2185B', '#1E88E5', '#FF6B4A', '#2E7D32', '#808080', '#FAFAF5', null])(
    'every colour (%s) keeps the words readable: text 4.5:1, the big amount 3:1',
    (c) => {
      const t = brandTheme(c);
      for (const tk of [t.quote, t.invoice]) {
        expect(contrastRatio(tk.fg, tk.bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tk.accent, tk.bg)).toBeGreaterThanOrEqual(3);
      }
      expect(contrastRatio(t.action.fg, t.action.bg)).toBeGreaterThanOrEqual(4.5);
      // The highlight behind "Balance due" keeps black words readable.
      expect(contrastRatio('#000000', t.highlight)).toBeGreaterThanOrEqual(4.5);
    },
  );
});

describe('normalizeBrandColor', () => {
  it('keeps #RRGGBB (upper case), expands #RGB, refuses anything else', () => {
    expect(normalizeBrandColor('#0e5e6f')).toBe('#0E5E6F');
    expect(normalizeBrandColor(' #abc ')).toBe('#AABBCC');
    expect(normalizeBrandColor('red')).toBeNull();
    expect(normalizeBrandColor('url(javascript:x)')).toBeNull();
    expect(normalizeBrandColor('#12345')).toBeNull();
    expect(normalizeBrandColor(undefined)).toBeNull();
  });
});

describe('safeBrandLogo', () => {
  it('an https image link only (never an inline image: the summary has a size limit)', () => {
    expect(safeBrandLogo('https://x.supabase.co/storage/v1/object/public/band-branding/b/logo-1.png')).toBe(
      'https://x.supabase.co/storage/v1/object/public/band-branding/b/logo-1.png',
    );
    expect(safeBrandLogo('data:image/png;base64,AAAA')).toBeNull();
    expect(safeBrandLogo('http://example.com/logo.png')).toBeNull();
    expect(safeBrandLogo('https://example.com/a b.png')).toBeNull();
    expect(safeBrandLogo(`https://example.com/${'a'.repeat(600)}.png`)).toBeNull();
  });
});

describe('quoteBrandOf', () => {
  it('only what the band set, so a band with nothing set keeps no brand at all', () => {
    expect(quoteBrandOf({})).toBeNull();
    expect(quoteBrandOf({ brand_color: '#0e5e6f' })).toEqual({ color: '#0E5E6F' });
    expect(quoteBrandOf({ band_logo_url: 'https://x.co/l.png', brand_color: 'nope' })).toEqual({ logo: 'https://x.co/l.png' });
  });
});

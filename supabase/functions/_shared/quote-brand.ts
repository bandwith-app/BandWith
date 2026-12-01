// The look of the client's quote and invoice (page, PDF): BandWith ink +
// lime by default, the band's own colour and logo when it sets them in its
// quote settings (`brand_color`, `band_logo_url`). Whatever colour the band
// picks, the words stay readable: the text colour on it is picked by
// contrast (WCAG 4.5:1 for text, 3:1 for the big amount and accents).
//
// Imported by /quote.html (no app bundle), the app (src/lib/quoteBrand.ts)
// and the quote emails (send-email): keep it dependency-free.

export const BW_INK = '#050505';
export const BW_LIME = '#D5FB46';
const WHITE = '#FFFFFF';

/** What the client summary carries (only what the band set). */
export interface QuoteBrand {
  /** #RRGGBB */
  color?: string;
  /** https image link (the band's logo). */
  logo?: string;
}

export interface TicketColors {
  bg: string;
  fg: string;
  /** The kicker and the big amount on the ticket. */
  accent: string;
}

export interface BrandTheme {
  isDefault: boolean;
  /** The quote's ticket (event + total). */
  quote: TicketColors;
  /** The invoice's ticket (balance due). */
  invoice: TicketColors;
  /** The main button (Accept, Pay). */
  action: { bg: string; fg: string };
  /** Behind "Balance due" in the totals: black words on it. */
  highlight: string;
}

export function normalizeBrandColor(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(s);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toUpperCase();
  return /^#[0-9a-f]{6}$/i.test(s) ? s.toUpperCase() : null;
}

/** An https image link only: never inline data (the summary has a size limit), nothing with spaces or quotes. */
export function safeBrandLogo(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s.length <= 500 && /^https:\/\/[^\s"'<>\\()]+$/i.test(s) ? s : null;
}

/** The brand for the client summary, from the band's quote settings. */
export function quoteBrandOf(settings: { brand_color?: unknown; band_logo_url?: unknown }): QuoteBrand | null {
  const color = normalizeBrandColor(settings.brand_color);
  const logo = safeBrandLogo(settings.band_logo_url);
  if (!color && !logo) return null;
  return { ...(color ? { color } : {}), ...(logo ? { logo } : {}) };
}

// ------------------------------------------------------------------ colour math

const rgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
};
const hex = (c: number[]) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`.toUpperCase();

export function luminance(color: string): number {
  const [r, g, b] = rgb(color).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** `a` moved toward `b` by `t` (0..1). */
export function mix(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return hex(x.map((v, i) => v + (y[i] - v) * t));
}

/** A colour as rgba(), for lines and tracks on the ticket. */
export function withAlpha(color: string, alpha: number): string {
  const [r, g, b] = rgb(color);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** White or ink, whichever reads better on `bg`. */
export const textOn = (bg: string): string => (contrastRatio(WHITE, bg) >= contrastRatio(BW_INK, bg) ? WHITE : BW_INK);

/** A tint of the ticket toward its text colour that still reads (3:1) on it. */
const accentOn = (bg: string, fg: string) => {
  for (const t of [0.72, 0.85]) {
    const c = mix(bg, fg, t);
    if (contrastRatio(c, bg) >= 3) return c;
  }
  return fg;
};

/** A light tint for the "Balance due" row: black words stay readable on it. */
const highlightOf = (c: string) => {
  for (const t of [0.82, 0.9]) {
    const h = mix(c, WHITE, t);
    if (contrastRatio('#000000', h) >= 4.5) return h;
  }
  return '#F2F1EF';
};

export function brandTheme(color?: string | null): BrandTheme {
  const c = normalizeBrandColor(color);
  if (!c) {
    return {
      isDefault: true,
      quote: { bg: BW_INK, fg: WHITE, accent: BW_LIME },
      invoice: { bg: BW_LIME, fg: BW_INK, accent: BW_INK },
      action: { bg: BW_LIME, fg: BW_INK },
      highlight: BW_LIME,
    };
  }
  // A near-white colour would vanish on the light page: ink ticket, the colour as its accent.
  if (luminance(c) > 0.8) {
    const t = { bg: BW_INK, fg: WHITE, accent: c };
    return { isDefault: false, quote: t, invoice: t, action: { bg: BW_INK, fg: c }, highlight: highlightOf(mix(c, BW_INK, 0.15)) };
  }
  const fg = textOn(c);
  const t = { bg: c, fg, accent: accentOn(c, fg) };
  return { isDefault: false, quote: t, invoice: t, action: { bg: c, fg }, highlight: highlightOf(c) };
}

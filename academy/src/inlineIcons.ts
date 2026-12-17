/**
 * Icons inside guide text: :x: :check: :refresh: :play: :move: :down: draw the
 * app's own icon (never a unicode glyph like ✕ ✓ ↻ ▶ ⇄ ▾, which iOS turns into emoji). Plain data
 * and markup strings, shared by the guide (./inline) and the static pages
 * (academy/seo/render.ts).
 */
import { iconSvg, type GlyphName } from '@/app/components/icons/glyphs';

/** Token → the icon, and its name for screen readers (UI text, translated). */
export const INLINE_ICONS: Record<string, { glyph: GlyphName; label: string }> = {
  x: { glyph: 'x', label: 'Close' },
  check: { glyph: 'check', label: 'Accept' },
  refresh: { glyph: 'rotateCw', label: 'Refresh' },
  play: { glyph: 'play', label: 'Play' },
  move: { glyph: 'arrowLeftRight', label: 'Move to another set' },
  down: { glyph: 'chevronDown', label: 'Show controls' },
};

/** One token, for splitting text (no capture group: callers add theirs). */
export const ICON_TOKEN_SRC = `:(?:${Object.keys(INLINE_ICONS).join('|')}):`;

export const isIconToken = (part: string) => new RegExp(`^${ICON_TOKEN_SRC}$`).test(part);

/** The icon of a token as SVG markup, named in the reader's language. */
export function inlineIconSvg(part: string, translate: (s: string) => string): string {
  const icon = INLINE_ICONS[part.slice(1, -1)];
  return iconSvg(icon.glyph, { className: 'ico-inline', size: 16, label: translate(icon.label) });
}

/** A token in plain text (search, meta descriptions): its name. */
export const plainIcons = (text: string, translate: (s: string) => string) =>
  text.replace(new RegExp(ICON_TOKEN_SRC, 'g'), (m) => translate(INLINE_ICONS[m.slice(1, -1)].label));

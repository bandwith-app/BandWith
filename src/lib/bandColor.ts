/**
 * A color per band, for people who play in several: it marks whose event is
 * whose on the calendar and on Home (partner's request, 12-06).
 *
 * The calendar already speaks in colors (lime gig, blue rehearsal, taupe
 * quote, pink personal, gray past), so the band color is never a fill: it is
 * a small ringed dot next to the band's name (`BandDot`). The ring takes the
 * text color of the surface, black or white, so the dot reads on every one of
 * them. The colors are a calm set that sits with lime, black and stone, told
 * apart also by who doesn't see red, green or blue (checked in the test): the
 * hue an admin chose stays, only calmer, except the two oranges, which are now
 * light blue and navy (no orange near the lime: owner, Dec 25, 2026). The keys
 * are what `bands.settings` has always saved, so those two keep their old name
 * here; the picker says the color people see.
 *
 * Per band, not per person: an admin picks it in the band's details, kept in
 * `bands.settings.color` as a palette key (readable by every member, no
 * migration; same place as `stage_units`). With no choice the color is
 * automatic: always the same for a band, unless it would repeat the color of
 * another band of the same person, where it takes the next free one.
 */

export const BAND_COLORS = [
  { key: 'violet', hex: '#8175D9' },
  { key: 'tangerine', hex: '#9FC4E6' },
  { key: 'teal', hex: '#00807D' },
  { key: 'orchid', hex: '#863CA5' },
  { key: 'amber', hex: '#223385' },
  { key: 'cyan', hex: '#41A1B3' },
  { key: 'emerald', hex: '#74E5B6' },
  { key: 'moss', hex: '#A8B394' },
] as const;

export type BandColorKey = (typeof BAND_COLORS)[number]['key'];

export interface BandColor {
  key: BandColorKey;
  hex: string;
}

const KEYS = BAND_COLORS.map((c) => c.key) as BandColorKey[];
const isKey = (v: unknown): v is BandColorKey => typeof v === 'string' && (KEYS as string[]).includes(v);

export const bandColorHex = (key: BandColorKey): string => BAND_COLORS[KEYS.indexOf(key)].hex;

/** The color an admin chose for the band, if any (`bands.settings.color`). */
export function chosenBandColor(settings: unknown): BandColorKey | null {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return null;
  const v = (settings as Record<string, unknown>).color;
  return isKey(v) ? v : null;
}

/** bands.settings with the band's color (null: back to automatic). */
export function withBandColor(settings: unknown, key: BandColorKey | null): Record<string, unknown> {
  const base = settings && typeof settings === 'object' && !Array.isArray(settings) ? { ...(settings as Record<string, unknown>) } : {};
  if (key) base.color = key;
  else delete base.color;
  return base;
}

/** FNV-1a: the same band id always lands on the same color. */
const hash = (s: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
};

/** The automatic color of a band taken alone. */
export const defaultBandColor = (bandId: string): BandColorKey => KEYS[hash(bandId) % KEYS.length];

export interface BandColorSource {
  id: string;
  /** bands.settings (jsonb): `color` when an admin chose. */
  settings?: unknown;
}

/**
 * The color of each band of one person. Chosen colors stand as they are (two
 * admins may pick the same one); automatic ones avoid the colors already in
 * use while any is free, in an order that does not depend on the list's.
 */
export function resolveBandColors(bands: ReadonlyArray<BandColorSource>): Record<string, BandColor> {
  const out: Record<string, BandColor> = {};
  const used = new Map<BandColorKey, number>();
  const take = (id: string, key: BandColorKey) => {
    out[id] = { key, hex: bandColorHex(key) };
    used.set(key, (used.get(key) ?? 0) + 1);
  };
  const auto: string[] = [];
  for (const b of bands) {
    if (!b?.id || out[b.id]) continue;
    const chosen = chosenBandColor(b.settings);
    if (chosen) take(b.id, chosen);
    else auto.push(b.id);
  }
  for (const id of [...new Set(auto)].sort()) {
    const start = hash(id) % KEYS.length;
    // The least used color, starting from the band's own: its own when free.
    let best = KEYS[start];
    for (let i = 0; i < KEYS.length; i++) {
      const k = KEYS[(start + i) % KEYS.length];
      if ((used.get(k) ?? 0) < (used.get(best) ?? 0)) best = k;
    }
    take(id, best);
  }
  return out;
}

/** What marks a band's events: its name with its color. */
export interface BandMark {
  name: string;
  color: BandColor;
}

/**
 * The marks of one person's bands, by band id. Empty for fewer than two
 * bands: with one band there is nothing to tell apart, so nothing is marked.
 */
export function bandMarks(
  bands: ReadonlyArray<BandColorSource & { name?: string | null }> | null | undefined,
): Record<string, BandMark> {
  const real = (bands ?? []).filter((b) => !!b?.id);
  if (real.length < 2) return {};
  const colors = resolveBandColors(real);
  const out: Record<string, BandMark> = {};
  for (const b of real) out[b.id] = { name: b.name || '', color: colors[b.id] };
  return out;
}

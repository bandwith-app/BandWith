/**
 * The share card of a public gig: one image, drawn on the device, that a band
 * posts on Instagram, Facebook or anywhere else.
 *
 * House rules for share cards (docs/plans/community.md §8.6): no photos, one
 * focal point, big type, a real button, Geist. The BandWith mark is drawn
 * large, tone on tone; its empty top-middle cell is the only coloured thing on
 * the card and holds the DATE.
 *
 * Only what `ShareCardData` carries can end up on the card. That object is
 * built by `publicGigFields()` (src/lib/publicGig.ts) from the gig's public
 * fields: never fees, notes, the client, a street address or the members.
 *
 * `layoutShareCard()` is pure (text measuring is passed in), so the layout is
 * tested without a canvas; `drawShareCard()` paints that layout.
 */

export type ShareCardFormat = 'feed' | 'story';

export interface ShareCardData {
  /** Band name: the lime word of the small label. */
  band: string;
  /** Town of the gig, e.g. "Brooklyn, NY". Empty when unknown. */
  city: string;
  /** Public title of the gig: the headline. */
  title: string;
  /** Day and start time, already written for the reader's language. */
  when: string;
  /** Venue name; empty when the band keeps it off the card. */
  venue: string;
  /** Short month for the spot, e.g. "DEC". */
  month: string;
  /** Day of the month for the spot, e.g. "12". */
  day: string;
  /** Text of the button, e.g. "Save the date". */
  cta: string;
  /** Short link shown as text, without the scheme, e.g. "bandwith.fun/g/k3v9x2pq7m". */
  url: string;
}

export const SHARE_CARD_SIZE: Record<ShareCardFormat, { width: number; height: number }> = {
  feed: { width: 1080, height: 1350 },
  story: { width: 1080, height: 1920 },
};

/** Instagram and WhatsApp cover the top and the bottom of a Story with their own interface. */
export const STORY_SAFE_AREA = { top: 250, bottom: 340 };

export const SHARE_CARD_COLORS = {
  ink: '#0A0A0A',
  lime: '#D5FB46',
  cell: '#151515',
  cellEdge: '#1F1F1F',
  white: '#FFFFFF',
  sub: '#B4B4B4',
  quiet: '#8A8A8A',
  faint: '#6F6F6F',
} as const;

export const SHARE_CARD_FONT = { sans: 'Geist', mono: 'Geist Mono' } as const;

/** Width of `text` in px for a font size, weight, family and letter spacing (in em). */
export type MeasureText = (text: string, font: { size: number; weight: number; mono?: boolean; tracking?: number }) => number;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TextRun {
  text: string;
  color: string;
}

export interface TextLine extends Box {
  runs: TextRun[];
  size: number;
  weight: number;
  mono?: boolean;
  /** Letter spacing in em. */
  tracking: number;
  uppercase?: boolean;
}

export interface ShareCardLayout {
  format: ShareCardFormat;
  width: number;
  height: number;
  logo: Box;
  /** The mark: `unit` is px per unit of its 286-unit grid. */
  mark: Box & { unit: number };
  spot: Box & { radius: number; month: TextLine; day: TextLine };
  label: TextLine;
  headline: TextLine[];
  when: TextLine;
  /** Missing when the venue is not shown (on the feed card it shares the line with `when`). */
  venue?: TextLine;
  button: Box & { text: TextLine; circle: { cx: number; cy: number; r: number } };
  url: TextLine;
}

const MARK_UNITS = 286;
const CELL_UNITS = 88;
const PITCH_UNITS = 99;
const RADIUS_UNITS = 30;

/** The seven blocks of the mark, in grid units (the spot, top middle, is not one of them). */
export const MARK_BLOCKS: Array<{ x: number; y: number; h: number }> = [
  { x: 0, y: 0, h: CELL_UNITS },
  { x: 0, y: PITCH_UNITS, h: CELL_UNITS },
  { x: 0, y: 2 * PITCH_UNITS, h: CELL_UNITS },
  { x: PITCH_UNITS, y: PITCH_UNITS, h: PITCH_UNITS + CELL_UNITS },
  { x: 2 * PITCH_UNITS, y: 0, h: CELL_UNITS },
  { x: 2 * PITCH_UNITS, y: PITCH_UNITS, h: CELL_UNITS },
  { x: 2 * PITCH_UNITS, y: 2 * PITCH_UNITS, h: CELL_UNITS },
];

const LOGO_RATIO = 2413 / 286;
const HEADLINE = { weight: 700, tracking: -0.045, lineHeight: 0.96 };
const LABEL_TRACKING = 0.16;
const ELLIPSIS = '…';

const SPEC = {
  feed: { margin: 80, logoTop: 80, logoHeight: 36, markUnit: 1.62, markTop: 176, label: 25, headline: [130, 116, 104, 92, 80], sub: 44, button: 92, buttonText: 36, url: 23 },
  story: { margin: 88, logoTop: 270, logoHeight: 38, markUnit: 1.8, markTop: 372, label: 26, headline: [126, 112, 100, 88, 78], sub: 44, button: 96, buttonText: 38, url: 24 },
} as const;

/** Breaks `text` into at most `maxLines` lines no wider than `maxWidth`; null when it does not fit. */
function wrap(text: string, maxWidth: number, maxLines: number, width: (s: string) => number): string[] | null {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (width(next) <= maxWidth) {
      line = next;
      continue;
    }
    if (!line) return null; // one word wider than the card
    lines.push(line);
    if (lines.length === maxLines) return null;
    if (width(word) > maxWidth) return null;
    line = word;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

/** `text` cut with an ellipsis so it is no wider than `maxWidth`. */
function clip(text: string, maxWidth: number, width: (s: string) => number): string {
  if (width(text) <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && width(cut.trimEnd() + ELLIPSIS) > maxWidth) cut = cut.slice(0, -1);
  return cut.trimEnd() + ELLIPSIS;
}

/** At the smallest size a title that still does not fit keeps two lines and loses its tail. */
function forceTwoLines(text: string, maxWidth: number, width: (s: string) => number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  let first = '';
  let i = 0;
  for (; i < words.length; i++) {
    const next = first ? `${first} ${words[i]}` : words[i];
    if (width(next) > maxWidth) break;
    first = next;
  }
  if (!first) return [clip(text.trim(), maxWidth, width)];
  const rest = words.slice(i).join(' ');
  return rest ? [first, clip(rest, maxWidth, width)] : [first];
}

function fitHeadline(title: string, sizes: readonly number[], maxWidth: number, measure: MeasureText): { lines: string[]; size: number } {
  for (const size of sizes) {
    const lines = wrap(title, maxWidth, 2, (s) => measure(s, { size, weight: HEADLINE.weight, tracking: HEADLINE.tracking }));
    if (lines) return { lines, size };
  }
  const size = sizes[sizes.length - 1];
  return { lines: forceTwoLines(title, maxWidth, (s) => measure(s, { size, weight: HEADLINE.weight, tracking: HEADLINE.tracking })), size };
}

/** Where everything goes on the card. Pure: `measure` gives the width of a piece of text. */
export function layoutShareCard(format: ShareCardFormat, data: ShareCardData, measure: MeasureText): ShareCardLayout {
  const { width, height } = SHARE_CARD_SIZE[format];
  const spec = SPEC[format];
  const C = SHARE_CARD_COLORS;
  const M = spec.margin;
  const textWidth = width - 2 * M;

  const logo: Box = { x: M, y: spec.logoTop, width: Math.round(spec.logoHeight * LOGO_RATIO), height: spec.logoHeight };

  const u = spec.markUnit;
  const markSize = MARK_UNITS * u;
  const mark = {
    x: format === 'feed' ? width - M - markSize : (width - markSize) / 2,
    y: spec.markTop,
    width: markSize,
    height: markSize,
    unit: u,
  };

  // The spot: the date, in ink on lime.
  const spotBox: Box = { x: mark.x + PITCH_UNITS * u, y: mark.y, width: CELL_UNITS * u, height: CELL_UNITS * u };
  const monthSize = 13 * u;
  const daySize = 46 * u;
  const month = data.month.toUpperCase();
  const monthWidth = measure(month, { size: monthSize, weight: 600, mono: true, tracking: LABEL_TRACKING }) - LABEL_TRACKING * monthSize;
  const dayWidth = measure(data.day, { size: daySize, weight: 800, tracking: -0.05 });
  const stackHeight = monthSize + 4 * u + daySize * 0.8;
  const stackTop = spotBox.y + (spotBox.height - stackHeight) / 2;
  const spot = {
    ...spotBox,
    radius: RADIUS_UNITS * u,
    month: {
      x: spotBox.x + (spotBox.width - monthWidth) / 2,
      y: stackTop,
      width: monthWidth,
      height: monthSize,
      runs: [{ text: month, color: C.ink }],
      size: monthSize,
      weight: 600,
      mono: true,
      tracking: LABEL_TRACKING,
    },
    day: {
      x: spotBox.x + (spotBox.width - dayWidth) / 2,
      y: stackTop + monthSize + 4 * u,
      width: dayWidth,
      height: daySize * 0.8,
      runs: [{ text: data.day, color: C.ink }],
      size: daySize,
      weight: 800,
      tracking: -0.05,
    },
  };

  // Text column.
  const labelFont = { size: spec.label, weight: 500, mono: true, tracking: LABEL_TRACKING };
  const band = data.band.toUpperCase();
  const city = data.city.toUpperCase();
  const bandWidth = (s: string) => measure(s, { ...labelFont, weight: 600 });
  const cityTail = city ? ` · ${city}` : '';
  const cityWidth = cityTail ? measure(cityTail, labelFont) : 0;
  const bandText = clip(band, Math.max(textWidth - cityWidth, textWidth / 2), bandWidth);
  const cityText = cityTail ? clip(cityTail, textWidth - bandWidth(bandText), (s) => measure(s, labelFont)) : '';
  const labelRuns: TextRun[] = [{ text: bandText, color: C.lime }];
  if (cityText) labelRuns.push({ text: cityText, color: C.quiet });

  const fitted = fitHeadline(data.title, spec.headline, textWidth, measure);
  const lineHeight = fitted.size * HEADLINE.lineHeight;
  const subFont = { size: spec.sub, weight: 500, tracking: -0.015 };
  const subWidth = (s: string) => measure(s, subFont);
  const subHeight = spec.sub * 1.2;

  const buttonTextFont = { size: spec.buttonText, weight: 600, tracking: -0.02 };
  const padLeft = Math.round(spec.button * 0.46);
  const circleR = Math.round(spec.button * 0.36);
  const circlePad = (spec.button - 2 * circleR) / 2;
  const gapToCircle = Math.round(spec.button * 0.23);
  const maxCta = textWidth - padLeft - gapToCircle - 2 * circleR - circlePad;
  const ctaText = clip(data.cta, maxCta, (s) => measure(s, buttonTextFont));
  const ctaWidth = measure(ctaText, buttonTextFont);
  const buttonWidth = padLeft + ctaWidth + gapToCircle + 2 * circleR + circlePad;
  const urlFont = { size: spec.url, weight: 400, mono: true, tracking: 0.02 };

  const labelGap = format === 'feed' ? 28 : 30;
  const subGap = format === 'feed' ? 34 : 36;
  const headlineHeight = fitted.lines.length * lineHeight;

  let labelY: number;
  let buttonY: number;
  let whenLine: TextLine;
  let venueLine: TextLine | undefined;
  let urlLine: TextLine;

  if (format === 'feed') {
    // Anchored to the bottom: the button never moves, the text sits above it.
    buttonY = height - M - spec.button;
    const subY = buttonY - 76 - subHeight;
    const headlineY = subY - subGap - headlineHeight;
    labelY = headlineY - labelGap - spec.label;
    const sep = ' · ';
    const venueText = data.venue ? clip(sep + data.venue, Math.max(textWidth - subWidth(data.when), 0), subWidth) : '';
    const whenText = clip(data.when, textWidth, subWidth);
    const runs: TextRun[] = [{ text: whenText, color: C.sub }];
    if (venueText && venueText !== ELLIPSIS) runs.push({ text: venueText, color: C.quiet });
    whenLine = { x: M, y: subY, width: runs.reduce((w, r) => w + subWidth(r.text), 0), height: subHeight, runs, ...subFont };
    const urlMax = textWidth - buttonWidth - 34;
    const urlText = clip(data.url, Math.max(urlMax, 0), (s) => measure(s, urlFont));
    const urlBox: Box = { x: M + buttonWidth + 34, y: buttonY + (spec.button - spec.url) / 2, width: measure(urlText, urlFont), height: spec.url };
    urlLine = { ...urlBox, runs: [{ text: urlMax > 120 ? urlText : '', color: C.faint }], ...urlFont };
  } else {
    // Flows from under the mark; everything stays inside the Story safe area.
    labelY = mark.y + mark.height + 57;
    const headlineY = labelY + spec.label + labelGap;
    const subY = headlineY + headlineHeight + subGap;
    const whenText = clip(data.when, textWidth, subWidth);
    whenLine = { x: M, y: subY, width: subWidth(whenText), height: subHeight, runs: [{ text: whenText, color: C.sub }], ...subFont };
    let cursor = subY + subHeight;
    if (data.venue) {
      const venueText = clip(data.venue, textWidth, subWidth);
      venueLine = { x: M, y: cursor + 6, width: subWidth(venueText), height: subHeight, runs: [{ text: venueText, color: C.quiet }], ...subFont };
      cursor = venueLine.y + subHeight;
    }
    buttonY = cursor + 44;
    const urlText = clip(data.url, textWidth, (s) => measure(s, urlFont));
    const urlBox: Box = { x: M, y: buttonY + spec.button + 24, width: measure(urlText, urlFont), height: spec.url };
    urlLine = { ...urlBox, runs: [{ text: urlText, color: C.faint }], ...urlFont };
  }

  const headlineTop = labelY + spec.label + labelGap;
  const headline: TextLine[] = fitted.lines.map((text, i) => ({
    x: M,
    y: headlineTop + i * lineHeight,
    width: measure(text, { size: fitted.size, weight: HEADLINE.weight, tracking: HEADLINE.tracking }),
    height: lineHeight,
    runs: [{ text, color: C.white }],
    size: fitted.size,
    weight: HEADLINE.weight,
    tracking: HEADLINE.tracking,
  }));

  return {
    format,
    width,
    height,
    logo,
    mark,
    spot,
    label: {
      x: M,
      y: labelY,
      width: labelRuns.reduce((w, r, i) => w + measure(r.text, { ...labelFont, weight: i === 0 ? 600 : 500 }), 0),
      height: spec.label,
      runs: labelRuns,
      ...labelFont,
    },
    headline,
    when: whenLine,
    venue: venueLine,
    button: {
      x: M,
      y: buttonY,
      width: buttonWidth,
      height: spec.button,
      text: {
        x: M + padLeft,
        y: buttonY + (spec.button - spec.buttonText) / 2,
        width: ctaWidth,
        height: spec.buttonText,
        runs: [{ text: ctaText, color: C.ink }],
        ...buttonTextFont,
      },
      circle: { cx: M + buttonWidth - circlePad - circleR, cy: buttonY + spec.button / 2, r: circleR },
    },
    url: urlLine,
  };
}

// ───────────────────────────────────────────────────────────── drawing

/** The subset of the 2D canvas the card needs (so tests can pass a recorder). */
export type CardContext = Pick<
  CanvasRenderingContext2D,
  | 'save' | 'restore' | 'translate' | 'scale' | 'beginPath' | 'closePath' | 'moveTo' | 'lineTo' | 'arcTo' | 'arc'
  | 'fill' | 'stroke' | 'fillRect' | 'fillText' | 'measureText' | 'createRadialGradient'
> & {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  font: string;
  textBaseline: CanvasTextBaseline;
  letterSpacing?: string;
};

export interface ShareCardLogo {
  /** Path data of "BAND" and of "WITH", on a 2048 × 286 grid (BrandMark.tsx). */
  band: readonly string[];
  with: readonly string[];
}

function fontOf(f: { size: number; weight: number; mono?: boolean }): string {
  return `${f.weight} ${f.size}px "${f.mono ? SHARE_CARD_FONT.mono : SHARE_CARD_FONT.sans}", ${f.mono ? 'ui-monospace, monospace' : 'system-ui, sans-serif'}`;
}

/** Text width with letter spacing, whether or not the canvas knows `letterSpacing`. */
function widthOf(ctx: CardContext, text: string, f: { size: number; weight: number; mono?: boolean; tracking?: number }): number {
  ctx.font = fontOf(f);
  const spacing = (f.tracking ?? 0) * f.size;
  if ('letterSpacing' in ctx) {
    ctx.letterSpacing = `${spacing}px`;
    const w = ctx.measureText(text).width;
    ctx.letterSpacing = '0px';
    return w;
  }
  return ctx.measureText(text).width + spacing * Array.from(text).length;
}

function drawText(ctx: CardContext, line: TextLine): void {
  ctx.font = fontOf(line);
  ctx.textBaseline = 'alphabetic';
  // Baseline: cap height of Geist is ~0.71 em; the box is the text's own height.
  const baseline = line.y + (line.height + line.size * 0.71) / 2;
  const spacing = line.tracking * line.size;
  let x = line.x;
  for (const [i, run] of line.runs.entries()) {
    if (!run.text) continue;
    const f = { size: line.size, weight: line.runs.length > 1 && i === 0 && line.mono ? 600 : line.weight, mono: line.mono, tracking: line.tracking };
    ctx.font = fontOf(f);
    ctx.fillStyle = run.color;
    if ('letterSpacing' in ctx) {
      ctx.letterSpacing = `${spacing}px`;
      ctx.fillText(run.text, x, baseline);
      x += ctx.measureText(run.text).width;
      ctx.letterSpacing = '0px';
    } else {
      for (const ch of Array.from(run.text)) {
        ctx.fillText(ch, x, baseline);
        x += ctx.measureText(ch).width + spacing;
      }
    }
  }
}

function roundRect(ctx: CardContext, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** Paints the card on `ctx` (a canvas of SHARE_CARD_SIZE[format]). Fonts must be loaded first. */
export function drawShareCard(ctx: CardContext, format: ShareCardFormat, data: ShareCardData, logo?: ShareCardLogo): ShareCardLayout {
  const C = SHARE_CARD_COLORS;
  const layout = layoutShareCard(format, data, (text, f) => widthOf(ctx, text, f));
  const { width, height, mark, spot } = layout;
  const u = mark.unit;

  ctx.fillStyle = C.ink;
  ctx.fillRect(0, 0, width, height);

  // Soft lime halo behind the spot; nothing else glows.
  const cx = spot.x + spot.width / 2;
  const cy = spot.y + spot.height / 2;
  const haloR = 165 * u;
  const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, haloR);
  halo.addColorStop(0, 'rgba(213,251,70,0.20)');
  halo.addColorStop(0.55, 'rgba(213,251,70,0.07)');
  halo.addColorStop(1, 'rgba(213,251,70,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(cx - haloR, cy - haloR, 2 * haloR, 2 * haloR);

  // The mark, tone on tone.
  for (const b of MARK_BLOCKS) {
    roundRect(ctx, mark.x + b.x * u, mark.y + b.y * u, CELL_UNITS * u, b.h * u, RADIUS_UNITS * u);
    ctx.fillStyle = C.cell;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = C.cellEdge;
    ctx.stroke();
  }

  // The spot: the date.
  roundRect(ctx, spot.x, spot.y, spot.width, spot.height, spot.radius);
  ctx.fillStyle = C.lime;
  ctx.fill();
  drawText(ctx, spot.month);
  drawText(ctx, spot.day);

  // Logo, top left: lime mark, white BAND, lime WITH.
  if (logo && typeof Path2D !== 'undefined') {
    const k = layout.logo.height / MARK_UNITS;
    ctx.save();
    ctx.translate(layout.logo.x, layout.logo.y);
    ctx.scale(k, k);
    ctx.fillStyle = C.lime;
    for (const b of MARK_BLOCKS) {
      roundRect(ctx, b.x, b.y, CELL_UNITS, b.h, RADIUS_UNITS);
      ctx.fill();
    }
    ctx.translate(365, 0);
    ctx.fillStyle = C.white;
    for (const d of logo.band) (ctx as unknown as CanvasRenderingContext2D).fill(new Path2D(d));
    ctx.fillStyle = C.lime;
    for (const d of logo.with) (ctx as unknown as CanvasRenderingContext2D).fill(new Path2D(d));
    ctx.restore();
  }

  drawText(ctx, layout.label);
  for (const line of layout.headline) drawText(ctx, line);
  drawText(ctx, layout.when);
  if (layout.venue) drawText(ctx, layout.venue);

  // A real button: lime pill, ink circle, lime arrow.
  const b = layout.button;
  roundRect(ctx, b.x, b.y, b.width, b.height, b.height / 2);
  ctx.fillStyle = C.lime;
  ctx.fill();
  drawText(ctx, b.text);
  ctx.beginPath();
  ctx.arc(b.circle.cx, b.circle.cy, b.circle.r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = C.ink;
  ctx.fill();
  const a = b.circle.r * 0.42;
  ctx.beginPath();
  ctx.moveTo(b.circle.cx - a, b.circle.cy);
  ctx.lineTo(b.circle.cx + a, b.circle.cy);
  ctx.moveTo(b.circle.cx + a * 0.25, b.circle.cy - a * 0.75);
  ctx.lineTo(b.circle.cx + a, b.circle.cy);
  ctx.lineTo(b.circle.cx + a * 0.25, b.circle.cy + a * 0.75);
  ctx.lineWidth = Math.max(2, b.circle.r * 0.09);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = C.lime;
  ctx.stroke();

  drawText(ctx, layout.url);
  return layout;
}

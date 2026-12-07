import { describe, it, expect } from 'vitest';
import {
  layoutShareCard,
  drawShareCard,
  SHARE_CARD_SIZE,
  STORY_SAFE_AREA,
  SHARE_CARD_COLORS,
  type CardContext,
  type MeasureText,
  type ShareCardData,
  type ShareCardFormat,
  type TextLine,
  type Box,
} from '../shareCard';

/** A plain stand-in for the canvas: every glyph is 0.56 em wide (0.6 for mono), plus the tracking. */
const measure: MeasureText = (text, f) => Array.from(text).length * f.size * ((f.mono ? 0.6 : 0.56) + (f.tracking ?? 0));

const gig: ShareCardData = {
  band: 'Velvet Static',
  city: 'Brooklyn, NY',
  title: 'Rooftop Session',
  when: 'Sat, Dec 12 · 9:00 PM',
  venue: 'Aurora Rooftop',
  month: 'Dec',
  day: '12',
  cta: 'Save the date',
  url: 'bandwith.fun/g/k3v9x2pq7m',
};

const MARGIN: Record<ShareCardFormat, number> = { feed: 80, story: 88 };
const formats: ShareCardFormat[] = ['feed', 'story'];

function textBoxes(l: ReturnType<typeof layoutShareCard>): Array<Box & { name: string }> {
  const lines: Array<[string, TextLine | undefined]> = [
    ['label', l.label],
    ...l.headline.map((h, i): [string, TextLine] => [`headline ${i + 1}`, h]),
    ['when', l.when],
    ['venue', l.venue],
    ['url', l.url],
  ];
  return [
    ...lines.filter((x): x is [string, TextLine] => !!x[1] && x[1].runs.some((r) => r.text)).map(([name, b]) => ({ name, ...b })),
    { name: 'button', x: l.button.x, y: l.button.y, width: l.button.width, height: l.button.height },
  ];
}

describe.each(formats)('share card layout: %s', (format) => {
  const { width, height } = SHARE_CARD_SIZE[format];
  const M = MARGIN[format];

  it('has the size the platform asks for', () => {
    const l = layoutShareCard(format, gig, measure);
    expect([l.width, l.height]).toEqual(format === 'feed' ? [1080, 1350] : [1080, 1920]);
  });

  it.each([
    ['a short title', 'Rooftop Session'],
    ['a one-word title', 'Matinee'],
    ['a long title', 'Hudson Valley Autumn Harvest Festival Opening Night'],
    ['one endless word', 'Supercalifragilisticexpialidocious'.repeat(2)],
  ])('keeps every text inside the margins with %s', (_n, title) => {
    const l = layoutShareCard(format, { ...gig, title }, measure);
    for (const b of textBoxes(l)) {
      expect(b.x, b.name).toBeGreaterThanOrEqual(M);
      expect(b.x + b.width, b.name).toBeLessThanOrEqual(width - M + 0.5);
      expect(b.y, b.name).toBeGreaterThanOrEqual(M);
      expect(b.y + b.height, b.name).toBeLessThanOrEqual(height - M + 0.5);
    }
  });

  it('stacks label, headline, date line and button without overlaps, under the logo', () => {
    const l = layoutShareCard(format, { ...gig, title: 'Hudson Valley Autumn Harvest Festival' }, measure);
    const order = [l.label, ...l.headline, l.when, ...(l.venue ? [l.venue] : [])];
    expect(l.label.y).toBeGreaterThan(l.logo.y + l.logo.height);
    for (let i = 1; i < order.length; i++) expect(order[i].y, `row ${i}`).toBeGreaterThanOrEqual(order[i - 1].y + order[i - 1].height - 0.5);
    expect(l.button.y).toBeGreaterThanOrEqual(order[order.length - 1].y + order[order.length - 1].height);
  });

  it('writes the headline on two lines at most, and smaller when the title is long', () => {
    const short = layoutShareCard(format, gig, measure);
    const long = layoutShareCard(format, { ...gig, title: 'Hudson Valley Autumn Harvest Festival Opening Night' }, measure);
    expect(short.headline.length).toBeLessThanOrEqual(2);
    expect(long.headline.length).toBeLessThanOrEqual(2);
    expect(long.headline[0].size).toBeLessThan(short.headline[0].size);
  });

  it('cuts a title that cannot fit with an ellipsis instead of leaving the card', () => {
    const l = layoutShareCard(format, { ...gig, title: 'An extremely long gig title that goes on and on and on and never seems to want to end at all really' }, measure);
    expect(l.headline).toHaveLength(2);
    expect(l.headline[1].runs[0].text.endsWith('…')).toBe(true);
  });

  it('puts the date in the spot: the top-middle cell of the mark', () => {
    const l = layoutShareCard(format, gig, measure);
    const u = l.mark.unit;
    expect(l.spot.x).toBeCloseTo(l.mark.x + 99 * u, 3);
    expect(l.spot.y).toBeCloseTo(l.mark.y, 3);
    expect(l.spot.width).toBeCloseTo(88 * u, 3);
    expect(l.spot.month.runs[0].text).toBe('DEC');
    expect(l.spot.day.runs[0].text).toBe('12');
    for (const t of [l.spot.month, l.spot.day]) {
      expect(t.x).toBeGreaterThanOrEqual(l.spot.x);
      expect(t.x + t.width).toBeLessThanOrEqual(l.spot.x + l.spot.width);
      expect(t.y).toBeGreaterThanOrEqual(l.spot.y);
      expect(t.y + t.height).toBeLessThanOrEqual(l.spot.y + l.spot.height);
    }
  });

  it('leaves the venue out when the band hides it', () => {
    const l = layoutShareCard(format, { ...gig, venue: '' }, measure);
    expect(l.venue).toBeUndefined();
    expect(l.when.runs.map((r) => r.text).join('')).toBe(gig.when);
  });

  it('shows the band in lime and the city in grey, in capitals', () => {
    const l = layoutShareCard(format, gig, measure);
    expect(l.label.runs[0]).toEqual({ text: 'VELVET STATIC', color: SHARE_CARD_COLORS.lime });
    expect(l.label.runs[1]).toEqual({ text: ' · BROOKLYN, NY', color: SHARE_CARD_COLORS.quiet });
    expect(layoutShareCard(format, { ...gig, city: '' }, measure).label.runs).toHaveLength(1);
  });
});

describe('share card layout: story safe area', () => {
  it.each([
    ['two lines and a venue', gig],
    ['a long title', { ...gig, title: 'Hudson Valley Autumn Harvest Festival Opening Night' }],
    ['no venue', { ...gig, venue: '' }],
  ])('keeps logo, text, button and link clear of the Instagram interface with %s', (_n, data) => {
    const l = layoutShareCard('story', data, measure);
    const top = STORY_SAFE_AREA.top;
    const bottom = SHARE_CARD_SIZE.story.height - STORY_SAFE_AREA.bottom;
    expect(l.logo.y).toBeGreaterThanOrEqual(top);
    expect(l.mark.y).toBeGreaterThanOrEqual(top);
    for (const b of textBoxes(l)) {
      expect(b.y, b.name).toBeGreaterThanOrEqual(top);
      expect(b.y + b.height, b.name).toBeLessThanOrEqual(bottom);
    }
  });
});

describe('share card layout: feed', () => {
  it('keeps the button in the same place whatever the title', () => {
    const a = layoutShareCard('feed', gig, measure);
    const b = layoutShareCard('feed', { ...gig, title: 'Matinee' }, measure);
    expect(a.button.y).toBe(b.button.y);
    expect(a.button.y + a.button.height).toBe(1350 - 80);
  });

  it('keeps the text under the mark', () => {
    const l = layoutShareCard('feed', { ...gig, title: 'Hudson Valley Autumn Harvest Festival' }, measure);
    expect(l.label.y).toBeGreaterThan(l.mark.y + l.mark.height);
  });
});

/** Records what gets painted, so the test can read every string that reaches the card. */
function recorder() {
  const texts: string[] = [];
  const fills: string[] = [];
  const ctx = {
    fillStyle: '' as string | CanvasGradient | CanvasPattern,
    strokeStyle: '' as string | CanvasGradient | CanvasPattern,
    lineWidth: 1,
    lineCap: 'butt' as CanvasLineCap,
    lineJoin: 'miter' as CanvasLineJoin,
    font: '',
    textBaseline: 'alphabetic' as CanvasTextBaseline,
    letterSpacing: '0px',
    save() {}, restore() {}, translate() {}, scale() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arcTo() {}, arc() {}, stroke() {},
    fill() { fills.push(String(ctx.fillStyle)); },
    fillRect() { fills.push(String(ctx.fillStyle)); },
    fillText(text: string) { texts.push(text); },
    measureText(text: string) {
      const size = Number(/(\d+(?:\.\d+)?)px/.exec(ctx.font)?.[1] ?? 10);
      return { width: Array.from(text).length * (size * 0.56 + parseFloat(ctx.letterSpacing)) } as TextMetrics;
    },
    createRadialGradient() { return { addColorStop() {} } as unknown as CanvasGradient; },
  };
  return { ctx: ctx as unknown as CardContext, texts, fills };
}

describe('drawing the share card', () => {
  it.each(formats)('paints only the public fields it was given (%s)', (format) => {
    const { ctx, texts } = recorder();
    drawShareCard(ctx, format, gig);
    const allowed = [gig.band.toUpperCase(), ` · ${gig.city.toUpperCase()}`, 'Rooftop', 'Session', 'Rooftop Session', gig.when, gig.venue, ` · ${gig.venue}`, 'DEC', gig.day, gig.cta, gig.url];
    expect(texts.length).toBeGreaterThan(6);
    for (const t of texts) expect(allowed, `"${t}" is not one of the public fields`).toContain(t);
    for (const must of [gig.band.toUpperCase(), gig.when, 'DEC', gig.day, gig.cta, gig.url]) expect(texts).toContain(must);
  });

  it('uses lime for the spot and the button, on ink', () => {
    const { ctx, fills } = recorder();
    drawShareCard(ctx, 'feed', gig);
    expect(fills[0]).toBe(SHARE_CARD_COLORS.ink);
    expect(fills.filter((f) => f === SHARE_CARD_COLORS.lime).length).toBeGreaterThanOrEqual(2);
  });

  it('spaces letters by hand where the canvas has no letterSpacing', () => {
    const { ctx, texts } = recorder();
    delete (ctx as { letterSpacing?: string }).letterSpacing;
    drawShareCard(ctx, 'story', gig);
    expect(texts.join('')).toContain('VELVETSTATIC'.slice(0, 6));
    expect(texts).toContain('V');
  });
});

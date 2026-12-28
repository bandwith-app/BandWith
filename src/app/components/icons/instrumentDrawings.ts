/**
 * The instruments as path data: the React icons (./brand-icons), the stage plot of the rider's PDF, the one of the
 * venue's page (rider.html, no React) and the website's stage plot maker are all drawn from these.
 *
 * One icon per canonical key of src/lib/instruments.ts; double bass shares the cello (upright strings).
 */
import { arc, axis, bouts, box, circle, dot, ellipse, seg, type DotSpec } from './geometry';

const G = axis(8.6, 15.4, -45);
/** Acoustic guitar: figure-eight body on a 45° axis, sound hole, neck, headstock. */
const Guitar: DotSpec = {
  d: bouts(8.6, 15.4, -45, -2.6, 4.6, 2.4, 3.4) + seg(...G(6.6), ...G(12.6)),
  bold: seg(...G(14.2), ...G(16.2)),
  boldScale: 1.6,
  solid: [[...G(-1.6), 0.9]],
};

const B = axis(7.0, 17.0, -45);
/** Electric bass: slimmer offset body, two pickups, long neck, headstock. */
const Bass: DotSpec = {
  d:
    bouts(7.0, 17.0, -45, -2.2, 4.3, 1.9, 3.0) +
    seg(...B(5.2), ...B(16.4)) +
    seg(...B(-3.2, -0.9), ...B(-3.2, 0.9)) +
    seg(...B(-1.0, -0.9), ...B(-1.0, 0.9)),
  bold: seg(...B(18.0), ...B(20.0)),
  boldScale: 1.6,
};

/** Drums: a snare with crossed sticks. */
const Drums: DotSpec = {
  d:
    ellipse(12, 11, 8, 3) +
    'M4 11V16.5M20 11V16.5' +
    arc(12, 16.5, 8, 0, 180).replace(/A8 8/, 'A8 3') +
    seg(5, 2.6, 9.6, 5.6) +
    seg(19, 2.6, 14.4, 5.6) +
    dot(8, 15.6, 12, 16.4, 16, 15.6),
};

/** Vocals: handheld mic (ball head, handle) and one voice arc. */
const Vocals: DotSpec = {
  d: seg(11.6, 12.4, 5.4, 18.6) + dot(3.6, 20.4) + arc(15, 9, 6.6, -78, -12),
  solid: [[15, 9, 2.7]],
};

/** Keys: open-corner keyboard, black keys (2 + 1), white-key dots. */
const Keys: DotSpec = {
  d: box(2.5, 5, 19, 14) + dot(6.3, 16, 10.1, 16, 13.9, 16, 17.7, 16),
  bold: 'M6.3 9.2V11.4M10.1 9.2V11.4M17.7 9.2V11.4',
  boldScale: 1.4,
};

/** Sax: neck and mouthpiece, body with the U-turn, flared bell, key dots. */
const Sax: DotSpec = {
  d: `M5 3.2L8.6 5.6M9.6 7.8V15.2A4.2 4.2 0 0 0 18 15.2V11.6M15.6 9.2H20.4${dot(12.6, 9.8, 12.6, 13.2)}`,
};

/** Trumpet (and the brass section): mouthpiece, lead pipe, three valves, bell. */
const Trumpet: DotSpec = {
  d: `${dot(2.5, 13)}M5 13H15M17 11.2Q19.6 10.4 21.5 7.6V18.4Q19.6 15.6 17 14.8M7.4 8.4V10M10.4 8.4V10M13.4 8.4V10`,
};

/** Trombone: the long slide and the bell. */
const Trombone: DotSpec = {
  d: `${dot(2.6, 17)}M5.2 17H18.6A2.6 2.6 0 0 0 18.6 11.8H7.2A2.6 2.6 0 0 1 7.2 6.6H13.4M15.6 5.6Q18.6 5 20.6 2.8V10Q18.6 8.2 15.6 7.6`,
};

/** Violin: hourglass body, f-hole dots, neck, and the bow beside it. */
const Violin: DotSpec = {
  d: bouts(10.2, 14.6, 90, -3.2, 3.2, 2.6, 4.2) + seg(10.2, 7.8, 10.2, 2.6) + dot(8.6, 17.8, 11.8, 17.8) + seg(19.6, 3, 16.4, 21),
};

/** Cello and double bass: big upright body, neck, f-hole dots. */
const Cello: DotSpec = {
  d: bouts(12, 12.6, 90, -3.2, 3.6, 3.2, 4.8) + seg(12, 5.4, 12, 2.4) + dot(10.3, 16.6, 13.7, 16.6),
};

/** Percussion: a pair of bongos. */
const Percussion: DotSpec = {
  d:
    ellipse(7.5, 9, 4.5, 1.8) +
    'M3 9V15.5A4.5 1.8 0 0 0 12 15.5V9' +
    ellipse(17.6, 11, 3.6, 1.5) +
    'M14 11V16.4A3.6 1.5 0 0 0 21.2 16.4V11' +
    dot(13, 19.6),
};

/** DJ: open-corner deck, platter with centre disc, tone arm. */
const DJ: DotSpec = {
  d: box(2.5, 4, 19, 16) + circle(10, 12, 4.6) + 'M17.6 7.2V13.6L15.6 15.6',
  solid: [[10, 12, 0.9]],
};

/** Any other instrument: an eighth note. */
const Other: DotSpec = {
  d: 'M11.2 17V3.6C13.6 4.4 16.4 6 16.6 9.4',
  solid: [[8.4, 17.4, 2.2]],
};

export const INSTRUMENT_GLYPHS = {
  guitar: Guitar,
  bass: Bass,
  drums: Drums,
  vocals: Vocals,
  keys: Keys,
  sax: Sax,
  trumpet: Trumpet,
  trombone: Trombone,
  violin: Violin,
  cello: Cello,
  percussion: Percussion,
  dj: DJ,
  other: Other,
} as const satisfies Record<string, DotSpec>;

export type InstrumentIconKey = keyof typeof INSTRUMENT_GLYPHS;

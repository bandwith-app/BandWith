import type { AreaModule } from './types';
import basics from './basics';
import gigs from './gigs';
import business from './business';
import together from './together';
import music from './music';
import people from './people';
import { liveV2Articles } from './liveV2';
import { plansArticles } from './plans';
import { scoresArticles } from './scores';
import { applySwitches, DOCS_SWITCHES, type SwitchedPart } from './switches';

/** Parts written ahead of a feature, shown only while their docs switch is on (./switches.ts). */
export const SWITCHED: SwitchedPart[] = [
  { switch: 'live-v2', area: 'music', articles: liveV2Articles },
  { switch: 'plans', area: 'basics', articles: plansArticles },
  { switch: 'scores', area: 'music', articles: scoresArticles },
];

/** The English areas as written, before the docs switches. */
export const ALL_AREAS: AreaModule[] = [basics, gigs, business, together, music, people];

/** The English areas, in the order they appear on the home page. Plain data (the static pages load it at build time). */
export const SOURCE: AreaModule[] = applySwitches(ALL_AREAS, SWITCHED, DOCS_SWITCHES);

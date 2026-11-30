import type { AreaText } from '../../types';
import basics from './basics';
import gigs from './gigs';
import business from './business';
import together from './together';
import music from './music';
import people from './people';
import { liveV2Texts } from './liveV2';
import { withTexts } from '../../switches';

const texts: AreaText[] = [basics, gigs, business, together, withTexts(music, 'live-v2', liveV2Texts), people];

export default texts;

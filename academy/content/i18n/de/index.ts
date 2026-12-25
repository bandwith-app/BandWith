import type { AreaText } from '../../types';
import basics from './basics';
import gigs from './gigs';
import business from './business';
import together from './together';
import music from './music';
import people from './people';
import { liveV2Texts } from './liveV2';
import { plansTexts } from './plans';
import { scoresTexts } from './scores';
import { withTexts } from '../../switches';

const texts: AreaText[] = [withTexts(basics, 'plans', plansTexts), gigs, business, together, withTexts(withTexts(music, 'live-v2', liveV2Texts), 'scores', scoresTexts), people];

export default texts;

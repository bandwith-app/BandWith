/**
 * The site's pages (English source files, relative to site/) and the shared
 * HTML they include. Used by site/vite.config.ts and site/test/i18n.test.ts.
 */
import { readFileSync } from 'fs';
import path from 'path';
import { GENERATED } from '../src/content/render';
import { withIcons } from '../src/look/icons';

export const SITE_ROOT = path.resolve(__dirname, '..');

export const PAGES: Record<string, string> = {
  home: 'index.html',
  app: 'app/index.html',
  community: 'community/index.html',
  agencies: 'agencies/index.html',
  calendarGigs: 'features/calendar-gigs/index.html',
  quotesContracts: 'features/quotes-contracts/index.html',
  money: 'features/money/index.html',
  rehearsalsPolls: 'features/rehearsals-polls/index.html',
  chat: 'features/chat/index.html',
  songs: 'features/songs/index.html',
  stage: 'features/stage/index.html',
  stagePlotRider: 'features/stage-plot-rider/index.html',
  people: 'features/people/index.html',
  privacy: 'features/privacy/index.html',
  devices: 'features/devices/index.html',
  get: 'get/index.html',
  faq: 'faq/index.html',
  pricing: 'pricing/index.html',
  bandManagementApp: 'band-management-app/index.html',
  compare: 'compare/index.html',
  compareBandhelper: 'compare/bandhelper/index.html',
  splitBandPay: 'guides/split-band-pay/index.html',
  songsInASetlist: 'guides/how-many-songs-in-a-setlist/index.html',
  stagePlotMaker: 'stage-plot-maker/index.html',
  setlistMaker: 'setlist-maker/index.html',
  freeTools: 'free-tools/index.html',
  guides: 'guides/index.html',
  templates: 'templates/index.html',
  techRider: 'templates/tech-rider/index.html',
  bandContract: 'templates/band-contract/index.html',
  bandInvoice: 'templates/band-invoice/index.html',
  startABand: 'guides/how-to-start-a-band/index.html',
  compareOnsong: 'compare/onsong/index.html',
  bringYourBand: 'bring-your-band/index.html',
  sheetMusicApp: 'sheet-music-app/index.html',
  whatsNew: 'whats-new/index.html',
  film: 'film/index.html',
  transposeASong: 'guides/transpose-a-song/index.html',
};

const read = (name: string) => readFileSync(path.resolve(SITE_ROOT, 'partials', `${name}.html`), 'utf8');

/**
 * <!--#name--> = a file in site/partials; <!--@name--> = generated from the channel list;
 * <!--@page:slug--> / <!--@page-head:slug--> = a channel page from content/pages/<slug>.ts.
 * (<!--@lang-switch--> is left for tools/i18n.ts, which knows the page.)
 */
const once = (html: string) =>
  html
    .replace(/<!--#([a-z-]+)-->/g, (_, name: string) => read(name))
    .replace(/<!--@([a-z-]+)(?::([a-z-]+))?-->/g, (m, name: string, arg?: string) => GENERATED[name]?.(arg) ?? m);
export const fillPartials = (html: string) => withIcons(once(once(html)));

/** A page's English HTML with its partials filled. */
export const englishPage = (rel: string) => fillPartials(readFileSync(path.resolve(SITE_ROOT, rel), 'utf8'));

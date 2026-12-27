/**
 * Addresses the site links to. The app keeps its definitive address
 * (src/lib/appUrl.ts); bandwith.app belongs to an unrelated product: never link to it.
 */
export const APP_URL = 'https://app.bandwith.fun';

/**
 * Web door: the app opens straight on Create account (?start=signup). Every
 * link to it says where on the site it was (`src`), so sign-ups can be told
 * apart by the spot that sent them. The app reads only `start`; `src` rides
 * along in the address (src/lib/authCallback.ts). A new spot goes in this list
 * first: test/conversion.test.ts refuses any other value on a page.
 */
export const SIGNUP_SPOTS = ['site-hero', 'site-nav', 'site-menu', 'site-get-web', 'site-get-ios', 'site-footer', 'site-poll', 'site-pricing', 'site-film',
  'tool-setlist', 'tool-stage-plot', 'tool-rider', 'tool-contract', 'tool-invoice', 'tool-setlist-link', 'tool-stage-plot-link'] as const;
export type SignupSpot = (typeof SIGNUP_SPOTS)[number];
export const signupUrl = (spot: SignupSpot) => `${APP_URL}/?start=signup&src=${spot}`;

/**
 * The quiet way in under a "Start free" that leads to a store (core/startDoor.ts): shown only then
 * (html[data-store], look/frame.css). On a computer the button is the browser already.
 */
export const viaWeb = (spot: SignupSpot, words = 'or use it in your browser') => `<a class="viaweb" href="${signupUrl(spot).replace('&', '&amp;')}">${words}</a>`;

/** The free tools that lead to the app after a file or a copy, and over a sheet opened from a link (ui/maker/invite.ts). */
export type ToolSpot = Extract<SignupSpot, `tool-${string}`>;
export type Tool = 'setlist' | 'stage-plot' | 'rider' | 'contract' | 'invoice';

/**
 * Can the app take a setlist along at sign-up? ON since 2.0, the first app that reads it. On, the setlist maker's card and strip say "Bring this setlist with
 * you", and their button opens
 *   https://app.bandwith.fun/?start=signup&src=tool-setlist#setlist=<code>
 * with the code of a shared link (ui/setlistMaker/model.ts, encode), written at
 * the click from the list as it is then. Off, no page says it.
 */
export const SETLIST_HANDOFF_LIVE: boolean = true;

/**
 * The parts of a MusicXML score (a part for each player, the bar that lights up). ON since 2.0: the app shows them to
 * everybody. It goes with the Academy's switch `scores` (academy/content/switches.json), and
 * test/sheet-music.test.ts refuses one without the other. Off, no page says it.
 */
export const SCORES_LIVE: boolean = true;

/** "Try it first, no account": the Live demo, landing on "You lead. They follow." with the demo under it (content/pageRender.ts, id="try"). */
export const STAGE_DEMO_URL = '/features/stage/#try';

/**
 * "Made by": who is behind BandWith, next to the trust line on the Get page.
 * OFF until the owner fills it in: set the three slots and turn `on` to true.
 *   name     the person's name, as they sign                    e.g. "Name Surname"
 *   role     what they do, after a comma, lower case            e.g. "bass player in a wedding band"
 *   contact  an email address (becomes a mailto: link) or an https:// address
 * It renders as "Made by <name>, <role>. Write to me: <contact>" (content/render.ts,
 * madeBy). The sentence has its Italian and Spanish; a role written in English
 * needs its own key in src/i18n/dict/it.json and es.json, or it stays in English.
 * With `on` false, or any slot empty, nothing is written on the page.
 */
export type MadeBy = { on: boolean; name: string; role: string; contact: string };
export const MADE_BY: MadeBy = { on: false, name: '', role: '', contact: '' };

/**
 * The Academy (user guide, 6 languages) inside the app's deployment. The site
 * links its static pages, one per language and article (/academy/<lang>/ and
 * /academy/<lang>/a/<id>/): they are the ones search engines index. The bare
 * /academy/ is the app shell (noindex) and a #/a/<id> link is only a fragment
 * of it. Written here in English; on /it/ and /es/ i18n/langs.ts swaps the
 * language (localizeHref).
 */
export const ACADEMY_HOME = `${APP_URL}/academy/`;
export const ACADEMY_GUIDE = `${ACADEMY_HOME}en/`;
export const academyArticle = (id: string) => `${ACADEMY_HOME}en/a/${id}/`;

/** Academy captures, served at /shots/ (see site/vite.config.ts). */
export type ShotDevice = 'phone' | 'tablet' | 'web' | 'duoClosed' | 'duoBook' | 'duoLaptop';
export const shot = (id: string, device: ShotDevice = 'phone') => `/shots/${id}@${device}.webp`;
/** Pixel size of a capture on each device (academy/scripts: every capture of a device has the same size). */
export const SHOT_SIZE: Record<ShotDevice, [width: number, height: number]> = {
  phone: [780, 1688], tablet: [1600, 1112], web: [1800, 1125], duoClosed: [780, 1135], duoBook: [1600, 1126], duoLaptop: [900, 1280],
};


/** Android door: the Google Play listing of the Play build (the GitHub APK is retired: docs/plans/apk-to-play.md). */
export const PLAY_URL = 'https://play.google.com/store/apps/details?id=fun.bandwith.app';

/**
 * The Play listing with an install referrer, so Play Console and Firebase can tell
 * which site link brought the install (same keys as the smart banner's link, src/lib/storeBanner.ts).
 */
export const playUrlFrom = (medium: string, content: string): string =>
  PLAY_URL + '&referrer=' + encodeURIComponent(`utm_source=bandwith_web&utm_medium=${medium}&utm_content=${content}`);

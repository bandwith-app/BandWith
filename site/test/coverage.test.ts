import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { PAGES } from '../src/content/pages';
import { ANSWERS, HOME_ANSWERS } from '../src/content/answers';
import { CHANNELS } from '../src/content/features';
import { FRAGMENTS } from '../src/content/fragments';
import { BY_ID } from '../../academy/content';

/**
 * What the app does, the site says. Each row is a feature that shipped (or is on
 * main) and the words the site uses for it, on the page where a musician looks
 * for it. Labels are the app's own (see the Academy articles).
 */
const SITE = path.resolve(__dirname, '..');
/** What a channel page says: its content, the fragments it draws and the questions at its end. */
const drawn = (slug: string) =>
  PAGES[slug].details.featured.map((f) => ('fragment' in f.ui ? FRAGMENTS[f.ui.fragment].html.replace(/<[^>]+>/g, ' ') : '')).join(' ');
const text = (slug: string) => JSON.stringify(PAGES[slug]) + drawn(slug) + JSON.stringify(ANSWERS[slug] ?? []);
const home = readFileSync(path.join(SITE, 'index.html'), 'utf8');
const get = readFileSync(path.join(SITE, 'get/index.html'), 'utf8');

const FEATURES: [string, string, RegExp[]][] = [
  // Release 2.0.
  ['My songs and your own version of a song', 'songs', [/Make my version/, /My songs/, /D \+2/]],
  ['a key for one setlist', 'songs', [/another key in this setlist only/]],
  ['Play setlist, song after song', 'songs', [/Play setlist/, /next one starts by itself/]],
  ['My pencil, on the words, the chart and the pages', 'songs', [/My pencil/, /draw with a finger/, /score’s pages/]],
  ['the pages of a score, in order, following the song’s words or chart', 'songs', [/up to 40 pages/, /song’s words or chart are in BandWith too.*the pages follow/]],
  ['the pages and the big chords in Live', 'stage', [/A PDF or your photos.*move with the song’s words or chart/, /Big chords/]],
  ['whose turn a quote is, and a change after the yes', 'quotes-contracts', [/quotes that wait for you/, /what differs from what the client accepted/]],
  ['the calendar opens on the month, the gig on its next step', 'calendar-gigs', [/opens on the whole month/, /One next step/]],
  ['what a sub gets after a yes', 'privacy', [/that gig’s setlist/]],
  // Release 2.2.
  ['Ask to practice', 'songs', [/Ask to practice/, /sees who has practiced/, /suggests it/]],
  ['the band’s marks', 'songs', [/An admin can also write for the whole band/, /only admins change it/]],
  ['sets with a name, and spares', 'songs', [/give them a name and keep a few spares/]],
  ['the lock in Live', 'stage', [/only the music stays open/, /own unlock/]],
  ['Next and Prev held while a song plays, and the end of a song', 'stage', [/While a song plays you hold Next or Prev/, /End of the song/, /From the top/]],
  ['one link for the whole band', 'people', [/Invite the band/, /works for 30 days/, /turn it off/]],
  ['rehearsal timer and summary (#207)', 'rehearsals-polls', [/Start rehearsal/, /Pause/, /Rehearsal summary/]],
  ['rehearsal notes, mark now, write later (#209)', 'rehearsals-polls', [/\bMark\b/, /To write/]],
  ['To practice, and the open notes at the next rehearsal (#211)', 'rehearsals-polls', [/To practice/, /each open note sits under its song/]],
  ['one push when a rehearsal ends (#212)', 'rehearsals-polls', [/one push/i]],
  ['a note on a lyric line (#225)', 'songs', [/Note for me/, /Note for the band/]],
  ['From rehearsals on the song page (#211)', 'songs', [/From rehearsals/, /Set on the song/]],
  ['music symbols in charts (#228)', 'songs', [/What each sign in a chord chart means/, /coda/i]],
  ['Playback (#223, #243)', 'stage', [/Playback plays the songs/, /Audio ready/, /Now playing/]],
  ['full screen (#228)', 'stage', [/Full screen/]],
  ['pedals (#236)', 'stage', [/page-turner pedal/i]],
  // The new Live (live_v2, on in production): Full screen keeps the strip and the big buttons; there is no Song only.
  ['Full screen, same screen (new Live)', 'stage', [/Full screen gives the song the whole display/, /The strip and the big buttons stay/]],
  ['calendar sync for everyone (#220)', 'calendar-gigs', [/Calendar sync/, /Apple/, /Google/, /Outlook/, /Add to calendar/]],
  ['venue search finds venues by name (#222)', 'calendar-gigs', [/by name/]],
  ['pending invites (#224)', 'people', [/Invited/, /Send again/, /Cancel invite/]],
  ['final balance (#229)', 'quotes-contracts', [/FINAL BALANCE/, /Mark received/, /Mark as paid/, /Stripe/]],
  ['opt-in usage statistics in the apps (#238)', 'privacy', [/Anonymous usage statistics/]],
  // Release d3515141 (11-22). Labels as the app shows them (src/lib/i18n, English source).
  ['the beat light over Bluetooth (#274)', 'stage', [/same beat light over Bluetooth/]],
  ['live without signal: say yes once (#267, #269)', 'stage', [/Say yes once/, /next 7 days/]],
  ['who is ready offline, Remind (#269)', 'stage', [/Offline: 4 of 5 members ready/, /Remind/]],
  ['changes wait for signal (#270, #271)', 'devices', [/changes waiting for signal/, /Band › You & settings › App settings › Offline & sync/, /next 7 days/, /Wi-Fi only/]],
  ['count-in (#290), over Bluetooth too (#311)', 'stage', [/tap Play/, /count-in/, /Vibrate on every beat/, /Sound in headphones/]],
  ['the song plays on every phone (new Live)', 'stage', [/chord to play now lights up on its beat/, /line being sung is tinted/, /Up next/]],
  ['the new Live screen: strip, look and come back, Options', 'stage', [/Live opens on the song/, /Tap the strip for the whole setlist/, /Back now/, /after 8 seconds/, /In Options, for rehearsals/, /Prev, Play or Following, Next/, /The leader also has Stop, held/]],
  ['voice parts (#264, #266)', 'songs', [/Lead, 2nd voice, Backing, All or Spoken/, /with My part/, /who sings what/, /each singer gets a color/]],
  ['voice parts on stage (#264)', 'stage', [/My part dims the rest/, /Everyone shows it all/, /2nd voice, Backing, All and Spoken/]],
  ['song tempo fields for the stage (#272)', 'songs', [/time signature/, /count-in of 1 or 2 bars/]],
  ['date on hold (#294)', 'quotes-contracts', [/Possible gig, with I’m free and I can’t/, /I’m free/, /I can’t/, /No client, no fee/]],
  ['one date of a repeating rehearsal (#297)', 'rehearsals-polls', [/Cancel this date/, /Delete the whole series/]],
  ['error reports, on by default (#277)', 'privacy', [/Send crash reports/, /on by default/i, /no name, email or account id/i, /14 days/, /Firebase Crashlytics only with that yes/]],
  // Since 1.2.0 the copies hold what was opened, contracts too: what stays true is where they are and when they go (#803, #805).
  ['the hold is private, the offline copies stay on the device (#294, #803)', 'privacy', [/Possible gig – keep the date free/, /is kept on this device/, /Sign out and BandWith takes the copies off/]],
];

/**
 * Since "The small things" became three panels and one line per item (2026-11),
 * the page keeps the capability and the Guide keeps the steps. For these, the
 * page still names the feature (above) and links the article that has the detail.
 */
const IN_THE_GUIDE: [string, string, string, RegExp[]][] = [
  ['turning the stage manager on (#223)', 'stage', 'stage-manager', [/Playback: run the tracks from here/]],
  ['stage manager audio ahead of the gig (#246)', 'stage', 'stage-manager', [/Audio on this device/, /Download audio/, /Try again/, /3 days before a confirmed gig/]],
  ['the click over Bluetooth (#274)', 'stage', 'stage-click', [/Bluetooth/]],
  ['say yes once (#267)', 'stage', 'live-mode-offline', [/\*\*Download\*\*|From now on it downloads by itself/]],
  ['the count-in over Bluetooth and in a browser (#311)', 'stage', 'count-in', [/Bluetooth/, /same beat/, /in a browser/]],
  ['the new Live: the screen, leading, looking at another song, Options', 'stage', 'live-v2-screen', [/Prev/, /Play/, /Next/]],
  ['looking at another song comes back by itself', 'stage', 'live-v2-follow-the-leader', [/Back now/, /8 seconds/]],
  ['the beat light and the count-in live in Options', 'stage', 'live-v2-options', [/For rehearsals/, /Beat light/, /Count-in/]],
];

/** What the app no longer does (or never did): these words must not come back. */
const GONE: [string, RegExp][] = [
  // 2.0: names the app no longer shows.
  ['Data insights, Band members, Scheduling mode, Save & share', /Data insights|Band members|Scheduling mode|Schedule directly|Save & share|Confirm & create event|None work\b|Client confirmation|Quote history/],
  // ("in a browser it needs the internet" is true of the count-in and stays.)
  ['the click needs the internet (#274)', /click needs the internet|BPM, and needs the internet|isn’t sent over Bluetooth/],
  ['open the gig once while online is the whole story (#267)', /Open the gig once while online/],
  ['Ask the lineup now switch (#294)', /Ask the lineup|availability check|when you ask the lineup/],
  ['a strip that syncs (#271)', /wait in a strip|sync when the connection comes back/],
  ['the count-in needs a connection (#311)', /count-in needs a connection|only the leader’s phone shows|Only the count-in needs/],
  // 12-13: the site says only what BandWith is today (site/test/site-truth.test.ts has the rest).
  ['the old Live: Count in, Follow leader, Follow the tempo, Song only, the run of show on top', /Count in\b|Follow leader|Following leader|Follow the tempo|Song only|[Rr]un of show|Floor wedge/],
  ['the old Home and payouts: Action center, the paid switches, a deputy paid in BandWith', /Action center|MARK ALL AS PAID|Mark all as paid|Review payouts|View payout|View Analytics|ticks? (each|them|off)/],
  ['the web has no offline at all', /No Bluetooth or Live offline|Live offline on stage|for Live offline|no setlists downloaded ahead/],
];

describe('the site covers the app', () => {
  for (const [what, slug, words] of FEATURES) {
    it(`${slug}: ${what}`, () => {
      const t = text(slug);
      expect(words.filter((w) => !w.test(t)).map(String)).toEqual([]);
    });
  }

  for (const [what, slug, id, words] of IN_THE_GUIDE) {
    it(`${slug} links the Guide article with: ${what}`, () => {
      expect(PAGES[slug].learn.map((l) => l.id), `${slug} → ${id}`).toContain(id);
      const article = JSON.stringify(BY_ID.get(id));
      expect(words.filter((w) => !w.test(article)).map(String)).toEqual([]);
    });
  }

  // The old home's "one night" told these two; the new site keeps them on their feature pages.
  it('the rehearsal notes and Playback are on their pages', () => {
    expect(text('rehearsals-polls')).toMatch(/To practice/);
    expect(text('stage')).toMatch(/"title":"Playback"/);
  });

  it('get: the data question says the app statistics are opt-in', () => {
    expect(get).toMatch(/Who sees my data\?[\s\S]*?anonymous usage statistics/i);
  });

  it('get: the data question names the error reports and how to switch them off (#277)', () => {
    const answer = /Who sees my data\?<\/summary><p>([\s\S]*?)<\/p>/.exec(get)?.[1] ?? '';
    expect(answer).toMatch(/error report/);
    expect(answer).toMatch(/no name, email or account id/);
    expect(answer).toMatch(/switch that off in the app\./);
  });

  for (const [what, re] of GONE) {
    it(`no page, answer or door says: ${what}`, () => {
      const all = Object.keys(PAGES).map(text).join('\n') + JSON.stringify(ANSWERS) + JSON.stringify(HOME_ANSWERS) + JSON.stringify(CHANNELS) + home + get;
      expect(all).not.toMatch(re);
    });
  }

  it('the answers cover the release: offline setlists, count-in, follow the tempo, voice parts, the hold, error reports', () => {
    const a = (slug: string) => ANSWERS[slug].map((x) => `${x.q} ${x.a}`).join(' ');
    expect(HOME_ANSWERS.map((x) => x.a).join(' ')).toMatch(/setlists of your next 7 days/);
    expect(a('stage')).toMatch(/next 7 days/);
    expect(a('stage')).toMatch(/taps Play/);
    expect(a('stage')).toMatch(/Stop ends it on every phone: held while the song plays, a tap during the count-in/);
    expect(a('stage')).toMatch(/Moving highlight/);
    expect(a('songs')).toMatch(/with My part/);
    expect(a('quotes-contracts')).toMatch(/Possible gig row under Your turn/);
    expect(a('privacy')).toMatch(/Send crash reports/);
    expect(a('rehearsals-polls')).toMatch(/delete one date or the whole series/);
  });
});

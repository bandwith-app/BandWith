/**
 * The site says and shows only what BandWith is today (owner's rule, 12-13).
 * Each block is one finding of the 12-13 audit of bandwith.fun: the test fails
 * on the old claim. Where it can, it reads the app's own strings
 * (src/lib/i18n: the English text is the key) instead of a copy of them, so a
 * label renamed in the app turns the site red.
 */
import { describe, expect, it, test } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import path from 'path';
import { JSDOM } from 'jsdom';
import APP_IT from '../../src/lib/i18n/locales/it';
import APP_ES from '../../src/lib/i18n/locales/es';
import { STORE_SWITCHES_GUESS } from '../../src/lib/storeBanner';
import { it as IT } from '../src/i18n/dict/it';
import { es as ES } from '../src/i18n/dict/es';
import { ANSWERS, HOME_ANSWERS } from '../src/content/answers';
import { PAGES } from '../src/content/pages';
import { CHANNELS } from '../src/content/features';
import { answerHtml, byIos, operatingSystems, IOS_LIVE } from '../src/content/store';
import { englishPage } from '../tools/pages';
import { finalizePage } from '../tools/i18n';
import { llmsFullTxt } from '../tools/seo';
import { TABS } from '../src/ui/demos/songs';
import { MUSICIANS } from '../src/ui/demos/money';
import { LIGHT_SAYS, memberButton, memberStatus, leaderStatus, initialState, memberStep, memberOwn, setOnline } from '../src/ui/stageModel';
import REGIONS from '../src/content/regions.json';

const SITE = path.resolve(__dirname, '..');
const read = (rel: string) => readFileSync(path.join(SITE, rel), 'utf8');
const APP: Record<string, Record<string, string>> = { it: APP_IT as Record<string, string>, es: APP_ES as Record<string, string> };
const DICT: Record<string, Record<string, string>> = { it: IT, es: ES };
/** A label the app has: the English text is a key of its dictionaries (with or without a |context). */
const inApp = (label: string) => Object.keys(APP.it).some((k) => k === label || k.startsWith(`${label}|`));
const built = (rel: string, lang: 'en' | 'it' | 'es' = 'en') => finalizePage(englishPage(rel), rel, lang);
const textOf = (html: string) => new JSDOM(html).window.document.body.textContent!.replace(/\s+/g, ' ');

const stage = JSON.stringify(PAGES.stage);
const stageDemo = read('src/ui/stageDemo.ts') + read('src/ui/stageModel.ts') + read('src/content/demos/stage.ts');
const moneyDemo = read('src/ui/demos/money.ts') + read('src/content/demos/money.ts');
const money = JSON.stringify(PAGES.money);
const answers = JSON.stringify(ANSWERS) + JSON.stringify(HOME_ANSWERS);
const get = read('get/index.html');
const home = read('index.html') + read('src/content/homeData.ts') + read('partials/live.html') + read('src/look3d/home-more.ts');

describe('finding 1: the Live page and its demo are the new Live (live_v2, on in production)', () => {
  // What the demo's phones write, as StageV2.tsx writes it.
  const LABELS = ['Following', 'Back now', 'Stay here', 'Looking', 'On your own', 'Follow', 'Options', 'For rehearsals', 'Connection', 'Beat light', 'Skip', 'Bring back', 'Count-in', 'Prev', 'Next', 'Stop', 'Play', 'Last song', 'Offline · Bluetooth',
    // 2.2: Prev and Next are held while a song plays, its end, and the members' beat light.
    'Hold to change song', 'While a song plays, hold to change song, or pick it in the setlist.', 'End of the song', 'From the top', 'End of the setlist', 'Light', 'Hidden'];

  it('every label of the demo is a label of the app', () => {
    expect(LABELS.filter((l) => !inApp(l))).toEqual([]);
    for (const l of LABELS) expect(stageDemo, l).toContain(l);
    // The sentences around a value: "Auto in 8 s", "Count-in · 100 BPM".
    expect(inApp('Auto in {n} s') && inApp('Count-in · {bpm} BPM')).toBe(true);
    expect(stageDemo).toMatch(/Auto in \$\{seconds\} s/);
    expect(stageDemo).toMatch(/Count-in · \$\{song\.bpm\} BPM/);
  });

  it('the phones say what the app says: Following, Looking with Back now, On your own with Follow', () => {
    const s0 = initialState();
    expect(leaderStatus(s0).label).toBe('Leading');
    expect([memberStatus(s0, s0.members[0]).label, memberButton(s0.members[0])]).toEqual(['Following', 'Following']);
    const look = memberStep(s0, 'sara', 1);
    expect([memberStatus(look, look.members[0]).label, memberButton(look.members[0])]).toEqual(['Looking', 'Back now']);
    const own = memberOwn(look, 'sara');
    expect([memberStatus(own, own.members[0]).label, memberButton(own.members[0])]).toEqual(['On your own', 'Follow']);
    expect(leaderStatus(setOnline(s0, false)).label).toBe('Offline · Bluetooth');
  });

  for (const lang of ['it', 'es'] as const) {
    it(`${lang}: the demo's labels read as in the app`, () => {
      // "Play" is Play in every language of the app (key "Play|live"): the demo leaves it alone.
      expect(APP[lang]['Play|live']).toBe('Play');
      expect(stageDemo).toContain('<b data-i18n-skip>Play</b>');
      for (const l of ['Following', 'Back now', 'Stay here', 'Looking', 'On your own', 'Follow', 'Options', 'For rehearsals', 'Connection', 'Last song', 'Offline · Bluetooth']) {
        expect(DICT[lang][l], l).toBe(APP[lang][l]);
      }
      expect(DICT[lang]['Auto in {n} s']).toBe(APP[lang]['Auto in {n} s']);
      for (const l of ['Hold to change song', 'While a song plays, hold to change song, or pick it in the setlist.', 'End of the song', 'From the top', 'End of the setlist', 'Hidden']) {
        expect(DICT[lang][l], l).toBe(APP[lang][l]);
      }
      expect(DICT[lang].Light).toBe(APP[lang]['Light|beat']);
      for (const l of Object.values(LIGHT_SAYS)) expect(DICT[lang][`${l} · {n} BPM`], l).toBe(`${APP[lang][l]} · {n} BPM`);
      expect(DICT[lang]['Count-in · {n} BPM']).toBe(APP[lang]['Count-in · {bpm} BPM'].replace('{bpm}', '{n}'));
    });
  }

  it('nothing of the old Live is left: Count in, Follow leader, Follow the tempo, Song only, the run of show, the floor wedge', () => {
    const old = /Count in\b|Follow(ing)? leader|Follow the tempo|Song only|[Rr]un of show|Floor wedge|taps Start\b/;
    for (const [what, s] of Object.entries({ stage, stageDemo, answers, home, devices: JSON.stringify(PAGES.devices), fragments: read('src/content/fragments.ts'), hero: read('src/content/heroUi.ts'), pads: read('src/look3d/features.ts') })) {
      expect(s, what).not.toMatch(old);
    }
  });

  it('says how the new Live works: opens on the song, Play, a look that comes back, the click in Options', () => {
    expect(stage).toMatch(/Live opens on the song/);
    expect(stage).toMatch(/tap Play/);
    expect(stage).toMatch(/after 8 seconds the screen goes back to the band by itself/);
    expect(stage).toMatch(/In Options, for rehearsals/);
    expect(stage).toMatch(/Prev, Play or Following, Next/);
    // Stop has its own place, for who leads, and is held (Dec 27): no "three buttons" any more, and Play is never Stop.
    for (const s of [stage, stageDemo, answers, read('src/content/heroUi.ts')]) expect(s).not.toMatch(/three (big )?buttons|Play or Stop/);
    expect(stage).toMatch(/Hold Stop to end it for the whole band/);
    expect(stageDemo).toMatch(/data-act="stop"/);
    for (const lang of ['it', 'es'] as const) expect(DICT[lang]['Hold to stop']).toBe(APP[lang]['Hold to stop']);
    for (const l of ['Live', 'The band follows your screen', 'Moving highlight', 'Up next', 'Back now']) expect(inApp(l), l).toBe(true);
    // The Academy articles of the new Live are the ones linked.
    expect(PAGES.stage.learn.map((l) => l.id)).toEqual(expect.arrayContaining(['live-v2-screen', 'live-v2-lead-a-song', 'live-v2-follow-the-leader', 'live-v2-options']));
    expect(PAGES.stage.learn.map((l) => l.id)).not.toContain('follow-the-tempo');
  });

  it('no page shows a capture of the old Live', () => {
    const OLD = ['music-stage', 'stage-follow-tempo', 'stage-offline-banner', 'music-song-only', 'stage-mode'];
    const shots = [
      ...Object.values(REGIONS as Record<string, { shot: string }>).map((r) => r.shot),
      ...[...(read('src/content/featurePage.ts') + read('tools/seo.ts') + read('src/content/demos/stage.ts')).matchAll(/['"/]([a-z0-9-]+)(?:@|['"], ['"]duoLaptop)/g)].map((m) => m[1]),
    ];
    expect(shots.filter((s) => OLD.includes(s))).toEqual([]);
    expect(read('tools/seo.ts')).toContain("['home', 'gig', 'live']"); // the 2.0 pictures of the home (12-26)
  });

  it('on Songs each step stands over its own capture: the pictures are found by position', () => {
    const cut = REGIONS as Record<string, { shot: string }>;
    PAGES.songs.flow.steps.forEach((s, i) => expect(cut[`songs/${i}`].shot, s.title).toBe(s.shot));
  });
});

describe('findings 2, 3, 4: Home says Your turn, payouts go Mark as sent, Sent, Received, and deputies are not paid in BandWith', () => {
  it('the money demo writes the app’s labels', () => {
    const LABELS = ['Payouts due', 'Still to collect', 'Request balance', 'The client', 'Not paid yet', 'The client hasn’t paid yet. Mark the payment, then pay the band.',
      'Mark as sent', 'Received', 'Not received yet', 'Tap when the money has arrived.', 'Nothing needs you right now', 'Confirm', 'Money', 'Your fee', 'Band fee'];
    expect(LABELS.filter((l) => !inApp(l))).toEqual([]);
    for (const l of LABELS) expect(moneyDemo.replace(/&amp;/g, '&'), l).toContain(l);
    for (const k of ['Your turn · {count}', "You're owed {amount}", '{amount} sent to you', '{amount} to {count}', 'MUSICIANS · {paid} RECEIVED OF {total}', 'MUSICIANS · {sent} SENT · {paid} RECEIVED OF {total}', 'PAYOUTS DUE · {count}']) expect(inApp(k), k).toBe(true);
    expect(moneyDemo).toMatch(/Your turn · 1/);
    expect(moneyDemo).toMatch(/You’re owed \$\{usd\(sara\.fee\)\}/);
  });

  for (const lang of ['it', 'es'] as const) {
    it(`${lang}: the payout labels read as in the app`, () => {
      for (const l of ['Payouts due', 'Still to collect', 'Request balance', 'The client hasn’t paid yet. Mark the payment, then pay the band.', 'Mark as sent', 'Received', 'Not received yet', 'Tap when the money has arrived.', 'Nothing needs you right now', 'Confirm']) {
        expect(DICT[lang][l], l).toBe(APP[lang][l]);
      }
      expect(DICT[lang]['The client · Not paid yet']).toBe(`${APP[lang]['The client']} · ${APP[lang]['Not paid yet']}`);
      expect(DICT[lang]['Your turn · {n}']).toBe(APP[lang]['Your turn · {count}'].replace('{count}', '{n}'));
      expect(DICT[lang]['You’re owed {usd}']).toBe(APP[lang]["You're owed {amount}"].replace('{amount}', '{usd}'));
    });
  }

  it('no Action center, no switches to tick, no MARK ALL AS PAID, no View payout, no View Analytics', () => {
    const old = /Action center|MARK ALL AS PAID|Mark all as paid|Review payouts|View payout|View Analytics|tick(s|ed)? (each|them|off)|togglePaid|markAllPaid/;
    for (const [what, s] of Object.entries({ money, moneyDemo, answers, home, channels: JSON.stringify(CHANNELS), hero: read('src/content/heroUi.ts') })) expect(s, what).not.toMatch(old);
    expect(money).toMatch(/Your turn on Home shows Payouts due/);
    expect(money).toMatch(/Sent until the musician taps Received\./);
    // The client pays first: nobody can be marked as paid before (12-26, 2.0).
    expect(money).toMatch(/Until the client has paid, Home says Still to collect/);
    expect(money + moneyDemo).not.toMatch(/Payouts locked|SHARES LOCKED|shares stay locked/);
    expect(money).toMatch(/Analytics, at the bottom of Home/);
  });

  it('no deputy in the payouts: the demo, the drawn screen and the pads pay the five members', () => {
    expect(MUSICIANS.map((m) => m.id)).toEqual(['leo', 'sara', 'nico', 'tom', 'lena']);
    expect(moneyDemo).not.toMatch(/Ivo|[Dd]eputy/);
    expect(/money: \[.*\]/.exec(read('src/look3d/features.ts'))![0]).not.toMatch(/Ivo/);
    const hero = read('src/content/heroUi.ts');
    expect(hero.slice(hero.indexOf('  money: {'), hero.indexOf("  'rehearsals-polls': {"))).not.toMatch(/Ivo|Deputy|\bSubs?\b/);
    // A deputy's column on the money page: the fee offered, never a payout.
    expect(PAGES.money.roles.lead).toMatch(/a sub sees the fee offered/);
  });
});

describe('finding 5: the band page is coming, not here', () => {
  it('no button or line says the page can be made today', () => {
    expect(home).not.toMatch(/Make your page|Your page, May 15|Songs on your page|and your page find out/);
    expect(home).not.toMatch(/your band’s own page|Your page/); // 12-26: off the home until it exists (previews.test.ts)
  });
});

describe('findings 6, 9: the Get page', () => {
  const doc = new JSDOM(get).window.document;
  const web = doc.querySelector('#web')!.textContent!.replace(/\s+/g, ' ');

  it('the web door never says the browser has no offline: a gig you opened stays readable', () => {
    expect(web).not.toMatch(/No Bluetooth or Live offline|Live offline/);
    expect(web).toMatch(/No Bluetooth, no automatic download/);
    expect(JSON.stringify(PAGES.devices)).toMatch(/A gig you opened stays readable offline/);
    expect(JSON.stringify(PAGES.devices)).not.toMatch(/no setlists downloaded ahead/);
    expect(answers).toMatch(/a browser keeps a gig you opened readable/);
  });

  it('joining a band: after sign-up you see the invite and tap Join', () => {
    expect(inApp('Join')).toBe(true);
    expect(get).toMatch(/You’ll see your band’s invite: tap Join\./);
    expect(get).not.toMatch(/You land straight in your band/);
    for (const lang of ['it', 'es'] as const) {
      const a = DICT[lang]['Ask your admin for the invite, then sign up with the email it was sent to. You’ll see your band’s invite: tap Join.'];
      expect(a, lang).toContain(APP[lang].Join);
    }
  });

  it('a chat message typed offline waits, as the app says', () => {
    expect(inApp('Waiting for connection')).toBe(true);
    expect(JSON.stringify(PAGES.devices)).toMatch(/A chat message typed offline waits: Waiting for connection\./);
  });
});

describe('finding 10: what the site says about the Apple app follows the ios store switch', () => {
  it('the operating systems of the JSON-LD: Apple’s only while the switch is on', () => {
    expect(operatingSystems(false)).toBe('Android, Web');
    expect(operatingSystems(true)).toBe('iOS, iPadOS, Android, Web');
    expect(IOS_LIVE).toBe(STORE_SWITCHES_GUESS.ios);
    for (const rel of ['index.html', 'get/index.html', 'features/devices/index.html']) {
      const html = built(rel);
      const graph = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)![1])['@graph'] as { '@type': string | string[]; operatingSystem?: string }[];
      const app = graph.find((n) => [n['@type']].flat().includes('SoftwareApplication'))!;
      expect(app.operatingSystem, rel).toBe(operatingSystems(STORE_SWITCHES_GUESS.ios));
      expect(/iOS|iPadOS/.test(app.operatingSystem!), rel).toBe(STORE_SWITCHES_GUESS.ios);
    }
  });

  it('a sentence about Apple is written twice, and only the one the switch says goes out once the app is in the App Store', () => {
    expect(byIos('soon', 'live', 'p', false)).toBe('<p data-ios="soon">soon</p><p data-ios="live" hidden>live</p>');
    expect(byIos('soon', 'live', 'p', true)).toBe('<p data-ios="soon" hidden>soon</p><p data-ios="live">live</p>');
    expect(answerHtml({ a: 'one' })).toBe('<p>one</p>');
    for (const rel of ['index.html', 'get/index.html', 'features/devices/index.html', 'faq/index.html']) {
      const d = new JSDOM(built(rel)).window.document;
      const els = [...d.querySelectorAll('[data-ios]')];
      expect(els.length, rel).toBeGreaterThan(0);
      for (const el of els) expect(el.hasAttribute('hidden'), `${rel} ${el.getAttribute('data-ios')}`).toBe((el.getAttribute('data-ios') === 'live') !== STORE_SWITCHES_GUESS.ios);
      expect(d.querySelectorAll('[data-ios="soon"]').length > 0, rel).toBe(!STORE_SWITCHES_GUESS.ios);
    }
  });

  it('the devices answer, the footer and the first step each have both states, so the flip needs no copy edit', () => {
    const q = ANSWERS.devices.find((x) => x.aLive && /apps? for phones/.test(x.q))!;
    expect(q.a).toMatch(/Apple app is on its way to the App Store/);
    expect(q.aLive).toMatch(/and for Apple ones/);
    expect(read('index.html')).toMatch(/<span data-ios="soon">Web · Android · Apple soon<\/span><span data-ios="live" hidden>Web · Android · Apple<\/span>/);
    expect(get).toMatch(/<p data-ios="soon">Web: it opens in your browser\. Android phone or tablet: install BandWith from Google Play/);
    expect(get).toMatch(/<p data-ios="live" hidden>Web: it opens in your browser\. Phone or tablet: install BandWith from your app store/);
  });

  it('crawlers read the state the switch has: the FAQ markup and llms-full.txt', () => {
    const html = built('faq/index.html');
    const graph = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)![1])['@graph'] as { mainEntity?: { name: string; acceptedAnswer: { text: string } }[] }[];
    const qa = graph.flatMap((n) => n.mainEntity ?? []).find((x) => x.name === 'Is there a BandWith app for phones and tablets?')!;
    const q = ANSWERS.devices.find((x) => x.aLive && /apps? for phones/.test(x.q))!;
    expect(qa.acceptedAnswer.text).toBe(STORE_SWITCHES_GUESS.ios ? q.aLive : q.a);
    const full = llmsFullTxt([{ rel: 'features/devices/index.html', html: built('features/devices/index.html') }]);
    expect(full.includes('and for Apple ones')).toBe(STORE_SWITCHES_GUESS.ios);
    expect(full.includes('on its way to the App Store')).toBe(!STORE_SWITCHES_GUESS.ios);
  });

  // Do Not Disturb on Apple devices: the steps are in the Apple app, so nobody is promised them before it is out.
  it('quiet during Live: the steps for Apple devices are promised only once the Apple app is out', () => {
    const q = ANSWERS.stage.find((x) => /calls and notifications/.test(x.q))!;
    expect(q.a).toMatch(/In the Android app, allow it once.*On Apple phones and tablets and on a computer, turn on Do Not Disturb yourself\. Alarms still ring\.$/);
    expect(q.aLive).toMatch(/BandWith shows how to make a Focus just for it, once: your Do Not Disturb stays as it is/);
    // What the app can't silence: Android lets through what the person let through, up to Android 14.
    for (const a of [q.a, q.aLive!]) expect(a).toMatch(/^From version 2\.0, BandWith’s own notifications wait in the inbox while you play\. .*On Android 10 to 14, an app you let through still rings\./);
    const steps = /how to make a Focus|shows you how/;
    for (const rel of ['features/stage/index.html', 'faq/index.html']) {
      const html = built(rel), d = new JSDOM(html).window.document;
      const shown = [...d.querySelectorAll('[data-ios]:not([hidden])')].map((e) => e.textContent).join(' ');
      expect(shown, rel).toMatch(STORE_SWITCHES_GUESS.ios ? steps : /In the Android app, allow it once/);
      d.querySelectorAll('[data-ios="live"]').forEach((e) => e.remove());
      expect(d.documentElement.textContent, rel).not.toMatch(STORE_SWITCHES_GUESS.ios ? /^$/ : steps);
    }
    // The home says one plain sentence, true on every device; what each one does is on the Live page.
    const live = new JSDOM(built('index.html')).window.document.documentElement.textContent!;
    expect(live).toContain('While you play, BandWith’s own notifications wait.');
    expect(live).not.toMatch(/Do Not Disturb|nothing interrupts/i);
    const full = llmsFullTxt(['index.html', 'features/stage/index.html', 'faq/index.html'].map((rel) => ({ rel, html: built(rel) })));
    expect(steps.test(full)).toBe(STORE_SWITCHES_GUESS.ios);
  });

  it('the browser applies the switch on every page, and the release checklist says it is done', () => {
    expect(read('src/ui/storeBanner.ts')).toMatch(/export async function applyIosState/);
    for (const f of ['src/core/frame.ts', 'src/core/boot.ts']) expect(read(f), f).toMatch(/void applyIosState\(\)/);
    const checklist = readFileSync(path.resolve(SITE, '../docs/release-checklist.md'), 'utf8');
    expect(checklist).toMatch(/\[x\] \*\*The App Store has the app[\s\S]*STORE_SWITCHES_GUESS\.ios/);
  });
});

describe('findings 7, 8: the song views and the setlist button are the app’s', () => {
  it('the song page: Lyrics, Chart, Chords, My key; Live: Lyrics & chords, Chord chart; Add songs', () => {
    expect(TABS.map((v) => v.label)).toEqual(['Lyrics', 'Chart']);
    for (const l of [...TABS.map((v) => v.label), 'Chords', 'My key', 'Transpose for the band', 'Edit song', 'Lyrics & chords', 'Chord chart', 'Add songs']) expect(inApp(l), l).toBe(true);
    const songs = JSON.stringify(PAGES.songs) + read('src/ui/demos/songs.ts') + read('src/content/demos/songs.ts') + answers;
    expect(songs).not.toMatch(/Add songs from library|Chords and Structure|Structure for drums|· Chords<|'Structure'/);
    expect(songs).toMatch(/Tap Add songs, filter by genre/);
    for (const lang of ['it', 'es'] as const) {
      for (const l of ['Lyrics & chords', 'Chord chart', 'Chords', 'My key', 'Edit song']) expect(DICT[lang][l] ?? APP[lang][l], `${lang} ${l}`).toBe(APP[lang][l]);
      expect(DICT[lang].Chart, `${lang} Chart`).toBe(APP[lang]['Chart|song']);
    }
  });
});

describe('findings 11 to 19 and 21 to 30: the small claims', () => {
  it('invites: seven days, renewed once for seven more (migration 230)', () => {
    const people = JSON.stringify(PAGES.people) + answers;
    expect(people).not.toMatch(/One reminder when 2 days are left|valid for seven days\. /);
    expect(people).toMatch(/renews itself once, with a reminder, for 7 more/);
  });

  it('the member an admin names can run Playback', () => {
    expect(stage).toMatch(/On Playback/);
    expect(stage).toMatch(/When an admin names them/);
    expect(stage).toMatch(/Admin or named member/);
  });

  it('the stage plot is in feet in English; iReal Pro has no lyrics, ChordPro and MusicXML bring theirs', () => {
    expect(JSON.stringify(PAGES['stage-plot-rider'])).toMatch(/width and depth in feet/);
    expect(JSON.stringify(PAGES['stage-plot-rider'])).not.toMatch(/in meters/);
    expect(answers).toMatch(/ChordPro and MusicXML files work too, and those bring their lyrics/);
    expect(answers).not.toMatch(/Melodies and lyrics are not imported/);
  });

  it('the hold is a Your turn row with both answers on it; the gig chat is for the lineup that has not declined', () => {
    for (const l of ['Possible gig', "I'm free", "I can't"]) expect(inApp(l), l).toBe(true);
    expect(JSON.stringify(PAGES['quotes-contracts'])).toMatch(/Your turn shows Possible gig, with I’m free and I can’t right on the row/);
    expect(answers).toMatch(/a Possible gig row under Your turn on Home, with I’m free and I can’t right on it/);
    expect(JSON.stringify(PAGES.chat)).toMatch(/On the lineup, not declined/);
    expect(JSON.stringify(PAGES.chat)).not.toMatch(/After answering going/);
  });

  it('repeating rehearsals are on every date of the calendar; the vote-by day can be the first date', () => {
    expect(answers).not.toMatch(/four months/);
    expect(JSON.stringify(PAGES['rehearsals-polls'])).not.toMatch(/a day before the first date/);
    expect(JSON.stringify(PAGES['rehearsals-polls'])).toMatch(/Pick a day, up to the first date, and a time/);
  });

  it('the small labels: Live in the /app/ description, Live on the gig, Line-up, Thank you!, AUDIENCE, CREATE RIDER, party bands', () => {
    expect(read('app/index.html')).not.toMatch(/Stage and rider/);
    expect(read('app/index.html')).toMatch(/songs, Live and rider\./);
    expect(stage).not.toMatch(/tap Play, or Go live/);
    expect(read('src/content/demos/quotes-contracts.ts')).toMatch(/<dt>Line-up<\/dt>/);
    expect(read('src/content/demos/quotes-contracts.ts')).not.toMatch(/Anna Rossi/);
    expect(read('src/ui/demos/quotes-contracts.ts')).toMatch(/Accepted\. Thank you!/);
    expect(read('src/ui/demos/rehearsals-polls.ts')).toMatch(/Rehearsal Confirmed!/);
    expect(inApp('Accepted') && inApp("You're booked")).toBe(true);
    for (const l of ['AUDIENCE', 'CREATE RIDER']) expect(inApp(l), l).toBe(true);
    expect(read('src/content/heroUi.ts')).not.toMatch(/Front of stage/);
    expect(JSON.stringify(PAGES['stage-plot-rider'])).toMatch(/the button at the bottom is CREATE RIDER first, then Share link\. Share rider PDF sends a file instead/);
    // On the button since Dec 26; the long name is only what a screen reader says.
    for (const l of ['Share link', 'SHARE RIDER PDF', 'Directions']) expect(inApp(l), l).toBe(true);
    for (const f of ['src/ui/demos/people.ts', 'src/ui/demos/stage-plot-rider.ts', 'src/content/heroUi.ts']) expect(read(f), f).not.toMatch(/Open in Maps|Share link with the venue/);
    expect(answers).not.toMatch(/function,|function bands/);
  });

  it('the dictionaries hold no key of a claim that is gone, and the preview leaves no English time', () => {
    for (const lang of ['it', 'es'] as const) {
      const stale = Object.keys(DICT[lang]).filter((k) => /Action center|MARK ALL AS PAID|Count in\b|Follow leader|Follow the tempo|Song only|Floor wedge|^Make your page$|Make your page today|from library|Stage and rider|Ivo M\. paid/.test(k));
      expect(stale, lang).toEqual([]);
      expect(JSON.parse(read(`src/i18n/dict/preview.${lang}.json`))['4 PM'], lang).toBe('16:00');
    }
  });
});

test('every page, in English: none of the old claims is in the text people read', () => {
  const rels = ['index.html', 'get/index.html', 'app/index.html', 'faq/index.html', ...readdirSync(path.join(SITE, 'features')).filter((d) => !d.includes('.')).map((d) => `features/${d}/index.html`)];
  const old = /Action center|MARK ALL AS PAID|Mark all as paid|Review payouts|View payout|View Analytics|Count in\b|Follow leader|Follow the tempo|Song only|Floor wedge|Make your page|Add songs from library|No Bluetooth or Live offline|You land straight in your band|whole gig sheet|Stage and rider|Share link with the venue|SHARE LINK WITH THE VENUE|FROM LAST TIME|Open in Maps/;
  for (const rel of rels) {
    const html = built(rel);
    expect(textOf(html), rel).not.toMatch(old);
    expect([...html.matchAll(/(?:alt|content|aria-label)="([^"]*)"/g)].map((m) => m[1]).join(' | '), rel).not.toMatch(old);
  }
}, 60_000);

describe('what a screen does with no internet, and what it never does (12-26)', () => {
  const all = [stage, answers, read('src/content/guides/bandManagementApp.ts'), read('src/content/guides/compareBandhelper.ts'), read('src/content/guides/compareOnsong.ts')].join('\n');
  it('without internet only the phone and tablet apps follow, and phones never play the recording', () => {
    expect(stage).toMatch(/With no internet only the phone and tablet apps follow\. Phones never play the recording\./);
    // The count-in can click, in headphones or through the phone's speaker (countInPrefs.ts).
    expect(all).not.toMatch(/never make a sound|count-in, in headphones/);
  });
  it('the milliseconds are each phone against the leader’s, on a good connection (stageClick.ts)', () => {
    expect(stage).toMatch(/On a good connection each phone stays within about 20–40 ms of the leader’s\./);
  });
  it('a rehearsal poll: the app’s title, and a push when the date is locked in', () => {
    const demo = read('src/ui/demos/rehearsals-polls.ts') + read('src/content/demos/rehearsals-polls.ts') + read('src/ui/heroScreen.ts');
    const app = readFileSync(path.resolve(SITE, '../src/lib/services/rehearsalPolls.ts'), 'utf8');
    expect(app).toContain('title: `Vote on "${title}"`');
    expect(app).toContain("body: 'New availability poll. Tap to select your available dates!'");
    expect(demo).toContain('Vote on “Extra rehearsal next week”');
    expect(demo).toContain('New availability poll. Tap to select your available dates!');
    expect(demo).not.toMatch(/no push|Vote on [Rr]ehearsal [Tt]imes/);
  });
});

describe('the short main buttons (12-27): the site names each button as the app writes it', () => {
  it('the new words are on the pages, in the three languages, and the old ones are gone', () => {
    const said: [page: string, key: string, words: string[]][] = [
      ['stage', 'tap Live, under The band follows your screen', ['Live', 'The band follows your screen']],
      ['quotes-contracts', 'On the accepted quote, tap Create gig', ['Create gig']],
      ['quotes-contracts', 'Tap Send, under The update, to tell them', ['Send']],
      ['quotes-contracts', 'Mark received, under Deposit, then Mark as paid', ['Mark received', 'Mark as paid']],
      ['songs', 'drag them into order and tap Save.', ['Save']],
    ];
    for (const [page, sentence, words] of said) {
      const key = Object.keys(DICT.it).find((k) => k.includes(sentence))!;
      expect(JSON.stringify(PAGES[page]), sentence).toContain(sentence);
      for (const w of words) {
        expect(inApp(w), w).toBe(true);
        for (const lang of ['it', 'es'] as const) expect(DICT[lang][key], `${lang}: ${w}`).toContain(APP[lang][w] ?? w);
      }
    }
    const OLD = /Open Live|Create gig from quote|Confirm & open gig|Mark deposit received|Ask for the balance|Send the update|Send to client|Save setlist|Save changes|Remind client|Download statement|Share statement/;
    for (const p of ['index.html', 'faq/index.html', ...Object.keys(PAGES).map((s) => `features/${s}/index.html`)]) expect(built(p), p).not.toMatch(OLD);
  });
});

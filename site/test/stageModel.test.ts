import { describe, expect, it } from 'vitest';
import {
  initialState, stepSong, leaderStep, leaderGo, toggleStrike, setOnline, toggleClick, togglePlay, play, stop, endCountIn, endSong,
  memberStep, memberFollow, memberOwn, memberStatus, memberButton, leaderStatus, clickOn, clickReaches, countInReaches, countInSeen, playingReaches, inSync, PEEK_MS,
} from '../src/ui/stageModel';
import { page as stage } from '../src/content/pages/stage';
import { ANSWERS, HOME_ANSWERS } from '../src/content/answers';
import { readFileSync } from 'fs';
import path from 'path';

const m = (s: ReturnType<typeof initialState>, id: string) => s.members.find((x) => x.id === id)!;

describe('Stage demo rules', () => {
  it('Next and Prev skip songs struck off tonight and stop at the ends', () => {
    expect(stepSong(0, 1, [1, 2])).toBe(3);
    expect(stepSong(3, -1, [1, 2])).toBe(0);
    expect(stepSong(6, 1, [])).toBe(6);
    expect(stepSong(0, -1, [])).toBe(0);
  });

  it('every following phone moves with the leader', () => {
    const s = leaderStep(initialState(), 1);
    expect(s.leaderSong).toBe(1);
    expect(inSync(s)).toBe(3);
  });

  it('the song on stage cannot be struck off; others toggle', () => {
    let s = initialState();
    expect(toggleStrike(s, 0).struck).toEqual([]);
    s = toggleStrike(s, 2);
    expect(s.struck).toEqual([2]);
    expect(leaderStep(leaderStep(s, 1), 1).leaderSong).toBe(3);
    expect(toggleStrike(s, 2).struck).toEqual([]);
  });

  it('without internet the apps follow over Bluetooth, the web app stays behind and catches up later', () => {
    let s = setOnline(initialState(), false);
    expect(leaderStatus(s).label).toBe('Offline · band via Bluetooth');
    s = leaderGo(s, 4);
    expect(m(s, 'sara').song).toBe(4);
    expect(memberStatus(s, m(s, 'sara')).label).toBe('Offline · band via Bluetooth');
    expect(m(s, 'tom').song).toBe(0);
    expect(memberStatus(s, m(s, 'tom')).label).toBe('Offline');
    s = setOnline(s, true);
    expect(m(s, 'tom').song).toBe(4);
    expect(memberStatus(s, m(s, 'tom')).label).toBe('Following');
  });

  // The new Live (StageV2.tsx): a step to another song is a look that ends by itself.
  it('a member who steps to another song is Looking: Back now, or the 8 seconds, bring the band’s song back', () => {
    expect(PEEK_MS).toBe(8000);
    let s = memberStep(initialState(), 'nico', 1);
    expect(m(s, 'nico').mode).toBe('peeking');
    expect(memberStatus(s, m(s, 'nico')).label).toBe('Looking');
    expect(memberButton(m(s, 'nico'))).toBe('Back now');
    // The leader moves on: the look stays where it is.
    s = leaderGo(s, 5);
    expect(m(s, 'nico').song).toBe(1);
    // Back now, and the end of the 8 seconds, are the same move.
    s = memberFollow(s, 'nico');
    expect(m(s, 'nico').song).toBe(5);
    expect(memberButton(m(s, 'nico'))).toBe('Following');
  });

  it('Stay here, or a tap on Following, puts a member on their own until Follow', () => {
    let s = memberOwn(memberStep(initialState(), 'sara', 1), 'sara');
    expect(memberStatus(s, m(s, 'sara')).label).toBe('On your own');
    expect(memberButton(m(s, 'sara'))).toBe('Follow');
    s = leaderGo(s, 4);
    expect(m(s, 'sara').song).toBe(1);
    // On their own, another step is no look: nothing brings the screen back.
    s = memberStep(s, 'sara', 1);
    expect(m(s, 'sara').mode).toBe('own');
    s = memberFollow(s, 'sara');
    expect(m(s, 'sara').song).toBe(4);
    expect(memberOwn(initialState(), 'tom').members[2].mode).toBe('own');
  });

  // The app sends the click over Bluetooth too (PR #274, useStageLive: blePublishLive(CLICK_EVENT)).
  it('the band click keeps going without internet on the phone apps, and stops when the song changes', () => {
    let s = toggleClick(initialState());
    expect(clickOn(s)).toBe(true);
    s = setOnline(s, false);
    expect(clickOn(s)).toBe(true);
    expect(clickReaches(s, m(s, 'sara'))).toBe(true); // iPhone app, over Bluetooth
    expect(clickReaches(s, m(s, 'nico'))).toBe(true); // Android app, over Bluetooth
    expect(clickReaches(s, m(s, 'tom'))).toBe(false); // the web app has no Bluetooth
    // It can be started with no internet too.
    const off = setOnline(initialState(), false);
    expect(toggleClick(off).click).toBe(true);
    s = setOnline(s, true);
    expect(clickReaches(s, m(s, 'tom'))).toBe(true);
    expect(leaderStep(s, 1).click).toBe(false);
  });

  // The count-in travels over Bluetooth too (PR #311, useStageLive.setCountIn: blePublishLive(COUNTIN_EVENT, countInBleWire(state))).
  it('the count-in shows on every phone with a connection, and without one on the phone apps over Bluetooth', () => {
    let s = play(initialState());
    expect(s.count).toBe(true);
    for (const id of ['sara', 'nico', 'tom']) expect(countInReaches(s, m(s, id)), id).toBe(true);
    expect(countInSeen(s)).toBe(3);
    s = play(setOnline(initialState(), false));
    expect(s.count).toBe(true); // the leader's own phone counts
    expect(countInReaches(s, m(s, 'sara'))).toBe(true); // iPhone app, over Bluetooth
    expect(countInReaches(s, m(s, 'nico'))).toBe(true); // Android app, over Bluetooth
    expect(countInReaches(s, m(s, 'tom'))).toBe(false); // in a browser the count-in needs the internet
    expect(countInSeen(s)).toBe(2);
    // No count running: nobody shows one.
    expect(countInReaches(initialState(), m(s, 'sara'))).toBe(false);
  });

  it('Play counts the band in, then the song plays; Stop and another song end either one; losing the Wi‑Fi does not', () => {
    const s = play(initialState());
    // At Go the song starts for everyone who follows.
    const on = endCountIn(s);
    expect([on.count, on.playing]).toEqual([false, true]);
    for (const id of ['sara', 'nico', 'tom']) expect(playingReaches(on, m(on, id)), id).toBe(true);
    expect(playingReaches(on, m(memberOwn(on, 'tom'), 'tom'))).toBe(false);
    // The one button: Play, then Stop.
    expect(togglePlay(s).count).toBe(false);
    expect(togglePlay(on).playing).toBe(false);
    expect(stop(initialState())).toEqual(initialState());
    expect(endSong(on).playing).toBe(false);
    expect(leaderStep(s, 1).count).toBe(false);
    expect(leaderStep(on, 1).playing).toBe(false);
    // The venue Wi‑Fi drops mid-count: Bluetooth carries it on for the phone apps.
    const off = setOnline(s, false);
    expect(off.count).toBe(true);
    expect(countInSeen(off)).toBe(2);
    const idle = initialState();
    expect(endCountIn(idle)).toBe(idle);
  });

  it('the count-in never starts the click by itself', () => {
    expect(play(initialState()).click).toBe(false);
    expect(play(toggleClick(initialState())).click).toBe(true);
  });
});

describe('what the site says about the click and the count-in', () => {
  const SITE = path.resolve(__dirname, '..');
  const copy = [
    JSON.stringify(stage), JSON.stringify(ANSWERS), JSON.stringify(HOME_ANSWERS),
    readFileSync(path.join(SITE, 'src/ui/stageDemo.ts'), 'utf8'),
    readFileSync(path.join(SITE, 'src/i18n/dict/it.json'), 'utf8'),
    readFileSync(path.join(SITE, 'src/i18n/dict/es.json'), 'utf8'),
  ].join('\n');

  it('never says the click needs the internet or isn’t sent over Bluetooth', () => {
    expect(copy).not.toMatch(/click needs the internet|needs the internet: it isn’t sent|isn’t sent over Bluetooth|on every online phone/i);
    expect(copy).not.toMatch(/click (della band |visivo )?ha bisogno di internet|non viene inviato via Bluetooth|clic (de la banda |visual )?necesita internet|no se envía por Bluetooth/i);
  });

  it('says the click and the count-in reach the phone apps over Bluetooth, and that a browser needs the internet', () => {
    const text = JSON.stringify(stage);
    // The walkthrough says it; the one-line items under "The small things" leave the detail to the questions below.
    expect(text).toMatch(/same beat light over Bluetooth/);
    const faq = ANSWERS.stage.map((x) => x.a).join(' ');
    expect(faq).toMatch(/the same count-in and the same beat light over Bluetooth/);
    expect(faq).toMatch(/With no internet it reaches the phone and tablet apps over Bluetooth/);
    expect(faq).toMatch(/in a browser it needs the internet/);
  });

  // Since PR #311 the count-in is sent over Bluetooth: the site no longer says it needs a connection.
  it('never says the count-in needs a connection, or that only the leader’s phone shows it offline', () => {
    expect(copy).not.toMatch(/count-in needs a connection|only the leader’s phone shows|only Leo’s phone shows|Only the count-in needs/i);
    expect(copy).not.toMatch(/lo mostra solo il telefono del leader|solo il telefono di Leo|Solo il conteggio ha bisogno/i);
    expect(copy).not.toMatch(/solo (la muestra|aparece en) el (teléfono|móvil) del líder|solo la muestra el teléfono de Leo|Solo la cuenta de entrada necesita/i);
  });
});

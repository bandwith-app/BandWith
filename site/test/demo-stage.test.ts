import { readFileSync } from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { markup } from '../src/content/demos/stage';
import { initStageDemo } from '../src/ui/stageDemo';
import {
  initialState, leaderGo, leaderStep, play, endCountIn, endSong, setOnline, toggleClick, memberStep, memberOwn,
  memberLight, toggleLight, leaderHeld, memberHeld, leaderOver, memberOver, STEP_HOLD_MS, type StageState,
} from '../src/ui/stageModel';

vi.mock('../src/core/track', () => ({ demoComplete: vi.fn(), track: vi.fn() }));

/**
 * The Live demo does what Live does since 2.2: while a song plays Prev and Next are held (a keyboard and a screen
 * reader act at once), a song that is over says so, and a member has a beat light within reach.
 */

const who = (s: StageState, id: string) => s.members.find((m) => m.id === id)!;
const playing = () => endCountIn(play(initialState()));

describe('the rules', () => {
  it('Prev and Next are held in the count-in, while the song plays and while the leader’s beat light runs, then no more', () => {
    const idle = initialState();
    expect([leaderHeld(idle), memberHeld(idle, who(idle, 'sara'))]).toEqual([false, false]);
    for (const s of [play(idle), playing(), toggleClick(idle)]) {
      expect(leaderHeld(s)).toBe(true);
      for (const m of s.members) expect(memberHeld(s, m), m.id).toBe(true);
    }
    const over = endSong(playing());
    expect([leaderHeld(over), memberHeld(over, who(over, 'sara'))]).toEqual([false, false]);
    expect(leaderHeld(endSong(endCountIn(play(toggleClick(idle)))))).toBe(false);
  });

  it('a member looking at another song, or one the leader can’t reach, holds nothing', () => {
    const look = memberStep(playing(), 'nico', 1);
    expect(memberHeld(look, who(look, 'nico'))).toBe(false);
    const off = setOnline(playing(), false);
    expect([memberHeld(off, who(off, 'tom')), memberHeld(off, who(off, 'sara'))]).toEqual([false, true]);
    // On their own on the band's song: it plays there too.
    const own = memberOwn(playing(), 'sara');
    expect(memberHeld(own, who(own, 'sara'))).toBe(true);
  });

  it('a song that is over says so until it starts again or another one comes', () => {
    const over = endSong(playing());
    expect([leaderOver(over), memberOver(over, who(over, 'sara'))]).toEqual([true, true]);
    expect(leaderOver(play(over))).toBe(false);
    expect(leaderOver(leaderGo(over, 3))).toBe(false);
    const look = memberStep(over, 'sara', 1);
    expect(memberOver(look, who(look, 'sara'))).toBe(false);
  });

  it('a member’s own beat light is on their screen alone, holds nothing and stops with the song', () => {
    const s = toggleLight(initialState(), 'sara');
    expect(s.members.map((m) => memberLight(s, m))).toEqual(['own', 'off', 'off']);
    expect([s.click, leaderHeld(s), memberHeld(s, who(s, 'sara'))]).toEqual([false, false, false]);
    expect(memberLight(toggleLight(s, 'sara'), who(toggleLight(s, 'sara'), 'sara'))).toBe('off');
    const next = leaderStep(s, 1);
    expect(memberLight(next, who(next, 'sara'))).toBe('off');
  });

  it('the leader’s beat light takes its place: the member can only hide it on their screen', () => {
    let s = toggleClick(toggleLight(initialState(), 'sara'));
    expect(memberLight(s, who(s, 'sara'))).toBe('band');
    s = toggleLight(s, 'sara');
    expect(s.members.map((m) => memberLight(s, m))).toEqual(['hidden', 'band', 'band']);
    expect(s.click).toBe(true);
    // Hidden, the band still plays: Prev and Next are held.
    expect(memberHeld(s, who(s, 'sara'))).toBe(true);
    expect(memberLight(toggleLight(s, 'sara'), who(toggleLight(s, 'sara'), 'sara'))).toBe('band');
    // Off, and nobody's own comes back by itself.
    const off = toggleClick(s);
    expect(memberLight(off, who(off, 'sara'))).toBe('off');
    // Turned on again: it shows everywhere.
    expect(memberLight(toggleClick(off), who(toggleClick(off), 'sara'))).toBe('band');
  });

  it('is held as long as in the app', () => {
    const app = readFileSync(path.resolve(__dirname, '../../src/app/components/dashboard/StageStep.tsx'), 'utf8');
    expect(app).toMatch(new RegExp(`STEP_HOLD_MS = ${STEP_HOLD_MS};`));
    expect(readFileSync(path.resolve(__dirname, '../src/styles/stage.css'), 'utf8')).toContain(`.sdp__step.is-held::before { animation: sdHold .${STEP_HOLD_MS / 100}s`);
  });
});

describe('on the page', () => {
  let root: HTMLElement;
  const b = (k: string) => root.querySelector<HTMLButtonElement>(`[data-k="${k}"]`)!;
  const title = () => root.querySelector('.sds__t span')!.textContent;
  const on = (id: string) => root.querySelector(`[data-sd-member="${id}"] .sdm__title`)!.textContent;
  const phone = (id: string) => root.querySelector<HTMLElement>(`[data-sd-member="${id}"] .sdp`)!;
  const lit = (p: HTMLElement) => p.classList.contains('beat') || p.classList.contains('beat1');
  const told = () => [...root.querySelectorAll('.sdp__told')].map((x) => x.textContent);
  const wait = (ms: number) => vi.advanceTimersByTime(ms);
  /** A finger or a mouse: down, held for `ms`, up, and the click that follows when the button is still there. */
  const press = (k: string, ms = 60) => {
    const el = b(k);
    el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    wait(ms);
    window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
    if (el.isConnected) el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  };
  /** Enter or Space on a button, or a screen reader's click. */
  const key = (k: string) => { wait(1000); b(k).dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 })); };
  /** Play, and the four beats of the count-in: the song goes. */
  const start = () => { press('play'); wait(2450); };

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = markup();
    root = document.querySelector<HTMLElement>('[data-stage-demo]')!;
    initStageDemo(root, true);
  });
  afterEach(() => vi.useRealTimers());

  it('with nothing playing, a tap on Next moves the band', () => {
    press('next');
    expect([title(), on('sara')]).toEqual(['September', 'September']);
    expect(told()).toEqual([]);
  });

  it('while the song plays a tap says "Hold to change song" for 2 seconds, and holding it moves the band', () => {
    start();
    expect(root.querySelector('.sdp__going')!.textContent).toBe('Playing');
    press('next');
    expect([title(), told()]).toEqual(['Superstition', ['Hold to change song']]);
    expect(root.querySelector('.sdp__told')!.getAttribute('role')).toBe('status');
    // It stays through a new line of the song, then goes.
    wait(1300);
    expect(told()).toHaveLength(1);
    wait(800);
    expect(told()).toEqual([]);
    press('next', STEP_HOLD_MS + 10);
    expect([title(), on('sara')]).toEqual(['September', 'September']);
    expect(b('next').hasAttribute('data-hold')).toBe(false);
  });

  it('a hold goes on through a new line of the song, and shows how far it is', () => {
    start();
    wait(1100); // a line lasts 1200 ms: the bar is drawn again in the middle of the hold
    const before = b('next');
    before.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    expect(before.classList.contains('is-held')).toBe(true);
    wait(200);
    expect(b('next')).not.toBe(before);
    expect(b('next').classList.contains('is-held')).toBe(true);
    wait(310);
    expect(title()).toBe('September');
  });

  it('a keyboard and a screen reader change song at once, and hear how a hand does it', () => {
    start();
    expect(root.querySelector(`#${b('next').getAttribute('aria-describedby')}`)!.textContent).toBe('While a song plays, hold to change song, or pick it in the setlist.');
    key('next');
    expect(title()).toBe('September');
    expect(b('next').hasAttribute('aria-describedby')).toBe(false);
  });

  it('a member’s Prev and Next are held too, on their phone alone', () => {
    start();
    press('mn-sara');
    expect([on('sara'), told(), !!phone('sara').querySelector('.sdp__told')]).toEqual(['Superstition', ['Hold to change song'], true]);
    press('mn-sara', STEP_HOLD_MS + 10);
    expect([title(), on('sara'), on('nico')]).toEqual(['Superstition', 'September', 'Superstition']);
    // Looking at another song: nothing plays there, a tap goes on.
    press('mn-sara');
    expect(on('sara')).toBe('Valerie');
  });

  it('at the end the bar says so, Next is a tap and Play starts it from the top', () => {
    start();
    wait(8 * 1200 + 50);
    expect(b('play').textContent).toBe('From the topEnd of the song');
    expect(b('f-sara').textContent).toBe('FollowingEnd of the song');
    press('play');
    expect(root.querySelector('.sdp__count')).not.toBeNull();
    press('stop');
    start();
    wait(8 * 1200 + 50);
    press('next');
    expect(title()).toBe('September');
  });

  it('the last song over is the end of the setlist: nothing to start', () => {
    b('list').click();
    b('go-6').click();
    start();
    wait(8 * 1100);
    expect(root.querySelector('.sdv__end')!.textContent).toBe('End of the setlist');
    expect([b('play'), b('next').disabled]).toEqual([null, true]);
  });

  it('a member’s beat light: their own on their screen, the leader’s hidden there', () => {
    expect([b('l-sara').getAttribute('aria-label'), b('l-sara').textContent]).toEqual(['Start the beat light · 100 BPM', '100Light']);
    press('l-sara');
    expect([lit(phone('sara')), lit(phone('nico')), lit(root.querySelector<HTMLElement>('.sdp--lead')!)]).toEqual([true, false, false]);
    expect([b('l-sara').getAttribute('aria-pressed'), b('l-sara').getAttribute('aria-label')]).toEqual(['true', 'Stop the beat light · 100 BPM']);
    // The leader turns the band's on: everyone, and Sara can hide it.
    b('opts').click();
    b('click').click();
    expect(['sara', 'nico', 'tom'].map((id) => lit(phone(id)))).toEqual([true, true, true]);
    expect(b('l-sara').getAttribute('aria-label')).toBe('Hide the beat light on this device · 100 BPM');
    key('l-sara');
    expect(['sara', 'nico', 'tom'].map((id) => lit(phone(id)))).toEqual([false, true, true]);
    expect([b('l-sara').textContent, b('l-sara').getAttribute('aria-label')]).toEqual(['100Hidden', 'Show the beat light · 100 BPM']);
  });
});

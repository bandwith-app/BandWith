/** While locked only what is Live's can be reached, whatever drew the rest and whenever it came. */
import { describe, it, expect, afterEach } from 'vitest';
import { raiseWall } from '../liveLockWall';

const $ = (id: string) => document.getElementById(id)!;
const out = (id: string) => !!$(id).closest('[inert]');
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('the wall around Live', () => {
  let down = () => {};
  afterEach(() => {
    down();
    document.body.innerHTML = '';
  });

  it('puts out everything but what says it belongs to Live', () => {
    document.body.innerHTML = `<div id="root"><nav id="menu"></nav><div id="page"><div id="live" data-bw-lock-ok><button id="skip"></button></div></div></div><div id="sheet"></div><div id="bw-splash"></div>`;
    down = raiseWall('[data-bw-lock-ok]');
    expect(['menu', 'sheet'].map(out)).toEqual([true, true]);
    expect(['live', 'skip', 'page', 'root', 'bw-splash'].map(out)).toEqual([false, false, false, false, false]);
  });

  it('what comes later is out too, and Live’s own is in', async () => {
    document.body.innerHTML = `<div id="live" data-bw-lock-ok></div>`;
    down = raiseWall('[data-bw-lock-ok]');
    document.body.insertAdjacentHTML('beforeend', '<div id="toast"></div><div id="mine" data-bw-lock-ok></div>');
    await tick();
    expect(out('toast')).toBe(true);
    expect(out('mine')).toBe(false);
  });

  it('comes down leaving what was inert before as it was', () => {
    document.body.innerHTML = `<div id="live" data-bw-lock-ok></div><div id="a"></div><div id="b" inert></div>`;
    raiseWall('[data-bw-lock-ok]')();
    expect(out('a')).toBe(false);
    expect(out('b')).toBe(true);
  });
});

/**
 * 12-12: PageSpeed gave the home 58 on phones and 70 on computers, all of it Total Blocking Time. Its test machines
 * draw WebGL on the processor, and the pads' light and shaders (seconds of work there) landed on the page's main
 * thread in one task: a canvas on the page is read back as soon as it is drawn on, and the read waits for the
 * graphics process. The motion also started in one long task of layout.
 * Now the stage builds and draws its first frame on a canvas out of the page, swaps it in once a fence says the work
 * is done, and the home's motion starts in short pieces with a pause between them.
 * The real proof is e2e/site/main-thread.spec.ts (long tasks measured in a browser with no graphics card).
 */
import { afterEach, describe, expect, it as test, vi } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { pause } from '../src/core/pause';

const read = (rel: string) => readFileSync(path.resolve(__dirname, '../src', rel), 'utf8');
type G = { scheduler?: unknown };

describe('pause: the browser gets a turn between two pieces of work', () => {
  const saved = (globalThis as G).scheduler;
  afterEach(() => { (globalThis as G).scheduler = saved; });

  test('uses scheduler.yield where the browser has it', async () => {
    const y = vi.fn(() => Promise.resolve());
    (globalThis as G).scheduler = { yield: y };
    await pause();
    expect(y).toHaveBeenCalledTimes(1);
  });

  test('otherwise waits for a new task, not a microtask: what was queued before it runs first', async () => {
    (globalThis as G).scheduler = undefined;
    let ran = false;
    setTimeout(() => { ran = true; }, 0);
    await Promise.resolve();
    expect(ran).toBe(false);
    await pause();
    expect(ran).toBe(true);
  });
});

describe('the 3D stage never makes the page wait for the graphics process', () => {
  const src = read('look3d/stage.ts');

  test('three.js draws on a canvas out of the page', () => {
    expect(src).toMatch(/const work = document\.createElement\('canvas'\)/);
    expect(src).toMatch(/new THREE\.WebGLRenderer\(\{ canvas: work,/);
  });

  test('the first frame is drawn there, and a fence tells when the graphics process has finished it', () => {
    expect(src).toMatch(/renderer\.render\(scene, cam\); fence = gl\.fenceSync\(gl\.SYNC_GPU_COMMANDS_COMPLETE, 0\); gl\.flush\(\);/);
    expect(src).toMatch(/if \(!gl\.isContextLost\(\) && gl\.getSyncParameter\(fence, gl\.SYNC_STATUS\) !== gl\.SIGNALED\) return false;/);
    expect(src).toMatch(/if \(warm < 2\) \{ if \(!warmUp\(now\)\) return; first = true; \}/);
    // the frame that swaps the canvas in is drawn even while the stage is paused: never the empty warm-up frame
    expect(src).toMatch(/if \(!live && !first\) return;/);
    expect(src).toMatch(/get ready\(\) \{ return warm === 2; \}/);
  });

  // 12-13: shown after six seconds whatever the fence said, the canvas made a slow machine wait 1.3 to 4.6 seconds
  // in one task (CI, two tests at once on two processors). The proof is in e2e/site/main-thread.spec.ts.
  test('nothing but the fence (or a lost context, which has no fence to answer) shows the canvas: no deadline', () => {
    const warmUp = src.slice(src.indexOf('function warmUp(now)'), src.indexOf('function frame(now)'));
    expect(warmUp).toContain('show();');
    expect(warmUp).not.toMatch(/now - |warmAt|\d{4}/);
    expect(src).not.toMatch(/warmAt/);
  });

  test("then it takes the page's canvas place, with its id, class and style, and the intro starts on screen", () => {
    expect(src).toMatch(/work\.id = canvas\.id; work\.className = canvas\.className; work\.style\.cssText = canvas\.style\.cssText; canvas\.replaceWith\(work\);/);
    expect(src).toMatch(/warm = 2; show\(\); t0 = now; last = 0; due = true;/);
    expect(src).toMatch(/get canvas\(\) \{ return shown; \}/);
  });

  test('it is built in pieces: a pause after the renderer and after the light', () => {
    expect(src).toMatch(/export async function createStage\(/);
    expect(src.match(/await pause\(\);/g)?.length).toBeGreaterThanOrEqual(3);
  });

  test('every page that has the pads waits for the stage', () => {
    expect(read('look3d/main.ts')).toMatch(/stage = await createStage\(\$\('#gl'\)/);
    expect(read('look3d/kit.ts')).toMatch(/stage = await createStage\(cv,/);
  });

  test("the home moves the canvas that is on the page, never one it kept from before the swap", () => {
    const main = read('look3d/main.ts');
    expect(main).toMatch(/stage\.canvas\.style\.transform = d \?/);
    expect(main).not.toMatch(/const gl = \$\('#gl'\)/);
  });
});

describe("the home's motion starts in short pieces", () => {
  const main = read('look3d/main.ts');

  test('start and the scenes are async and pause between their parts', () => {
    expect(main).toMatch(/export async function start\(frame\) \{\nawait pause\(\);/);
    expect(main).toMatch(/async function scenes\(\)/);
    expect(main).toMatch(/size\(\); await pause\(\); splitHeads\(\); await pause\(\); await scenes\(\);/);
    expect(main.match(/await pause\(\);/g)?.length).toBeGreaterThanOrEqual(8);
  });
});

/**
 * 12-11: on a computer that draws WebGL on its processor the pads kept every core busy and the page waited
 * (GitHub's test machines could not finish the site's tests in 30 minutes; a visitor on such a machine got
 * a page that answered late). The stage asks which renderer it has and goes light on a software one.
 */
import { describe, expect, it as test } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { isSoftRenderer } from '../src/look3d/soft';

describe('the 3D stage on a computer with no graphics acceleration', () => {
  test('software renderers are told from real graphics cards', () => {
    for (const name of ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)', 'llvmpipe (LLVM 15.0.7, 256 bits)', 'Google SwiftShader', 'Microsoft Basic Render Driver', 'softpipe']) expect(isSoftRenderer(name), name).toBe(true);
    for (const name of ['ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)', 'Apple GPU', 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)', 'Mali-G78', 'Adreno (TM) 740', 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0)']) expect(isSoftRenderer(name), name).toBe(false);
  });

  test('the stage draws a sixth of the pixels, unsmoothed, a few times a second on one', () => {
    const src = readFileSync(path.resolve(__dirname, '../src/look3d/stage.ts'), 'utf8');
    expect(src).toMatch(/const soft = softGL\(\)/);
    expect(src).toMatch(/antialias: !soft/);
    expect(src).toMatch(/dpr = soft \? \.4 :/);
    expect(src).toMatch(/if \(soft\) dpr = Math\.min\(1, Math\.max\(\.4, Math\.sqrt\(2e5 \/ \(w \* h\)\)\)\)/);
    expect(src).toMatch(/if \(soft && !due && now - last < \([^;]*\? 150 : 600\)\) return;/);
    // Coming back on screen, or a new size, is drawn at once.
    expect(src).toMatch(/set live\(v\) \{ live = v; due = true; \}/);
  });

  test('a browser driven by a program counts as one', () => {
    const src = readFileSync(path.resolve(__dirname, '../src/look3d/soft.ts'), 'utf8');
    expect(src).toMatch(/navigator\.webdriver === true \|\|/);
  });
});

/**
 * Demo ids, codes and tokens are made with the browser's crypto, never Math.random: the ids
 * become user and row ids that the app treats as identities, and CodeQL
 * (js/insecure-randomness) flags every place they reach (#627).
 */
import { describe, expect, it } from 'vitest';
import demoClient from '../demoClient.ts?raw';

const uuidHelper = (demoClient as string).match(/const uuid = \(\) =>[\s\S]*?;\n/)?.[0] ?? '';

describe('demo uuid', () => {
  it('is found in demoClient', () => {
    expect(uuidHelper).toContain('randomUUID');
  });

  it('falls back to crypto, not Math.random', () => {
    expect(uuidHelper).not.toContain('Math.random');
    expect(uuidHelper).toContain('randomHex');
  });

  it('no demo id, code or token uses Math.random', () => {
    expect((demoClient as string).match(/Math\.random/g) ?? []).toEqual([]);
  });
});

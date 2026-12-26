import { describe, expect, it, vi } from 'vitest';
import { lightBarsOverSplash, setStatusBarTone, syncSystemBarsAppearance } from '../systemBars';

const metaColor = () => document.querySelector('meta[name="theme-color"]')?.getAttribute('content');

describe('systemBars', () => {
  it('gives the tone underneath back when a layer closes (Stage mode over a gig hero)', async () => {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
    await syncSystemBarsAppearance('light');
    expect(metaColor()).toBe('#E5E3E0');

    const releaseHero = setStatusBarTone('dark');
    const releaseStage = setStatusBarTone('light');
    expect(metaColor()).toBe('#E5E3E0');
    releaseStage();
    // Back to the hero's tone, not the theme default.
    expect(metaColor()).toBe('#313131');
    releaseHero();
    expect(metaColor()).toBe('#E5E3E0');

    // Released out of order: the newest remaining override stays.
    const a = setStatusBarTone('dark');
    const b = setStatusBarTone('light');
    a();
    expect(metaColor()).toBe('#E5E3E0');
    b();

    // The offline bar lies over every page: one opened under it doesn't take the light icons away.
    const bar = setStatusBarTone('dark', true);
    const page = setStatusBarTone('light');
    expect(metaColor()).toBe('#313131');
    bar();
    expect(metaColor()).toBe('#E5E3E0');
    page();
    meta.remove();
  });

  it('light icons over the black launch splash; the theme\'s own as it opens', async () => {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
    vi.useFakeTimers();
    const w = window as unknown as { __bwSplash?: unknown };
    w.__bwSplash = { still: false };
    lightBarsOverSplash();
    void syncSystemBarsAppearance('light');
    expect(metaColor()).toBe('#313131');
    window.dispatchEvent(new Event('bw:splash-open'));
    vi.advanceTimersByTime(300);
    expect(metaColor()).toBe('#E5E3E0');
    delete w.__bwSplash;
    window.dispatchEvent(new Event('bw:splash-gone'));
    lightBarsOverSplash(); // no splash: nothing changes
    expect(metaColor()).toBe('#E5E3E0');
    vi.useRealTimers();
    meta.remove();
  });
});

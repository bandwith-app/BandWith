// Review 2.1, screens, 5: ready for tonight says when the made tracks don't all fit on the device.
import { describe, expect, it } from 'vitest';
import { regiaReady } from '../StageRegia';
// The English text is the key.

const regia = (tracksDontFit: boolean) => ({ checking: false, downloading: null, failed: [], readiness: { withAudio: 35, ready: 35, missing: 0 }, tracksDontFit }) as never;
const t = ((s: string, v: Record<string, number> = {}) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k]))) as never;

describe('the playback card’s ready line', () => {
  it('says not every track fits at once', () => {
    expect(regiaReady(regia(true), t)).toBe('Audio ready 35/35 · not all tracks fit at once');
    expect(regiaReady(regia(false), t)).toBe('Audio ready 35/35');
  });
});

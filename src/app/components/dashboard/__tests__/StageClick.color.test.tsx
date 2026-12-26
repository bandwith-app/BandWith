import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { StageClickFrame } from '../StageClick';

afterEach(cleanup);
// 2.0: lime is what is live; no gradients and no other colors on the page.
describe('the beat light', () => {
  it('is one plain color', () => {
    const { container } = render(<StageClickFrame state={{ on: true, bpm: 100, beats: 4, seq: 1 } as never} offset={0} accent="rgb(200, 255, 0)" />);
    const light = container.querySelector<HTMLElement>('[aria-hidden] > div')!;
    expect(light.style.background).toBe('rgb(200, 255, 0)');
    expect(light.style.filter).toBe('');
  });
});

/** What has no free place in the drawing is read under it: equal things once, counted, each with its name. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { StagePlotView } from '../StagePlotView';
import type { StagePlot } from '@/lib/stagePlot';

const plot: StagePlot = {
  id: 'p1',
  name: 'Full band',
  widthM: 7.3,
  depthM: 4.9,
  items: [
    { id: 'r1', kind: 'riser', x: 0.5, y: 0.3, widthM: 2.4, depthM: 2.4, heightM: 0.3 },
    { id: 'dr', kind: 'player', code: 'DR', label: 'Drums and all of the percussion', x: 0.5, y: 0.3 },
    { id: 'e1', kind: 'power', x: 0.1, y: 0.1, count: 2, amps: 20 },
    { id: 'e2', kind: 'power', x: 0.9, y: 0.1, count: 2, amps: 20 },
  ],
};

describe('the list under the stage', () => {
  // A stage so narrow that no caption has a place.
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(50);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(30);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(74);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(14);
  });
  afterEach(() => vi.restoreAllMocks());

  it('counts the equal ones and names the riser as everywhere else', () => {
    const { container } = render(<StagePlotView plot={plot} units="imperial" />);
    const said = [...container.querySelectorAll('[data-plot-under] > span')].map((e) => e.textContent);
    expect(said).toEqual(['Riser 8 × 8 ft · 1 ft', 'DR Drums and all of the percussion', '2 × Power drop (2 × 20 A)']);
  });
});

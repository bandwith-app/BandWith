import { describe, expect, it } from 'vitest';
import { edgeMask } from '../StageClick';

// A square inside left no light where an iPhone's screen curves: the inside is a curve too.
describe('the beat light at the edge of the screen', () => {
  it('has four curved corners as wide as the screen’s own, and strips only between them', () => {
    const mask = edgeMask(62);
    expect(mask.match(/radial-gradient\(circle at [^,]+, transparent calc\(62px - /g)).toHaveLength(4);
    expect(mask.match(/\/ 62px 62px no-repeat/g)).toHaveLength(4);
    expect(mask.match(/calc\(100% - 2 \* 62px/g)).toHaveLength(4);
  });
  it('on a square screen the corners are as wide as the light, never empty', () => {
    expect(edgeMask(0).match(/\/ var\(--bw-click-width, 14px\) var\(--bw-click-width, 14px\) no-repeat/g)).toHaveLength(4);
  });
});

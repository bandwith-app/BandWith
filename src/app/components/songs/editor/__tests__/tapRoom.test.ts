import { describe, expect, it } from 'vitest';
import { tapRoom } from '../tapRoom';

type Letters = [number, number][];
const check = (letters: Letters, min: number, max: number) => {
  const rooms = tapRoom(letters, min, max);
  rooms.forEach((r, i) => {
    const [left, right] = letters[i];
    expect(r.x).toBeGreaterThanOrEqual(min);
    expect(r.x + r.w).toBeLessThanOrEqual(max + 0.001);
    // Its own letters always pick it.
    expect(r.x).toBeLessThanOrEqual(left);
    expect(r.x + r.w).toBeGreaterThanOrEqual(right);
    if (i) expect(r.x).toBeGreaterThanOrEqual(rooms[i - 1].x + rooms[i - 1].w - 0.001);
  });
  return rooms.map((r) => Math.round(r.w));
};

describe('tapRoom', () => {
  it('gives each chord of "C G Am | F x2" 44 px, as they are drawn at 390', () => {
    for (const w of check([[44, 58], [73, 89], [106, 134], [156, 167]], 0, 358)) expect(w).toBeGreaterThanOrEqual(44);
  });

  it('a chord alone: 44 px around it, not the whole line', () => {
    expect(tapRoom([[100, 110]], 0, 358)).toEqual([{ x: 83, w: 44 }]);
  });

  it('at the line’s edge it grows on the other side', () => {
    expect(tapRoom([[0, 12]], 0, 358)).toEqual([{ x: 0, w: 44 }]);
    expect(check([[346, 358]], 0, 358)).toEqual([44]);
  });

  it('many chords in little room share all of it, and none is over another', () => {
    const letters: Letters = Array.from({ length: 12 }, (_, i) => [i * 30 + 4, i * 30 + 18]);
    for (const w of check(letters, 0, 358)) expect(w).toBeGreaterThanOrEqual(22);
  });

  it('any line: inside the edges, over its own letters, never over the next', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 300; k++) {
      const letters: Letters = [];
      let x = rnd() * 20;
      while (x < 300) {
        const w = 8 + rnd() * 50;
        letters.push([x, x + w]);
        x += w + 8 + rnd() * 40;
      }
      check(letters, 0, letters[letters.length - 1][1] + rnd() * 30);
    }
  });
});

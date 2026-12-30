import { describe, it, expect, afterEach } from 'vitest';
import { revealRow } from '../revealRow';

const place = (el: Element, top: number, height: number) => {
  el.getBoundingClientRect = () => ({ top, bottom: top + height, height, left: 0, right: 100, width: 100, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
};

/** A list 600 px tall with its head pinned over the first 100 and a button over the last 80. */
const build = (rowTop: number) => {
  document.body.innerHTML = '<div id="list" style="overflow-y:auto"><div class="bw-hub-head"></div><button id="row"></button><div class="bw-sticky-cta"></div></div>';
  const list = document.getElementById('list')!;
  Object.defineProperties(list, { scrollHeight: { value: 2000 }, clientHeight: { value: 600 } });
  list.scrollTop = 500;
  place(list, 0, 600);
  place(list.firstElementChild!, 0, 100);
  place(list.lastElementChild!, 520, 80);
  const row = document.getElementById('row')!;
  place(row, rowTop, 72);
  return { list, row };
};

afterEach(() => {
  document.body.innerHTML = '';
});

describe('a row that lights up is seen whole', () => {
  it('half under the foot, the list moves up by what is missing', () => {
    const { list, row } = build(500);
    revealRow(row);
    expect(list.scrollTop).toBe(500 + (572 - 520));
  });
  it('half under the pinned head, it moves down', () => {
    const { list, row } = build(60);
    revealRow(row);
    expect(list.scrollTop).toBe(460);
  });
  it('whole already, nothing moves', () => {
    const { list, row } = build(200);
    revealRow(row);
    expect(list.scrollTop).toBe(500);
  });
});

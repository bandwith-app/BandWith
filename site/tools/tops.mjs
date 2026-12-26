#!/usr/bin/env node
/**
 * The color of each picture's top edge (src/content/tops.json), read from the pictures themselves
 * (academy/public/shots): the site paints the phone's status bar with it. Run it after pictures are taken again.
 *
 *   node site/tools/tops.mjs            # writes the colors that changed
 *   node site/tools/tops.mjs --check    # only says which ones differ, exit 1 if any
 *   node site/tools/tops.mjs --shots <folder>   # reads the pictures of another folder
 * Needs dwebp (`brew install webp`).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const at = args.indexOf('--shots');
const SHOTS = at >= 0 ? path.resolve(args[at + 1]) : path.resolve(HERE, '../../academy/public/shots');
const FILE = path.resolve(HERE, '../src/content/tops.json');
const tops = JSON.parse(readFileSync(FILE, 'utf8'));

/** The middle color of the first row, as [r, g, b]: a corner or an icon on the edge doesn't move it. */
const topOf = (file) => {
  const ppm = execFileSync('dwebp', ['-quiet', '-ppm', file, '-o', '-'], { maxBuffer: 1 << 28 });
  const [head, w] = /^P6\s+(\d+)\s+\d+\s+255\s/.exec(ppm.subarray(0, 60).toString('latin1'));
  const row = ppm.subarray(head.length, head.length + Number(w) * 3);
  return [0, 1, 2].map((c) => [...row].filter((_, i) => i % 3 === c).sort((a, b) => a - b)[Number(w) >> 1]);
};
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

const changed = [];
for (const [id, was] of Object.entries(tops)) {
  const file = path.join(SHOTS, `${id}.webp`);
  if (!existsSync(file)) continue;
  const now = topOf(file);
  // The picture's compression moves a color by a step or two: that is the same color.
  if (Math.max(...rgb(was).map((v, i) => Math.abs(v - now[i]))) <= 3) continue;
  tops[id] = `#${now.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  changed.push(`${id}  ${was} -> ${tops[id]}`);
}
console.log(changed.length ? `${changed.length} top edges changed\n  ${changed.join('\n  ')}` : 'Top edges: all as the pictures');
if (args.includes('--check')) process.exit(changed.length ? 1 : 0);
if (changed.length) writeFileSync(FILE, `{\n${Object.entries(tops).map(([k, v]) => `"${k}": "${v}"`).join(',\n')}\n}`);

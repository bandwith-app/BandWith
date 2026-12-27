#!/usr/bin/env node
/**
 * The pieces the site cuts from the Academy's pictures (src/content/regions.json, and the guide's page), aimed again after a retake.
 * Each piece of the committed picture is looked for, up and down, in the new one: found, its region moves with it;
 * not found, somebody has to look. A region changed by hand since the last commit is left as it is.
 *
 *   node site/tools/aim.mjs [--write] [--sheet <file.html>] [--ok songs/2,stage/0]   # --ok: looked at, right where it is
 *   --was <commit>   the pictures and regions of another commit (default HEAD)
 * Exit 1 while a piece is not found. Needs dwebp.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2), opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const FILE = path.join(ROOT, 'site/src/content/regions.json'), WAS = opt('--was', 'HEAD'), OK = opt('--ok', '').split(',');
const git = (file) => execFileSync('git', ['show', `${WAS}:${file}`], { cwd: ROOT, maxBuffer: 1 << 28 });
const was = JSON.parse(git('site/src/content/regions.json')), now = JSON.parse(readFileSync(FILE, 'utf8'));
/** The guide's own pieces, written in its page: 'shot', [top, bottom]. */
const GUIDE = 'site/src/content/guides/bandManagementApp.ts';
const inGuide = (text) => Object.fromEntries([...String(text).matchAll(/'([a-z0-9-]+)', \[([\d.]+), ([\d.]+)\]/g)].map(([, shot, t, b]) => [`guide/${shot}`, { shot, device: 'phone', region: [Number(t), Number(b)] }]));
Object.assign(was, inGuide(git(GUIDE)));
Object.assign(now, inGuide(readFileSync(path.join(ROOT, GUIDE), 'utf8')));
/** A mean difference (0 to 255) a piece may have and still be the same piece: a changed date or name stays under, another card doesn't. */
const SAME = 6;
/** One row out of two, 60 columns wide, in gray. */
const W = 60;
const rows = (webp) => {
  const size = execFileSync('dwebp', ['-quiet', '-ppm', '-o', '-', '--', '-'], { input: webp, maxBuffer: 1 << 28 });
  const [head, w, h] = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(size.subarray(0, 60).toString('latin1'));
  const width = Number(w), n = Number(h) >> 1, px = size.subarray(head.length), out = new Float32Array(n * W);
  for (let y = 0; y < n; y++) for (let c = 0; c < W; c++) {
    let sum = 0, k = 0;
    for (let x = Math.floor(c * width / W); x < Math.floor((c + 1) * width / W); x += 2) { const i = (y * 2 * width + x) * 3; sum += px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11; k++; }
    out[y * W + c] = sum / k;
  }
  return { n, out, width, height: Number(h) };
};
const cache = new Map();
const pictures = (id) => {
  if (!cache.has(id)) { const f = `academy/public/shots/${id}.webp`; const a = git(f), b = readFileSync(path.join(ROOT, f)); cache.set(id, a.equals(b) ? null : [rows(a), rows(b), a]); }
  return cache.get(id);
};

const found = [], lost = [], cards = [];
for (const [key, r] of Object.entries(now)) {
  const id = `${r.shot}@${r.device}`, before = was[key];
  if (!before || before.shot !== r.shot || before.device !== r.device || before.region.join() !== r.region.join()) { cards.push([key, id, before?.region ?? r.region, r.region, 'by hand']); continue; }
  const pair = pictures(id);
  if (!pair) continue;
  const [a, b] = pair, top = Math.round(r.region[0] * a.n), size = Math.round((r.region[1] - r.region[0]) * a.n);
  // A region may cut the sides too: [top, bottom, left, right].
  const sides = r.region.slice(2), l = Math.floor((sides[0] ?? 0) * W), e = Math.ceil((sides[1] ?? 1) * W);
  let best = [Infinity, 0];
  const at = (y) => { let d = 0; for (let i = 0; i < size; i++) for (let c = l; c < e; c++) d += Math.abs(a.out[(top + i) * W + c] - b.out[(y + i) * W + c]); return d / (size * (e - l)); };
  const here = Math.round(r.region[0] * b.n);
  for (let y = 0; y + size <= b.n; y++) { const d = at(y); if (d < best[0]) best = [d, y]; }
  // The same place wins a near tie: a flat piece fits a little everywhere.
  if (here + size <= b.n && at(here) <= best[0] + 0.4) best = [at(here), here];
  const to = best[1] === here && a.n === b.n ? r.region : [...[best[1] / b.n, (best[1] + size) / b.n].map((v) => Math.round(v * 1000) / 1000), ...sides];
  const good = best[0] <= SAME || OK.includes(key);
  if (!good) lost.push(`${key}  ${id}  nearest ${to.join(' to ')}, difference ${best[0].toFixed(1)}`);
  else if (best[0] <= SAME && to.join() !== r.region.join()) { found.push(`${key}  ${id}  ${r.region.join(' to ')} -> ${to.join(' to ')}`); now[key] = { ...r, region: to }; }
  cards.push([key, id, before.region, good ? now[key].region : to, good ? `difference ${best[0].toFixed(1)}` : 'NOT FOUND']);
}
console.log(`${cards.length} pieces from new pictures: ${found.length} moved, ${lost.length} not found`);
for (const x of found) console.log(`  moved      ${x}`);
for (const x of lost) console.log(`  NOT FOUND  ${x}`);
if (args.includes('--write') && found.length) {
  let text = readFileSync(FILE, 'utf8');
  for (const [key, r] of Object.entries(now)) text = text.replace(new RegExp(`("${key}": \\{[^}]*"region": \\[\\s*)[\\d.]+(,\\s*)[\\d.]+`), `$1${r.region[0]}$2${r.region[1]}`);
  writeFileSync(FILE, text);
  let guide = readFileSync(path.join(ROOT, GUIDE), 'utf8');
  for (const [key, r] of Object.entries(now)) if (key.startsWith('guide/')) guide = guide.replace(new RegExp(`('${r.shot}', \\[)[\\d.]+, [\\d.]+`), `$1${r.region[0]}, ${r.region[1]}`);
  writeFileSync(path.join(ROOT, GUIDE), guide);
}

// Before and after, side by side, with the alt texts the site gives that picture: the eye has the last word.
const sheet = opt('--sheet', '');
if (sheet) {
  const alts = new Map(), dist = path.join(ROOT, 'site/dist');
  const walk = (d) => readdirSync(d).flatMap((f) => { const p = path.join(d, f); return statSync(p).isDirectory() ? (/^(it|es|assets|shots|og|videos)$/.test(f) ? [] : walk(p)) : f.endsWith('.html') ? [p] : []; });
  if (existsSync(dist)) for (const f of walk(dist)) for (const [tag] of readFileSync(f, 'utf8').matchAll(/<img [^>]*src="\/shots\/[^>]*>/g)) {
    const id = /shots\/([^"]+)\.webp/.exec(tag)[1], alt = /alt="([^"]*)"/.exec(tag)?.[1];
    if (alt) (alts.get(id) ?? alts.set(id, new Set()).get(id)).add(alt);
  }
  const cut = (webp, [t, b, l = 0, r = 1]) => {
    const { width, height } = rows(webp), wide = 1 / (r - l);
    return `<div style="width:300px;overflow:hidden;position:relative;aspect-ratio:${width * (r - l)}/${height * (b - t)};background:#333"><img src="data:image/webp;base64,${webp.toString('base64')}" style="position:absolute;width:${wide * 100}%;left:${-l * wide * 100}%;top:0;transform:translateY(-${t * 100}%)"></div>`;
  };
  writeFileSync(sheet, `<!doctype html><meta charset="utf-8"><title>Pieces, before and after</title><body style="font:15px system-ui;background:#111;color:#eee">${cards.sort((x) => (x[4] === 'NOT FOUND' ? -1 : 1)).map(([key, id, o, n, note]) =>
    `<section style="display:inline-block;margin:14px;vertical-align:top;width:620px"><h3 style="color:${note === 'NOT FOUND' ? '#ff6b6b' : '#d7fe3f'}">${key} · ${id} · ${note}</h3><div style="display:flex;gap:16px">${cut(git(`academy/public/shots/${id}.webp`), o)}${cut(readFileSync(path.join(ROOT, `academy/public/shots/${id}.webp`)), n)}</div><p>${[...(alts.get(id) ?? [])].join('<br>')}</p></section>`).join('')}`);
  console.log(`Look at them: ${sheet}`);
}
process.exit(lost.length ? 1 : 0);

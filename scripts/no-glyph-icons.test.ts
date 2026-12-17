// @vitest-environment node
/**
 * Our icons, always (owner, 12-15): the UI draws icons only from BandWith's own
 * set (src/app/components/icons, the site sprite in site/partials/sprite.html),
 * never with unicode or emoji glyphs. Glyphs fall back to whatever font the
 * device has: on iOS ↗ ▶ ✔ ⚠ ☎ ✉ turn into blue emoji boxes.
 *
 * This scans the app, the standalone pages (quote, rider, deputy), the site and
 * the Academy content for glyph icons. Comments are skipped. Allowed:
 * - a → or ← between two words, as typography ("Settings → Billing");
 * - ♭ ♯ (chords and keys) and © ® ™ (never in the list below);
 * - the few lines in ALLOWED, each with its reason.
 *
 * In the app use <ArrowUpRight />, <Check />, <X />… ; in the plain-TS pages
 * the same drawing from ./glyphs (iconSvg); in the Academy the inline tokens
 * :x: :check: :refresh: :play: :move: :down: ; on the site the sprite (#i-…).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SCAN = [
  'src',
  'site/src',
  'site/partials',
  'academy/content',
  'academy/src',
  'quote.html',
  'rider.html',
  'deputy.html',
  'index.html',
];

/** Glyphs that stand in for icons. */
const GLYPHS = '↗↘↖↙↔↕⇄⇆→←↑↓↻↺⟳⟲▾▴▸◂✓✔✕✗✖✘★☆⚠✉☎⏱▶◀⏸⏯⏭⏮⏹✎✏';
const EMOJI = /\p{Extended_Pictographic}/u;
const TEXT_OK = new Set(['©', '®', '™']);
/** A lone '×' string used as a close icon. (W × D and "× 3" quantities are fine.) */
const LONE_TIMES = /(['`])×\1/;

/** Lines that may keep a glyph, with why. Keep this short. */
const ALLOWED: { file: string | RegExp; line: RegExp; why: string }[] = [
  { file: 'src/lib/songListImport.ts', line: /const BULLET = /, why: 'parses bullets in pasted song lists' },
  { file: 'src/app/components/notifications/NotificationDetailModal.tsx', line: /\.replace\(/, why: 'strips a leading emoji from old notification titles' },
  { file: 'src/app/AuthenticatedApp.tsx', line: /\.replace\("💬 ", ""\)/, why: 'strips the emoji old chat pushes carry in their title' },
  // TEMPORARY (12-15): the fix-comms session is rewriting this link; the sweep's last PR removes these two.
  { file: 'src/app/components/onboarding/JoinerNoInvites.tsx', line: /t\('Or create your own band →'\)/, why: 'sign-up link, being replaced in flight' },
  { file: /^src\/lib\/i18n\/locales\/\w+\.ts$/, line: /^\s*"Or create your own band →":/, why: 'its translations, being replaced in flight' },
  // TEMPORARY (12-15): the quote-client-choice session is rewriting these two; the sweep's last PR removes them.
  { file: 'src/quote.ts', line: /const arrow = \(\) => h\('span', \{ class: 'arrow'/, why: 'quote page ↗, being replaced in flight' },
  { file: 'src/quote.ts', line: /state === 'done' \? h\('span', \{ 'aria-hidden': 'true' \}, ' ✓'\)/, why: 'quote step ✓, being replaced in flight' },
];

const SKIP_FILE = /(__tests__|\.test\.|\.spec\.|\.d\.ts$)/;
const SKIP_DIR = new Set(['node_modules', 'dist', '__snapshots__', 'public']);
const EXT = /\.(tsx?|jsx?|mjs|css|html|json)$/;

function files(rel: string, out: string[] = []): string[] {
  const abs = path.join(ROOT, rel);
  if (statSync(abs).isFile()) return [...out, rel];
  for (const e of readdirSync(abs, { withFileTypes: true })) {
    const r = path.join(rel, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIR.has(e.name)) files(r, out);
    } else if (EXT.test(e.name) && !SKIP_FILE.test(r)) out.push(r);
  }
  return out;
}

const blank = (m: string) => m.replace(/[^\n]/g, ' ');

/** Comments out, line numbers kept. Strings keep their // (urls). */
export function stripComments(src: string, file: string): string {
  let s = src.replace(/<!--[\s\S]*?-->/g, blank);
  if (file.endsWith('.json')) return s;
  s = s.replace(/\/\*[\s\S]*?\*\//g, blank);
  // a // comment: at line start or after whitespace / code, not inside a url (https://)
  s = s.replace(/(^|[\s;{}(),])\/\/[^\n]*/g, (m, pre: string) => pre + blank(m.slice(pre.length)));
  return s;
}

/** The glyph icons on one line (empty when the line is fine). */
export function glyphIcons(line: string): string[] {
  const found: string[] = [];
  const chars = Array.from(line);
  chars.forEach((ch, i) => {
    if (TEXT_OK.has(ch)) return;
    if (!GLYPHS.includes(ch) && !EMOJI.test(ch)) return;
    if ((ch === '→' || ch === '←') && /\S/.test(chars[i - 2] ?? '') && chars[i - 1] === ' ' && chars[i + 1] === ' ' && /\S/.test(chars[i + 2] ?? '')) {
      return; // typography between two words
    }
    found.push(ch);
  });
  if (LONE_TIMES.test(line)) found.push('×');
  return found;
}

describe('no glyph icons', () => {
  it('tells typography from icons', () => {
    expect(glyphIcons('Settings → Billing')).toEqual([]);
    expect(glyphIcons("t('OPENER → ENCORE')")).toEqual([]);
    expect(glyphIcons("t('Or create your own band →')")).toEqual(['→']);
    expect(glyphIcons("h('span', {}, '↗')")).toEqual(['↗']);
    expect(glyphIcons('content: "▶";')).toEqual(['▶']);
    expect(glyphIcons('tap ✕ to close')).toEqual(['✕']);
    expect(glyphIcons("label: '🔥 hot'")).toEqual(['🔥']);
    expect(glyphIcons("h('span', {}, '×')")).toEqual(['×']);
    expect(glyphIcons('© 2026 BandWith · B♭ major')).toEqual([]);
    expect(glyphIcons('2×3 grid')).toEqual([]);
    expect(glyphIcons('<span className="bw-label-sm">×</span>')).toEqual([]);
  });

  it('skips comments but not strings with urls', () => {
    const src = "// ↗ here\nconst a = 'https://x.y/↗';\n/* ✓ */ const b = 1;";
    const lines = stripComments(src, 'a.ts').split('\n');
    expect(glyphIcons(lines[0])).toEqual([]);
    expect(glyphIcons(lines[1])).toEqual(['↗']);
    expect(glyphIcons(lines[2])).toEqual([]);
  });

  it('finds none in the app, the client pages, the site or the Academy', () => {
    const bad: string[] = [];
    for (const file of SCAN.flatMap((r) => files(r))) {
      const lines = stripComments(readFileSync(path.join(ROOT, file), 'utf8'), file).split('\n');
      lines.forEach((line, i) => {
        const found = glyphIcons(line);
        if (!found.length) return;
        if (ALLOWED.some((a) => (typeof a.file === 'string' ? a.file === file : a.file.test(file)) && a.line.test(line))) return;
        bad.push(`${file}:${i + 1} ${found.join(' ')}  ${line.trim().slice(0, 100)}`);
      });
    }
    expect(bad, `Use BandWith icons, not glyphs:\n${bad.join('\n')}`).toEqual([]);
  });

  it('draws no third-party icon set in the app (lucide-react and friends)', () => {
    const bad = files('src').filter((file) =>
      /from ['"](lucide-react|react-icons[^'"]*|@heroicons\/[^'"]+|@radix-ui\/react-icons)['"]/.test(
        readFileSync(path.join(ROOT, file), 'utf8'),
      ),
    );
    expect(bad, 'Import icons from @/app/components/icons').toEqual([]);
  });
});

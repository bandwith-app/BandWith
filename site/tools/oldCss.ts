/**
 * The demos of the feature pages (ui/demos/*) and the pages not redrawn yet keep
 * the styles they were written with (src/styles), but only inside `.old`: the new
 * look (src/look) never sees them, and they never see the new look. Built from the
 * source files on every build, so a demo fixed in src/styles is fixed here too.
 *
 *   import 'virtual:bw-old.css';
 */
import { readFileSync, readdirSync } from 'fs';
import path from 'path';
import type { Plugin } from 'vite';

const STYLES = path.resolve(__dirname, '../src/styles');
const read = (f: string) => readFileSync(path.join(STYLES, f), 'utf8');
const noComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/** Cuts every `@<rule> … { … }` block out of the css (balanced braces) and returns [blocks, rest]. */
export function cutBlocks(css: string, at: string): [string[], string] {
  const out: string[] = [];
  for (let i; (i = css.indexOf(at)) >= 0;) {
    let j = css.indexOf('{', i), d = 0;
    do { if (css[j] === '{') d++; if (css[j] === '}') d--; j++; } while (d && j < css.length);
    out.push(css.slice(i, j));
    css = css.slice(0, i) + css.slice(j);
  }
  return [out, css];
}

/** The old styles, nested in `.old` (keyframes and font faces stay global). */
export function oldCss(extra: string[] = []) {
  const files = ['base.css', 'stage.css', 'roles.css', 'parts.css', 'answers.css', 'pricing.css', 'get.css', 'gig.css', ...extra,
    ...readdirSync(path.join(STYLES, 'demos')).filter((f) => f.endsWith('.css')).map((f) => `demos/${f}`)];
  let css = files.map((f) => noComments(read(f))).join('\n');
  // the feature page's small drawn fragments (.fr-*, .frag*)
  css += '\n' + noComments(read('feature.css')).split('\n').filter((l) => /^\.(fr-|frag)/.test(l.trim())).join('\n');
  css = css.replace(/@import[^;]+;/g, '');
  const [faces, a] = cutBlocks(css, '@font-face');
  const [frames, b] = cutBlocks(a, '@keyframes');
  // rules about the page itself (html, body) are the frame's: dropped whole, even in a list of selectors
  const body = b
    .replace(/([^{}]+)\{([^{}]*)\}/g, (rule, sel: string, decl: string) =>
      sel.trim().startsWith('@') ? rule : sel.split(',').some((x) => /^(html|body)\b/.test(x.trim())) ? ''
        // 12-11: `main` is the nest itself (<main class="old">): `.old main:has(#period-month:checked)` matched nothing,
        // and the Monthly / Yearly switch of the pricing page changed no price.
        : /(^|,)\s*main(?![\w-])/.test(sel) ? `${sel.replace(/(^|,)(\s*)main(?![\w-])/g, '$1$2&')}{${decl}}` : rule)
    .replace(/(^|[\s,}]):root\b/g, '$1&');
  return [...faces, ...frames].join('\n') + '\n.old{\n' + body + '\n}\n';
}

export function oldCssPlugin(): Plugin {
  const ID = 'virtual:bw-old.css';
  const RES = '\0' + ID;
  return {
    name: 'bw-old-css',
    resolveId: (id) => (id === ID ? RES : null),
    load(id) {
      if (id !== RES) return null;
      this.addWatchFile(STYLES);
      return oldCss();
    },
  };
}

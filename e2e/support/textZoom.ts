import type { Page } from '@playwright/test';

/**
 * The Android app's larger text as its WebView does it: every font size, wherever it is set, and every line
 * height in px is multiplied; spaces, icons and boxes stay. Unlike `largeText` (which enlarges what is already
 * drawn), the app's own measures run on the enlarged words, as on the phone: src/lib/textScale.ts, FitText,
 * useWordFit and src/styles/large-text.css all take part. Call it before the page opens.
 */
export async function textZoom(page: Page, factor = 2): Promise<void> {
  await page.addInitScript((k) => {
    // Sizes that follow the parent's are enlarged already.
    const follows = /^\s*(-?[\d.]+(em|%)|inherit|initial|unset|revert(-layer)?|normal)?\s*$/i;
    // Part of the parent's size, with px beside it: only the px grow.
    const partly = /(^|[\s(,])-?[\d.]+(em|%)/i;
    const zoomed = (v: string) => {
      if (follows.test(v) || v.includes('--bw-zoomed')) return v;
      if (partly.test(v)) return `calc(${v.replace(/([\d.]+)px\b/g, (_, n: string) => `${parseFloat(n) * k}px`)} + 0px * var(--bw-zoomed, 1))`;
      return `calc((${v}) * var(--bw-zoomed, ${k}))`;
    };
    const px = (v: string) => (/^\s*[\d.]+px\s*$/.test(v) ? `${parseFloat(v) * k}px` : v);

    const proto = CSSStyleDeclaration.prototype;
    const set = proto.setProperty;
    const fix = (d: CSSStyleDeclaration) => {
      const size = d.getPropertyValue('font-size');
      if (size && zoomed(size) !== size) set.call(d, 'font-size', zoomed(size), d.getPropertyPriority('font-size'));
      const line = d.getPropertyValue('line-height');
      if (line && px(line) !== line) set.call(d, 'line-height', px(line), d.getPropertyPriority('line-height'));
    };

    // The style sheets, once each; the page's own size (rem) stays.
    const done = new WeakSet<CSSRule>();
    const walk = (rules: CSSRuleList) => {
      for (const r of Array.from(rules)) {
        if (done.has(r)) continue;
        done.add(r);
        if (r instanceof CSSStyleRule && !/^(:root|html|:host)(,|$|\s*$)/.test(r.selectorText)) fix(r.style);
        // A size inside a rule's own @media or @container (Tailwind's `max-[80px]:text-[15px]`).
        else if (!(r instanceof CSSStyleRule) && r.constructor.name === 'CSSNestedDeclarations') fix((r as unknown as CSSStyleRule).style);
        const inner = (r as CSSGroupingRule).cssRules;
        if (inner?.length) walk(inner);
      }
    };
    let bodySet = false;
    const sheets = () => {
      // Words with no size of their own take the root's, which stays (rem): they grow too.
      if (!bodySet && document.body) {
        bodySet = true;
        const own = document.createElement('style');
        own.textContent = `@layer base { body { font-size: calc(16px * var(--bw-zoomed, ${k})) } }`;
        document.head.prepend(own);
      }
      for (const s of Array.from(document.styleSheets)) {
        try { walk(s.cssRules); } catch { /* another site's */ }
      }
    };

    // What the app writes on an element.
    const wrap = (name: string, fixValue: (v: string) => string) => {
      const css = name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
      Object.defineProperty(proto, name, {
        configurable: true,
        get(this: CSSStyleDeclaration) { return this.getPropertyValue(css); },
        set(this: CSSStyleDeclaration, v: string) { set.call(this, css, v == null || v === '' ? '' : fixValue(String(v))); },
      });
    };
    wrap('fontSize', zoomed);
    wrap('lineHeight', px);
    proto.setProperty = function (this: CSSStyleDeclaration, n: string, v: string | null, p?: string) {
      set.call(this, n, n === 'font-size' && v ? zoomed(v) : n === 'line-height' && v ? px(v) : (v as string), p);
    };
    const text = Object.getOwnPropertyDescriptor(proto, 'cssText')!;
    Object.defineProperty(proto, 'cssText', {
      configurable: true,
      get: text.get,
      set(this: CSSStyleDeclaration, v: string) { text.set!.call(this, v); fix(this); },
    });

    new MutationObserver(sheets).observe(document, { childList: true, subtree: true });
    document.addEventListener('load', sheets, true);
  }, factor);
}

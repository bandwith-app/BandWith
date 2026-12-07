import { describe, expect, it } from 'vitest';

/**
 * A Capacitor plugin is a Proxy: every property is a native call, `then`
 * included. A Promise that resolves to the plugin itself calls a native
 * `then` that never answers, and everything after it hangs (iOS purchases,
 * 12-07). Take the plugin out of the module where it is used
 * (`const { X } = await import(...)`, `.then(({ X }) => X.call())`), or keep
 * it in a box (`{ api: m.X }`), never `.then((m) => m.X)` / `.then(({ X }) => X)`.
 */
const SRC = import.meta.glob<string>(['../../**/*.{ts,tsx}', '!../../**/__tests__/**', '!../../**/*.test.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

const PLUGIN_PROXY_RESOLVED: readonly RegExp[] = [
  // import('…').then((m) => m.Plugin)
  /\.then\(\s*\(?\s*(\w+)\s*\)?\s*=>\s*\1\.[A-Z]\w*\s*\)/,
  // import('…').then(({ Plugin }) => Plugin)
  /\.then\(\s*\(\s*\{\s*([A-Z]\w*)\s*\}\s*\)\s*=>\s*\1\s*\)/,
];

const resolvesToPluginProxy = (code: string): boolean => PLUGIN_PROXY_RESOLVED.some((re) => re.test(code));

describe('Capacitor plugins are never the value of a Promise', () => {
  it('the guard catches both shapes and lets the safe ones through', () => {
    expect(resolvesToPluginProxy("sdk ??= import('@revenuecat/purchases-capacitor').then((m) => m.Purchases);")).toBe(true);
    expect(resolvesToPluginProxy("import('@capacitor/app').then(m => m.App)")).toBe(true);
    expect(resolvesToPluginProxy("import('@capacitor/app').then(({ App }) => App)")).toBe(true);
    expect(resolvesToPluginProxy("import('@revenuecat/purchases-capacitor').then((m) => ({ api: m.Purchases }))")).toBe(false);
    expect(resolvesToPluginProxy("import('@capacitor/keyboard').then(({ Keyboard }) => Keyboard.hide())")).toBe(false);
    expect(resolvesToPluginProxy("const { App } = await import('@capacitor/app');")).toBe(false);
  });

  it('no file in src resolves a Promise with a plugin', () => {
    const files = Object.keys(SRC);
    expect(files.length).toBeGreaterThan(50);
    expect(files.filter((f) => resolvesToPluginProxy(SRC[f]))).toEqual([]);
  });
});

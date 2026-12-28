import '@testing-library/jest-dom';
import { vi } from 'vitest';

// Build checks (scripts/bundle-*.test.ts) run in Node, without a DOM.
const hasDom = typeof window !== 'undefined';

// Mock matchMedia for components that use media queries
if (hasDom) Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// Mock ResizeObserver: a class, so `new ResizeObserver(...)` works (a vi.fn with an
// arrow implementation is not a constructor in Vitest 4).
(globalThis as any).ResizeObserver = class {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
};

// Mock IntersectionObserver
// A class: `new` on a mocked arrow function throws.
(globalThis as any).IntersectionObserver = class {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
  root = null;
  rootMargin = '';
  thresholds = [];
};

// Mock scrollTo
if (hasDom) window.scrollTo = vi.fn();

// Mock crypto for UUID generation
Object.defineProperty(globalThis, 'crypto', {
  value: {
    randomUUID: () => 'test-uuid-' + Math.random().toString(36).substring(7),
    getRandomValues: (arr: Uint8Array) => {
      for (let i = 0; i < arr.length; i++) {
        arr[i] = Math.floor(Math.random() * 256);
      }
      return arr;
    },
  },
});

// Polyfill localStorage for Node.js 22+ / Vitest jsdom compatibility
const storageMap = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => storageMap.get(key) ?? null,
  setItem: (key: string, value: string) => storageMap.set(key, String(value)),
  removeItem: (key: string) => storageMap.delete(key),
  clear: () => storageMap.clear(),
  get length() { return storageMap.size; },
  key: (i: number) => Array.from(storageMap.keys())[i] ?? null,
};
Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock, configurable: true, writable: true });
if (hasDom) Object.defineProperty(window, 'localStorage', { value: localStorageMock, configurable: true, writable: true });

// Suppress console errors during tests (optional)
// Uncomment if tests are too noisy
// vi.spyOn(console, 'error').mockImplementation(() => {});
// vi.spyOn(console, 'warn').mockImplementation(() => {});

// The app loads only the language in use (src/lib/i18n). Tests switch
// language synchronously, so every dictionary is in from the start
// (lazyLocales.test.ts checks the loading on a fresh module).
if (hasDom) {
  const { loadLocale } = await import('@/lib/i18n');
  await Promise.all((['it', 'es', 'fr', 'de', 'pt'] as const).map(loadLocale));
}

// What opens by itself waits its turn (lib/autoOpen.ts): in tests it comes at once, and each test is a new session.
// No import here: a module loaded by this file can't be mocked by a test.
(globalThis as { __bwAutoSettle?: number }).__bwAutoSettle = 0;
if (hasDom) {
  const { beforeEach } = await import('vitest');
  beforeEach(() => (globalThis as { __bwAutoReset?: () => void }).__bwAutoReset?.());
}

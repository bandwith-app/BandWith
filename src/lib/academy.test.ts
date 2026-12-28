import { Capacitor } from '@capacitor/core';
import { describe, expect, it, vi } from 'vitest';
import { ARTICLES, BY_ID, SHOTS } from '../../academy/content';
import { SHOT_FILES } from '../../academy/content/shotFiles';
import { academyDevice, academyUrl } from './academy';
import { tourSteps, type TourRole } from './guidedTour';

// Every "?" button and tour card links to an Academy article by id: a typo
// would open an empty guide, so check them all against academy/content.

const SOURCES = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/*.test.*', '!/src/**/__tests__/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

const linkedIds = (): { file: string; id: string }[] => {
  const out: { file: string; id: string }[] = [];
  for (const [file, src] of Object.entries(SOURCES)) {
    // <AcademyHelpButton article="x" /> or article={cond ? 'x' : 'y'}
    for (const m of src.matchAll(/<AcademyHelpButton[^>]*?article=(\{[^}]*\}|"[^"]*")/gs)) {
      // (skip the compared values in conditions like viewMode === 'songs')
      for (const q of m[1].replace(/[!=]==?\s*['"][^'"]*['"]/g, '').matchAll(/['"]([a-z0-9-]+)['"]/g)) out.push({ file, id: q[1] });
    }
    // Tour cards and other targets: article: 'x'
    for (const m of src.matchAll(/\barticle:\s*'([a-z0-9-]+)'/g)) out.push({ file, id: m[1] });
  }
  return out;
};

/** "?" buttons only: <AcademyHelpButton article=…>. */
const helpButtonIds = (): Set<string> => {
  const ids = new Set<string>();
  for (const src of Object.values(SOURCES)) {
    for (const m of src.matchAll(/<AcademyHelpButton[^>]*?article=(\{[^}]*\}|"[^"]*")/gs)) {
      for (const q of m[1].replace(/[!=]==?\s*['"][^'"]*['"]/g, '').matchAll(/['"]([a-z0-9-]+)['"]/g)) ids.add(q[1]);
    }
  }
  return ids;
};

/** The guided tour's steps per role (tourSteps): role → article ids. */
const tourArticles = (): Record<string, string[]> => {
  const out: Record<string, string[]> = {};
  for (const role of ['admin', 'member', 'deputy', 'solo'] as TourRole[]) out[role] = tourSteps(role, (x) => x).map((s) => s.article);
  return out;
};

// Live mode without signal and voice parts (plan §3 and §5): each guide opens
// from a "?" on its own screen, and the tour points admins and members to them.
// Count-in and Follow the tempo get theirs once those screens are final.
const LIVE_GUIDES = [
  'live-mode-offline',
  'offline-and-live-settings',
  'offline-members-ready',
  'changes-without-signal',
  'voice-parts',
  'mark-voice-parts',
  'who-sings-what',
  'highlight-my-part',
];

describe('BandWith Academy links', () => {
  it('every live and voice guide has a "?" on its screen', () => {
    const ids = helpButtonIds();
    expect(LIVE_GUIDES.filter((id) => !ids.has(id))).toEqual([]);
  });

  // UX audit A-19: read from the tour people see (the old welcome cards are gone).
  it('every guided tour step opens an existing article; Home steps open the Home guide (A-17)', () => {
    const tour = tourArticles();
    for (const [role, ids] of Object.entries(tour)) {
      expect(ids.filter((id) => !BY_ID.has(id)), role).toEqual([]);
    }
    expect(tour.admin[0]).toBe('home-screen');
    expect(tour.member[0]).toBe('home-screen');
  });

  it('finds the app links', () => {
    expect(linkedIds().length).toBeGreaterThan(15);
  });

  it('every app link points to an existing article', () => {
    const missing = linkedIds().filter(({ id }) => !BY_ID.has(id));
    expect(missing).toEqual([]);
  });

  it('every related guide exists', () => {
    const missing = ARTICLES.flatMap((a) => (a.related ?? []).filter((id) => !BY_ID.has(id)).map((id) => `${a.id} → ${id}`));
    expect(missing).toEqual([]);
  });

  it('builds embed URLs', () => {
    expect(academyUrl({ article: 'create-a-gig' }, 'dark')).toMatch(/index\.html\?embed=1&theme=dark&lang=en#\/a\/create-a-gig$/);
    expect(academyUrl({ role: 'member' }, 'light')).toMatch(/#\/role\/member$/);
    expect(academyUrl(null, 'light')).toMatch(/#\/$/);
    expect(academyUrl({ role: 'admin' }, 'dark', 'duoBook')).toMatch(/\?embed=1&theme=dark&device=duoBook&lang=en#\/role\/admin$/);
    // The iPhone and iPad app asks for the guide without other mobile platforms.
    const spy = vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('ios');
    expect(academyUrl(null, 'light', 'phone')).toMatch(/&device=phone&os=ios&lang=en#\/$/);
    spy.mockReturnValue('android');
    expect(academyUrl(null, 'light', 'phone')).toMatch(/&device=phone&os=android&lang=en#\/$/);
    spy.mockReturnValue('web');
    expect(academyUrl(null, 'light', 'phone')).not.toContain('os=');
    spy.mockRestore();
  });

  it('tells the guide which device it is on', () => {
    const base = { duo: false, laptop: false, twoPane: false, wide: false, native: true, finePointer: false };
    expect(academyDevice(base)).toBe('phone');
    expect(academyDevice({ ...base, wide: true })).toBe('tablet');
    expect(academyDevice({ ...base, wide: true, twoPane: true })).toBe('tablet');
    expect(academyDevice({ ...base, wide: true, native: false, finePointer: true })).toBe('web');
    expect(academyDevice({ ...base, native: false, finePointer: true })).toBe('phone');
    expect(academyDevice({ ...base, duo: true })).toBe('duoClosed');
    expect(academyDevice({ ...base, duo: true, wide: true, twoPane: true })).toBe('duoBook');
    expect(academyDevice({ ...base, duo: true, laptop: true })).toBe('duoLaptop');
  });

  it('every screenshot file belongs to a shot, and the index matches the files', () => {
    const files = Object.keys(import.meta.glob('/academy/public/shots/*'))
      .map((f) => f.split('/').pop()!)
      .sort();
    const listed = Object.entries(SHOT_FILES)
      .flatMap(([id, devices]) => devices.map((d) => `${id}@${d}.webp`))
      .sort();
    expect(files).toEqual(listed);
    expect(Object.keys(SHOT_FILES).filter((id) => !SHOTS.has(id))).toEqual([]);
  });

  it('every screenshot in a guide exists', () => {
    const missing = ARTICLES.flatMap((a) =>
      a.body.flatMap((b) =>
        b.type !== 'shot' ? [] : !SHOTS.has(b.id) || (b.device && !SHOT_FILES[b.id]?.includes(b.device)) ? [`${a.id} → ${b.id}${b.device ? `@${b.device}` : ''}`] : [],
      ),
    );
    expect(missing).toEqual([]);
  });
});

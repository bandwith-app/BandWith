/**
 * The privacy pages say what the app really does, in the three languages. The
 * App Privacy answers in App Store Connect repeat them, so both are checked
 * against the code.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');
const files = (dir: string, ext: RegExp): string[] =>
  readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? (d.name === '__tests__' || d.name === 'node_modules' ? [] : files(`${dir}/${d.name}`, ext)) : ext.test(d.name) ? [`${dir}/${d.name}`] : [],
  );

const PAGES = {
  en: { file: 'public/legal/privacy.html', position: /\blocation\b/i, bluetooth: /location permission before an app may look for nearby devices over Bluetooth/, never: /BandWith never reads your device's position/, database: /Our database\..*Supabase.*app stores.*gig.*IP address/ },
  it: { file: 'public/legal/privacy-it.html', position: /\bposizione\b/i, bluetooth: /permesso di posizione prima che un’app possa cercare dispositivi vicini via Bluetooth/, never: /BandWith non legge mai la posizione del dispositivo/, database: /Il nostro database\..*Supabase.*store di app.*concerto.*indirizzo IP/ },
  es: { file: 'public/legal/privacy-es.html', position: /ubicación|\bposición\b/i, bluetooth: /permiso de ubicación antes de que una app pueda buscar dispositivos cercanos por Bluetooth/, never: /BandWith nunca lee la posición del dispositivo/, database: /Nuestra base de datos\..*Supabase.*tiendas de apps.*concierto.*dirección IP/ },
} as const;

const uses = (dirs: string[], ext: RegExp, what: RegExp) => dirs.flatMap((d) => files(d, ext)).filter((f) => what.test(read(f)));

describe('the app never asks where you are', () => {
  it('in the page, in Swift or in Java', () => {
    expect(uses(['src', 'academy/src', 'site/src'], /\.tsx?$/, /navigator\.geolocation|getCurrentPosition|watchPosition/)).toEqual([]);
    expect(uses(['ios/App/App'], /\.swift$/, /CoreLocation|CLLocation/)).toEqual([]);
    expect(uses(['android/app/src/main/java'], /\.(java|kt)$/, /LocationManager|FusedLocation|getLastKnownLocation/)).toEqual([]);
    expect(read('package.json')).not.toMatch(/geolocation/);
    expect(read('ios/App/App/Info.plist')).not.toMatch(/NSLocation/);
  });

  it('only Android 11 and older ask for the permission, to find devices over Bluetooth', () => {
    const asked = read('android/app/src/main/AndroidManifest.xml').match(/<uses-permission[^>]*ACCESS_(?:FINE|COARSE)_LOCATION[^>]*>/g) ?? [];
    expect(asked).toHaveLength(2);
    for (const a of asked) expect(a).toContain('android:maxSdkVersion="30"');
  });
});

describe.each(Object.entries(PAGES))('the privacy page (%s)', (_, page) => {
  const lines = read(page.file).split('\n');

  it('says location only for the Bluetooth permission and what Google derives from the IP address', () => {
    const said = lines.filter((l) => page.position.test(l) && !/<th>/.test(l) && !/\bIP\b/.test(l));
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(page.bluetooth);
    expect(said[0]).toMatch(page.never);
  });

  it('says what the website asks our database, with no counter of free spots: it has none', () => {
    expect(lines.filter((l) => /spot counter|spots are left|contatore dei posti|contador de plazas/i.test(l))).toEqual([]);
    // All the website asks our database: the store banner's switch and a public gig page.
    const asked = files('site/src', /\.ts$/).flatMap((f) => [...read(f).matchAll(/\/rest\/v1\/([\w/]+)/g)].map((m) => m[1]));
    expect(asked.sort()).toEqual(['rpc/bw_public_gig', 'rpc/bw_store_banner']);
    const website = read(page.file).split('id="website"')[1].split('<h2')[0];
    expect(website).toMatch(page.database);
  });
});

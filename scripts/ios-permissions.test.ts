/**
 * iOS closes the app when it reaches the camera, the microphone or the photo
 * library without a text that says why (Info.plist). This test reads every
 * file input and every native plugin, works out what iOS offers from it, and
 * fails when the text is missing, in Info.plist or in one of the six languages.
 *
 * What an <input type="file"> offers in the iOS web view (WebKit):
 *   no `accept`          files, photo library, camera with photo and video
 *   images               files, photo library, camera (photo)
 *   videos               files, photo library, camera (video, with sound)
 *   anything else        files only
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@capacitor/core', async (orig) => {
  const real = await orig<typeof import('@capacitor/core')>();
  return { ...real, Capacitor: { ...real.Capacitor, getPlatform: () => 'ios' } };
});
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));

const { pickerAccept } = await import('../src/lib/filePick');

const ROOT = path.resolve(__dirname, '..');
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');
const LANGS = ['en', 'it', 'es', 'fr', 'de', 'pt'];

const CAMERA = 'NSCameraUsageDescription';
const MIC = 'NSMicrophoneUsageDescription';
const PHOTOS = 'NSPhotoLibraryUsageDescription';
const SAVE = 'NSPhotoLibraryAddUsageDescription';

const IMAGE = /^(image\/.+|\.(png|jpe?g|heic|heif|webp|gif|tiff?|bmp))$/i;
const VIDEO = /^(video\/.+|\.(mp4|mov|m4v|webm|avi))$/i;

/** The keys an input needs on iOS, from its `accept` there (undefined = no filter). */
export function keysFor(accept: string | undefined): string[] {
  const types = (accept ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  if (!types.length || types.includes('*/*')) return [CAMERA, MIC, PHOTOS];
  const image = types.some((x) => IMAGE.test(x));
  const video = types.some((x) => VIDEO.test(x));
  return [...(image || video ? [CAMERA, PHOTOS] : []), ...(video ? [MIC] : [])];
}

/** `accept={…}` that is not a plain text, by its source, with what it is on iOS. */
const songFiles = () => import('../src/lib/services/songFiles');
const EXPRESSIONS: Record<string, () => Promise<string | undefined>> = {
  'songFileAccept()': async () => (await songFiles()).songFileAccept(),
  // QuickAddSong: songFileAccept() with nothing added while there is no filter.
  'fileAccept === undefined ? undefined : pickerAccept(`${fileAccept},${SONG_FILE_ACCEPT}`)': async () => pickerAccept((await songFiles()).songFileAccept() ?? ''),
  SONG_FILE_ACCEPT: async () => (await songFiles()).SONG_FILE_ACCEPT,
  // The editor's Import (2.0). A suggestion has no score files.
  "[suggesting ? '' : songFileAccept(), SONG_FILE_ACCEPT].filter(Boolean).join(',')": async () => {
    const { songFileAccept, SONG_FILE_ACCEPT } = await songFiles();
    return [songFileAccept(), SONG_FILE_ACCEPT].filter(Boolean).join(',');
  },
  CHAT_FILE_ACCEPT: async () => (await import('../src/lib/chatFiles')).CHAT_FILE_ACCEPT,
  BAND_FILE_ACCEPT: async () => (await import('../src/lib/services/bandFiles')).BAND_FILE_ACCEPT,
  SONG_LIST_ACCEPT: async () => (await import('../src/lib/songListImport')).SONG_LIST_ACCEPT,
};

/** What an input's `accept` comes to on iOS: pickerAccept() is the app's own, the rest is listed above. */
async function onIos(expression: string): Promise<string | undefined> {
  const wrapped = /^pickerAccept\(([\s\S]*)\)$/.exec(expression)?.[1];
  if (wrapped !== undefined) {
    const inner = await onIos(wrapped);
    return inner === undefined ? undefined : pickerAccept(inner);
  }
  const plain = /^'([^']*)'$/.exec(expression)?.[1];
  if (plain !== undefined) return plain;
  expect(Object.keys(EXPRESSIONS), 'say in EXPRESSIONS what this accept is on iOS').toContain(expression);
  return EXPRESSIONS[expression]();
}

const sources = (dir: string): string[] =>
  readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((d) => {
    const p = `${dir}/${d.name}`;
    if (d.isDirectory()) return d.name === '__tests__' || d.name === 'node_modules' ? [] : sources(p);
    return /\.tsx?$/.test(d.name) && !/\.test\.tsx?$/.test(d.name) ? [p] : [];
  });

interface FileInput { at: string; accept: string | undefined; expression: string | null }

function fileInputs(file: string): FileInput[] {
  const text = read(file);
  if (!/['"]file['"]/.test(text)) return [];
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: FileInput[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) {
      const attr = (name: string) => n.attributes.properties.find((p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText() === name)?.initializer;
      const type = attr('type')?.getText();
      if (type && /['"]file['"]/.test(type)) {
        const a = attr('accept');
        const inner = a && ts.isJsxExpression(a) ? a.expression : a;
        const literal = inner && ts.isStringLiteralLike(inner) ? inner.text : undefined;
        found.push({
          at: `${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`,
          accept: literal,
          expression: inner && literal === undefined ? inner.getText().replace(/\s+/g, ' ') : null,
        });
      }
    }
    // document.createElement('input') with type = 'file'
    if (ts.isBinaryExpression(n) && /\.type$/.test(n.left.getText()) && /^['"]file['"]$/.test(n.right.getText())) {
      found.push({ at: `${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`, accept: undefined, expression: 'made in code' });
    }
    // setAttribute('type', 'file') and createElement('input', { type: 'file' })
    if (
      (ts.isCallExpression(n) && /\.setAttribute$/.test(n.expression.getText()) && /^['"]type['"]$/.test(n.arguments[0]?.getText() ?? '') && /^['"]file['"]$/.test(n.arguments[1]?.getText() ?? '')) ||
      (ts.isPropertyAssignment(n) && /^['"]?type['"]?$/.test(n.name.getText()) && /^['"]file['"]$/.test(n.initializer.getText()) && /createElement\(/.test(n.parent.parent.getText().slice(0, 40)))
    ) {
      found.push({ at: `${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`, accept: undefined, expression: 'made in code' });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}

const INPUTS = ['src', 'academy/src'].flatMap(sources).flatMap(fileInputs);

const plist = read('ios/App/App/Info.plist');
const plistText = (key: string) => new RegExp(`<key>${key}</key>\\s*<string>([^<]+)</string>`).exec(plist)?.[1];
const strings = Object.fromEntries(
  LANGS.map((l) => [l, new Map([...read(`ios/App/App/${l}.lproj/InfoPlist.strings`).matchAll(/^"([^"]+)" = "(.*)";$/gm)].map((m) => [m[1], m[2]]))]),
);

/** Native plugins: the keys each one can reach. A new one fails here until it is listed. */
const PODS: Record<string, string[]> = {
  Capacitor: [],
  CapacitorCordova: [],
  AparajitaCapacitorBiometricAuth: ['NSFaceIDUsageDescription'],
  AparajitaCapacitorSecureStorage: [],
  CapacitorCommunityBluetoothLe: ['NSBluetoothAlwaysUsageDescription'],
  CapacitorFirebaseAnalytics: [], // without the advertising id: no tracking prompt
  'CapacitorFirebaseAnalytics/AnalyticsWithoutAdIdSupport': [],
  CapacitorFirebaseCrashlytics: [],
  CapacitorApp: [],
  CapacitorBrowser: [], // Safari's own permissions
  CapacitorFileTransfer: [],
  CapacitorFilesystem: [], // the app's own folders
  CapacitorHaptics: [],
  CapacitorKeyboard: [],
  CapacitorLocalNotifications: [], // asked in code, no text in Info.plist
  CapacitorPushNotifications: [],
  CapacitorShare: [SAVE], // the share sheet's Save Image / Save Video
  CapacitorSplashScreen: [],
  CapacitorStatusBar: [],
  RevenuecatPurchasesCapacitor: [],
};

/** Apple frameworks the app's own Swift uses: the keys each one can reach. */
const FRAMEWORKS: Record<string, string[]> = {
  AVFoundation: [], // playback only: see the test below
  AuthenticationServices: [],
  Capacitor: [],
  CoreBluetooth: ['NSBluetoothAlwaysUsageDescription'],
  CryptoKit: [],
  Foundation: [],
  Network: [], // the kind of connection only (NWPathMonitor): nothing looked for on the local network
  QuickLook: [SAVE], // the preview's own share button
  StoreKit: [],
  UIKit: [],
  UserNotifications: [],
  WebKit: [SAVE], // a long press on a picture: Save to Photos
};

const hasText = (key: string) => {
  expect(plistText(key), `${key} in Info.plist`).toBeTruthy();
  for (const l of LANGS) expect(strings[l].get(key), `${key} in ${l}.lproj`).toBeTruthy();
};

describe('iOS permission texts', () => {
  it('finds the app’s file inputs', () => {
    expect(INPUTS.length).toBeGreaterThanOrEqual(15);
  });

  it.each(INPUTS.map((i) => [i.at, i] as const))('%s has a text for all it can open', async (_, input) => {
    const accept = input.expression ? await onIos(input.expression) : input.accept;
    for (const key of keysFor(accept)) hasText(key);
  });

  it('knows what each accept opens', () => {
    expect(keysFor(undefined)).toEqual([CAMERA, MIC, PHOTOS]);
    expect(keysFor('video/*')).toContain(MIC);
    expect(keysFor('image/*')).toEqual([CAMERA, PHOTOS]);
    expect(keysFor('audio/*,.mid')).toEqual([]);
  });

  it('knows every native plugin, with a text for what it reaches', () => {
    const pods = [...new Set([...read('ios/App/Podfile').matchAll(/^\s*pod ['"]([^'"]+)['"]/gm)].map((m) => m[1]))];
    expect(pods.filter((p) => !(p in PODS))).toEqual([]);
    for (const p of pods) for (const key of PODS[p]) hasText(key);
  });

  it('knows every framework of the app’s own Swift, with a text for what it reaches', () => {
    const swift = (readdirSync(path.join(ROOT, 'ios/App/App'), { recursive: true }) as string[]).filter((f) => f.endsWith('.swift') && !f.startsWith('public')).map((f) => read(`ios/App/App/${f}`)).join('\n');
    const used = [...new Set([...swift.matchAll(/^\s*(?:@\w+\s+)*import (?:(?:class|struct|enum|protocol|func|var|let|typealias) )?(\w+)/gm)].map((m) => m[1]))];
    expect(used.filter((f) => !(f in FRAMEWORKS))).toEqual([]);
    for (const f of used) for (const key of FRAMEWORKS[f]) hasText(key);
    // AVFoundation plays; recording would need the microphone's reason in its text.
    expect(swift).not.toMatch(/\.playAndRecord|\.record\b|AVAudioRecorder|AVCaptureDevice|requestRecordPermission/);
  });

  it('has no file input in the pages that ship as they are', () => {
    const pages = (readdirSync(path.join(ROOT, 'public'), { recursive: true }) as string[]).filter((f) => f.endsWith('.html'));
    expect(pages.length).toBeGreaterThan(5);
    expect(pages.filter((f) => /type=["']?file/i.test(read(`public/${f}`)))).toEqual([]);
  });

  it('asks the web view for nothing else (microphone, camera, location)', () => {
    const uses = ['src', 'academy/src'].flatMap(sources).filter((f) => /getUserMedia|navigator\.geolocation|DeviceMotionEvent|webkitSpeechRecognition/.test(read(f)));
    expect(uses).toEqual([]);
  });

  it('says every text in each language, the English one as in Info.plist', () => {
    const keys = [...plist.matchAll(/<key>(NS\w+UsageDescription)<\/key>/g)].map((m) => m[1]);
    for (const l of LANGS) expect([...strings[l].keys()].filter((k) => k.endsWith('UsageDescription')).sort(), l).toEqual([...keys].sort());
    for (const k of keys) {
      expect(strings.en.get(k), k).toBe(plistText(k));
      for (const l of LANGS.slice(1)) expect(strings[l].get(k), `${l} ${k}`).not.toBe(strings.en.get(k));
    }
  });
});

/** App Privacy on App Store Connect (read Dec 23, 2026): the app's own manifest says the same, type by type. */
describe('the privacy manifest matches App Privacy on App Store Connect', () => {
  const xml = read('ios/App/App/PrivacyInfo.xcprivacy');
  const T = 'NSPrivacyCollectedDataType';
  const found = Object.fromEntries(
    [...xml.matchAll(/<key>NSPrivacyCollectedDataType<\/key>([\s\S]*?)<\/dict>/g)].map(([, d]) => {
      const flag = (key: string) => new RegExp(`<key>${T}${key}</key>\\s*<(true|false)/>`).exec(d)?.[1];
      const type = new RegExp(`<string>${T}(?!Purpose)(\\w+)</string>`).exec(d)![1];
      const purposes = [...d.matchAll(new RegExp(`<string>${T}Purpose(\\w+)</string>`, 'g'))].map((m) => m[1]);
      return [type, `${flag('Linked') === 'true' ? 'linked' : 'not linked'}, ${purposes.join(' + ')}${flag('Tracking') === 'false' ? '' : ', TRACKING'}`];
    }),
  );
  it('has the 16 types, with the same use', () => {
    expect(found).toEqual({
      Name: 'linked, AppFunctionality',
      EmailAddress: 'linked, AppFunctionality',
      PhoneNumber: 'linked, AppFunctionality',
      Contacts: 'linked, AppFunctionality',
      EmailsOrTextMessages: 'linked, AppFunctionality',
      PhotosorVideos: 'linked, AppFunctionality',
      AudioData: 'linked, AppFunctionality',
      OtherUserContent: 'linked, AppFunctionality',
      OtherFinancialInfo: 'linked, AppFunctionality',
      PurchaseHistory: 'linked, AppFunctionality',
      UserID: 'linked, AppFunctionality',
      DeviceID: 'linked, AppFunctionality + Analytics',
      CoarseLocation: 'not linked, Analytics',
      ProductInteraction: 'not linked, Analytics',
      CrashData: 'not linked, AppFunctionality',
      OtherDiagnosticData: 'not linked, AppFunctionality',
    });
    expect(xml.match(/<key>NSPrivacyCollectedDataType<\/key>/g)).toHaveLength(16);
  });
  it('never tracks', () => {
    expect(xml).toMatch(/<key>NSPrivacyTracking<\/key>\s*<false\/>\s*<key>NSPrivacyTrackingDomains<\/key>\s*<array\/>/);
  });
});

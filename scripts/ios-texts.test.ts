/**
 * The iPhone and iPad app says nothing about other mobile platforms: no
 * Android, Google Play, APK, nor TestFlight (App Review Guideline 2.3.10).
 *
 * - The legal and help pages ship in every app: neutral words only.
 * - The app's own texts: a text may name another platform only when it is
 *   listed in NOT_ON_IOS with why an iPhone never shows it.
 * - The guide: src/lib/__tests__/academyIos.test.ts.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { OTHER_PLATFORMS } from '../academy/content/ios';

const ROOT = path.resolve(__dirname, '..');
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');

const APK_FAREWELL = 'the last APK before Google Play (isApkFarewellBuild: Android only)';
const NOT_ON_IOS: Record<string, string> = {
  'BandWith is now on Google Play': APK_FAREWELL,
  'This version of BandWith is retiring. Get the new one from Google Play and sign in with the same account: your bands, songs and plan are all there.': APK_FAREWELL,
  'Get it on Google Play': APK_FAREWELL,
  'BandWith from Google Play is on this device. Remove this old version so there’s only one: nothing is lost, it’s all in your account.': APK_FAREWELL,
  'Android asks once before BandWith can install updates. Tap Allow, turn on “Allow from this source”, then come back.': 'the APK updater (androidUpdate.ts: Android only)',
  'Update from Google Play to get the latest fixes and features. Nothing is lost.': 'iOS says the App Store (SoftUpdate.test.tsx)',
  'Renews automatically until you cancel. Cancel anytime in Google Play, at least a day before it renews.': 'iOS says the App Store (PlanSection: store === "apple")',
  'You pay for Pro on {band} through Google Play. Cancel it there first, or it keeps renewing.': 'iOS says another app store (SettingsView.deleteCheck.test.tsx)',
  'Android and the web; it then shows on every device signed in to Google': 'iOS says in the browser (CalendarSyncSection.test.tsx)',
  'Google Play: ': 'iOS sends our own page (inviteMessage.test.ts)',
};
/** The store's name alone, put into a text: only in these files, only for the Google store. */
const STORE_NAME_IN: Record<string, string> = {
  'src/app/components/band/hub/useLeaveReview.tsx': 'Leave a review: the iPhone app offers the App Store only (IdentityHub.review.test.tsx)',
  'src/app/components/plans/PlanSection.tsx': 'the Restore purchases answer: iOS says App Store (PlanSection.ahead.test.tsx)',
};
/** Texts outside t(), with where they are. */
const NOT_ON_IOS_FILES: Record<string, string> = {
  'src/lib/storeBanner.ts': 'the web banner to the stores (never inside the native app)',
};

const files = (dir: string): string[] =>
  readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((d) => {
    const p = `${dir}/${d.name}`;
    if (d.isDirectory()) return d.name === '__tests__' || p === 'src/test' || p === 'src/lib/i18n/locales' ? [] : files(p);
    return /\.tsx?$/.test(d.name) && !/\.(test|d)\.tsx?$/.test(d.name) ? [p] : [];
  });

/** A text someone can read: with a space, or a name alone inside JSX. Not ids, keys, paths, addresses. */
function texts(file: string): string[] {
  const src = read(file);
  if (!OTHER_PLATFORMS.test(src)) return [];
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: string[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isImportDeclaration(n)) return;
    // Notes for us in the console are not for the person.
    if (ts.isCallExpression(n) && /^console\./.test(n.expression.getText())) return;
    if (ts.isJsxText(n)) out.push(n.text.trim());
    else if (ts.isStringLiteralLike(n) || n.kind === ts.SyntaxKind.TemplateHead || n.kind === ts.SyntaxKind.TemplateMiddle || n.kind === ts.SyntaxKind.TemplateTail) {
      const text = (n as ts.LiteralLikeNode).text;
      const jsx = ts.isJsxAttribute(n.parent) && !/^(className|data-|id|key|aria-labelledby|aria-describedby)/.test(n.parent.name.getText());
      const css = /\[[^\]]*=/.test(text);
      if (!css && (/\s/.test(text.trim()) || (jsx && /^[A-Z]/.test(text)))) out.push(text);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out.filter((t) => OTHER_PLATFORMS.test(t));
}

describe('the iOS app names no other mobile platform', () => {
  const pages = readdirSync(path.join(ROOT, 'public/legal')).filter((f) => f.endsWith('.html'));

  it.each(pages)('public/legal/%s', (page) => {
    const lines = read(`public/legal/${page}`).split('\n');
    expect(lines.filter((l) => OTHER_PLATFORMS.test(l) || /\bwaitlist|lista d.attesa|lista de espera|\(GitHub\)/i.test(l))).toEqual([]);
  });

  it('the app’s own texts', () => {
    const found = files('src').filter((f) => !(f in NOT_ON_IOS_FILES)).flatMap((f) => texts(f).map((t) => [f, t]));
    // The scan works: it finds the texts of the other builds.
    expect(new Set(found.map(([, t]) => t)).size).toBeGreaterThanOrEqual(8);
    expect(found.filter(([f, t]) => !(t in NOT_ON_IOS) && !(t === 'Google Play' && f in STORE_NAME_IN))).toEqual([]);
  });

  it('every listed text is still in the app', () => {
    const all = new Set(files('src').flatMap(texts));
    expect(Object.keys(NOT_ON_IOS).filter((t) => !all.has(t))).toEqual([]);
  });

  it.each(['it', 'es', 'fr', 'de', 'pt'])('a translation names one only where the English does (%s)', async (l) => {
    const dict = (await import(`../src/lib/i18n/locales/${l}.ts`)).default as Record<string, string>;
    const wrong = Object.entries(dict).filter(([en, tr]) => (OTHER_PLATFORMS.test(tr) || OTHER_PLATFORMS.test(en)) && !(en in NOT_ON_IOS));
    expect(wrong).toEqual([]);
  });

  it('the permission texts and the app name', () => {
    for (const l of ['en', 'it', 'es', 'fr', 'de', 'pt']) expect(read(`ios/App/App/${l}.lproj/InfoPlist.strings`)).not.toMatch(OTHER_PLATFORMS);
    expect(read('ios/App/App/Info.plist')).not.toMatch(OTHER_PLATFORMS);
  });
});

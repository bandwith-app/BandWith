import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * R8 on the Google Play build (12-11): Google Play flagged 1.0.27 (24.6 MB of DEX, not optimized).
 * R8 reads nothing by name, so what Capacitor reads at run time must be kept: without the
 * annotation rule the app opened, then crashed at the first permission check.
 */
const read = (path: string) => readFileSync(resolve(__dirname, '..', path), 'utf8');
const gradle = read('android/app/build.gradle');
const buildTypes = gradle.slice(gradle.indexOf('buildTypes {'), gradle.indexOf('androidComponents {'));
const play = buildTypes.slice(buildTypes.indexOf('play {'));
const rules = read('android/app/proguard-rules.pro').replace(/^#.*$/gm, '');

describe('the Google Play build is optimized by R8', () => {
  it('turns R8 on for play, with the optimizing defaults and our rules', () => {
    expect(play).toMatch(/minifyEnabled true/);
    expect(play).toContain("getDefaultProguardFile('proguard-android-optimize.txt')");
    expect(play).toContain("'proguard-rules.pro'");
  });

  it('leaves the tester APK as it is', () => {
    expect(buildTypes.slice(0, buildTypes.indexOf('play {'))).toMatch(/release \{[\s\S]*minifyEnabled false/);
  });

  it('keeps the annotations the Capacitor bridge reads', () => {
    expect(rules).toMatch(/-keep @interface com\.getcapacitor\.annotation\.\*\* \{ \*; \}/);
    expect(rules).toMatch(/-keep @interface com\.getcapacitor\.PluginMethod \{ \*; \}/);
  });

  it('keeps line numbers for crash reports', () => {
    expect(rules).toMatch(/-keepattributes SourceFile,LineNumberTable/);
  });
});

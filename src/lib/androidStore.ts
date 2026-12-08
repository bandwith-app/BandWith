/**
 * Which Android build this is. The tester APK (com.bandwith.app) comes from
 * GitHub releases and updates itself (src/lib/androidUpdate.ts). The Google
 * Play build (fun.bandwith.app, scripts/release-play.sh) is built with
 * VITE_ANDROID_STORE=play: Play updates it, so it never looks for an APK,
 * and it buys only through Google Play, never by sending an admin to the web
 * (Play payments policy).
 */
type Env = Record<string, string | boolean | undefined>;

export const PLAY_PACKAGE = 'fun.bandwith.app';
export const PLAY_LISTING_URL = `https://play.google.com/store/apps/details?id=${PLAY_PACKAGE}`;

export const isPlayBuild = (env: Env = import.meta.env as Env): boolean => env.VITE_ANDROID_STORE === 'play';

/**
 * The onboarding, kept on the device so it picks up where it was left (UX
 * review 12-13, #1). A reload or an app the system closed (a bandleader off
 * to their contacts for the bandmates' emails) used to start again from
 * "What brings you here?", and the band, made only by the last tap, was lost.
 *
 * The band itself is on the server from "Name your band" on; this keeps the
 * step reached and what was typed (profile, invites, songs) so the screens
 * can come back as they were. A `bw:` key: signing out clears it with the
 * rest of the account's local data (clearOfflineCache).
 */
import type { CurrencyCode } from '@/lib/currency';
import type { MemberInvite, OnboardingSong } from './OnboardingContext';

export const ONBOARDING_RESUME_KEY = 'bw:onboarding-resume';

/** Older than this, the entry is forgotten (a sign-up left for a month starts fresh). */
const MAX_AGE_MS = 30 * 86_400_000;

export interface SentInvite {
  inviteUrl: string | null;
  emailSent: boolean;
  /** Sent minutes ago: a second one is refused for 10 minutes (emailSent stays true). */
  emailRecent?: boolean;
  /** 220: false when the name and instrument typed did not save with the invite. */
  detailsSaved?: boolean;
}

export interface SavedOnboarding {
  v: 1;
  userId: string;
  path: 'creator' | 'solo';
  currentStep: number;
  /** The band made on "Name your band" (null before it, and on the solo path). */
  bandId: string | null;
  bandData: { name: string; avatarUrl?: string; currency?: CurrencyCode } | null;
  profileData: { fullName: string; instruments: string[]; customInstrument?: string; phone?: string } | null;
  invites: MemberInvite[];
  /** Invites already sent, by email (sending again would email twice). */
  sentInvites: Record<string, SentInvite>;
  songs: OnboardingSong[];
  /** Songs already in the band's repertoire, by onboarding id. */
  savedSongIds: string[];
  /** The website setlist the songs step was given (its songs are saved with it). */
  siteListId?: string;
  startedAt: string | null;
  savedAt: number;
}

/** A photo picked before the band existed is a data URL: never kept in localStorage. */
function withoutInlinePhoto(bandData: SavedOnboarding['bandData']): SavedOnboarding['bandData'] {
  if (!bandData) return null;
  const { avatarUrl, ...rest } = bandData;
  return avatarUrl && !avatarUrl.startsWith('data:') ? { ...rest, avatarUrl } : rest;
}

export function saveOnboardingResume(entry: SavedOnboarding): void {
  try {
    localStorage.setItem(ONBOARDING_RESUME_KEY, JSON.stringify({ ...entry, bandData: withoutInlinePhoto(entry.bandData) }));
  } catch {
    // Storage full or blocked: the band is on the server anyway.
  }
}

export function loadOnboardingResume(userId: string | null | undefined): SavedOnboarding | null {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(ONBOARDING_RESUME_KEY);
    if (!raw) return null;
    const entry = JSON.parse(raw) as SavedOnboarding;
    if (entry?.v !== 1 || entry.userId !== userId) return null;
    return entry;
  } catch {
    return null;
  }
}

export function clearOnboardingResume(): void {
  try {
    localStorage.removeItem(ONBOARDING_RESUME_KEY);
  } catch {
    /* storage blocked */
  }
}

/**
 * Whether a saved onboarding is picked up for this account now:
 * - its own, recent, and past "What brings you here?";
 * - on the band path, the band it made is still one of the account's bands
 *   (deleted or left meanwhile: the app opens as usual);
 * - before the band exists (or solo), only for an account with no band at
 *   all (joined one from an invite meanwhile: the app opens on it).
 */
export function shouldResumeOnboarding(
  entry: SavedOnboarding | null,
  ctx: { userId: string; bandIds: readonly string[]; now?: number },
): boolean {
  if (!entry || entry.userId !== ctx.userId) return false;
  if ((ctx.now ?? Date.now()) - entry.savedAt > MAX_AGE_MS) return false;
  if (entry.path !== 'creator' && entry.path !== 'solo') return false;
  if (entry.currentStep < 1) return false;
  if (entry.bandId) return ctx.bandIds.includes(entry.bandId);
  return ctx.bandIds.length === 0;
}

/**
 * The onboarding picks up where it was left (UX review 12-13, #1): a reload
 * or an app the system closed used to send a new bandleader back to "What
 * brings you here?" with no band. The step reached and what was typed are
 * kept on the device; the band itself exists on the server from "Name your
 * band" on.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  ONBOARDING_RESUME_KEY,
  clearOnboardingResume,
  loadOnboardingResume,
  saveOnboardingResume,
  shouldResumeOnboarding,
  type SavedOnboarding,
} from '../onboardingResume';

const ME = '10000001-0000-4000-8000-000000000001';
const BAND = 'b0000000-0000-4000-8000-000000000042';

const saved = (over: Partial<SavedOnboarding> = {}): SavedOnboarding => ({
  v: 1,
  userId: ME,
  path: 'creator',
  currentStep: 4,
  bandId: BAND,
  bandData: { name: 'Night Owls' },
  profileData: { fullName: 'Alex Rivera', instruments: ['guitar'] },
  invites: [],
  sentInvites: {},
  savedSongIds: [],
  songs: [],
  startedAt: '2026-12-13T15:00:00.000Z',
  savedAt: Date.now(),
  ...over,
});

beforeEach(() => localStorage.clear());

describe('keeping the onboarding on the device', () => {
  it('reads back what it saved, for the same account only', () => {
    saveOnboardingResume(saved());
    expect(loadOnboardingResume(ME)?.bandId).toBe(BAND);
    expect(loadOnboardingResume('someone-else')).toBeNull();
  });

  it('is a bw: key, so signing out wipes it with the rest of the account', () => {
    expect(ONBOARDING_RESUME_KEY.startsWith('bw:')).toBe(true);
  });

  it('never keeps a photo inline (a big data URL in localStorage)', () => {
    saveOnboardingResume(saved({ bandData: { name: 'Night Owls', avatarUrl: 'data:image/jpeg;base64,AAAA' } }));
    expect(loadOnboardingResume(ME)?.bandData).toEqual({ name: 'Night Owls' });
    saveOnboardingResume(saved({ bandData: { name: 'Night Owls', avatarUrl: 'https://cdn.example.com/a.jpg' } }));
    expect(loadOnboardingResume(ME)?.bandData?.avatarUrl).toBe('https://cdn.example.com/a.jpg');
  });

  it('forgets it on clear, and ignores a broken entry', () => {
    saveOnboardingResume(saved());
    clearOnboardingResume();
    expect(loadOnboardingResume(ME)).toBeNull();
    localStorage.setItem(ONBOARDING_RESUME_KEY, '{not json');
    expect(loadOnboardingResume(ME)).toBeNull();
  });
});

describe('when the onboarding resumes', () => {
  const ctx = (bandIds: string[]) => ({ userId: ME, bandIds, now: Date.now() });

  it('resumes the band path while the band made in it is still there', () => {
    expect(shouldResumeOnboarding(saved(), ctx([BAND]))).toBe(true);
  });

  it('does not resume if that band is gone (deleted, or left)', () => {
    expect(shouldResumeOnboarding(saved(), ctx([]))).toBe(false);
    expect(shouldResumeOnboarding(saved(), ctx(['another-band']))).toBe(false);
  });

  it('resumes a step before the band exists only for an account with no band', () => {
    const early = saved({ bandId: null, currentStep: 2 });
    expect(shouldResumeOnboarding(early, ctx([]))).toBe(true);
    expect(shouldResumeOnboarding(early, ctx(['joined-meanwhile']))).toBe(false);
  });

  it('resumes the solo path at its profile step', () => {
    expect(shouldResumeOnboarding(saved({ path: 'solo', bandId: null, currentStep: 1 }), ctx([]))).toBe(true);
  });

  it('never resumes another account, a stale entry or the first screens', () => {
    expect(shouldResumeOnboarding(saved({ userId: 'x' }), ctx([BAND]))).toBe(false);
    expect(shouldResumeOnboarding(saved({ savedAt: Date.now() - 31 * 86_400_000 }), ctx([BAND]))).toBe(false);
    expect(shouldResumeOnboarding(saved({ currentStep: 0, bandId: null }), ctx([]))).toBe(false);
    expect(shouldResumeOnboarding(null, ctx([BAND]))).toBe(false);
  });
});

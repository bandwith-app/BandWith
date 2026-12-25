import { describe, it, expect, vi } from 'vitest';

const upsert = vi.fn(() => ({ select: () => ({ single: async () => ({ data: null, error: null }) }) }));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ from: () => ({ upsert }), auth: { getUser: async () => ({}), onAuthStateChange: () => ({}), getSession: async () => ({}), signOut: async () => ({}), updateUser: async () => ({}) } }) }));

describe('saving the onboarding progress', () => {
  it('is one row per person: the conflict is on user_id, so a later save updates it', async () => {
    vi.stubEnv('VITE_DEMO_MODE', 'false');
    vi.stubEnv('VITE_SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'test-key');
    const { updateOnboardingProgress } = await import('../supabase');
    await updateOnboardingProgress('u1', { path: 'joiner', completed_at: '2026-12-25T12:00:00Z' });
    expect(upsert).toHaveBeenCalledWith({ user_id: 'u1', path: 'joiner', completed_at: '2026-12-25T12:00:00Z' }, { onConflict: 'user_id' });
  });
});

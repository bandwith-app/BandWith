// @vitest-environment jsdom
/** The sub's public page: a gig already played says so and has no answer to give (walk 12-30, C1). */
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

async function page(event_date: string) {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://db.test');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'k');
  const view = { status: 'available', deputy_name: 'Sam', band_name: 'V', event_title: 'Pier Night', event_type: 'gig', event_date, start_time: '19:00', end_time: '23:00', fee: null, changes: [], before: {}, closed: false, event_cancelled: false, calendar_token: 'a'.repeat(64), gig_calendar_token: null };
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: true, json: async () => (url.endsWith('_view') ? view : null) })));
  document.body.innerHTML = '<main id="app"></main>';
  window.history.replaceState(null, '', `/deputy.html?t=${'b'.repeat(64)}`);
  await import('../../deputy');
  const app = document.getElementById('app')!;
  await vi.waitFor(() => expect(app.textContent).toContain('V'));
  return app.textContent!;
}

it('to come: the answer can be changed', async () => {
  expect(await page('2099-03-12')).toContain('Change your answer');
});

it('played: over, with nothing to change', async () => {
  const text = await page('2001-03-12');
  expect(text).toContain('This gig is over.');
  expect(text).not.toContain('Change your answer');
});

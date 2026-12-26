/* A member's row opens the person, and its arrow says so, as on every row that opens (Dec 26). "…" is the admins' second thing. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const person = (id: string, role: 'admin' | 'member', full_name: string) => ({ id: `m-${id}`, user_id: id, band_id: 'b1', role, is_active: true, instrument: 'Bass', profile: { id, full_name, email: `${id}@example.com` } });
const rows = [person('me', 'admin', 'Leo M.'), person('sam', 'member', 'Sam Lee')];
const ctx = vi.hoisted(() => ({ admin: true }));
vi.mock('@/lib/BandContext', () => {
  const selectedBand = { id: 'b1', name: 'Velvet Static', members: [{ user_id: 'me', role: 'admin', is_active: true }, { user_id: 'sam', role: 'member', is_active: true }] };
  return {
    useBand: () => ({ selectedBand, bands: [selectedBand], loading: false, error: null, isAdmin: ctx.admin, refreshBands: vi.fn(async () => {}), refreshMembers: vi.fn() }),
    useOptionalBand: () => undefined,
  };
});
vi.mock('@/lib/supabase', () => {
  const chain: unknown = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: [], error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: { from: () => chain, rpc: vi.fn() } };
});
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' }, profile: { id: 'me', full_name: 'Leo M.' } }) }));
vi.mock('@/lib/services/bands', () => ({ getBandMembers: vi.fn(async () => ({ data: rows, error: null })), deleteBand: vi.fn(), removeMember: vi.fn(), updateMemberRole: vi.fn(), updateMemberBandDetails: vi.fn(), searchUsers: vi.fn() }));
vi.mock('@/lib/usePlan', () => ({ usePlan: () => null }));
vi.mock('@/app/components/band/DeputiesSection', () => ({ DeputiesSection: () => null }));
vi.mock('@/app/components/band/PendingInvitesSection', () => ({ PendingInvitesSection: () => null }));
vi.mock('@/app/components/band/JoinRequestsSection', () => ({ JoinRequestsSection: () => null }));
vi.mock('@/app/components/academy/AcademyHelpButton', () => ({ AcademyHelpButton: () => null }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { MemberDetail } from '@/app/components/band/MemberDetail';
import { ChevronRight } from '@/app/components/icons';
import { BandMembersView } from '../BandMembersView';

afterEach(cleanup);
const arrow = () => {
  const { container, unmount } = render(<ChevronRight />);
  const drawing = container.querySelector('svg')!.innerHTML;
  unmount();
  return drawing;
};

describe('member rows', () => {
  it.each([true, false])('each has its arrow; "…" only for an admin (admin: %s)', async (admin) => {
    ctx.admin = admin;
    const drawing = arrow();
    render(<BandMembersView onClose={() => {}} />);
    const list = await screen.findAllByTestId('member-row');
    expect(list).toHaveLength(2);
    for (const row of list) {
      const svgs = Array.from(row.querySelectorAll('svg'));
      expect(svgs[svgs.length - 1].innerHTML).toBe(drawing);
      // With large text the initials stay inside their circle.
      expect(row.querySelector('.rounded-full.overflow-hidden')?.hasAttribute('data-held-size')).toBe(true);
    }
    expect(screen.queryAllByRole('button', { name: /^Actions for/ })).toHaveLength(admin ? 2 : 0);
  });
});

it('one member: Message is the page’s main action, lime on every device', async () => {
  document.documentElement.setAttribute('data-bw-two-pane', '');
  vi.stubGlobal('innerWidth', 1280);
  render(<MemberDetail member={rows[1] as never} bandId="b1" bandName="Velvet Static" viewerId="me" viewerIsAdmin canBeAdmin initials="SL" onClose={() => {}} onMessage={() => {}} />);
  expect((await screen.findByRole('button', { name: 'Message' })).className).toMatch(/bg-(accent|lime|primary)/);
  document.documentElement.removeAttribute('data-bw-two-pane');
  vi.unstubAllGlobals();
});

import React from 'react';
import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'leo@example.com' } }) }));
vi.mock('@/app/components/notifications/PendingInvitesPrompt', () => ({ PendingInvitesPrompt: () => null }));

import { JoinMyBand } from '../JoinMyBand';

it('Tab goes from the code to the page’s button, then to what to do without an invite', () => {
  render(<JoinMyBand onBack={vi.fn()} onSubmitCode={vi.fn()} loading={false} error={null} onJoined={vi.fn()} onGoHome={vi.fn()} />);
  const code = screen.getByRole('textbox');
  const all = [...document.querySelectorAll('input, button')];
  const after = all.slice(all.indexOf(code) + 1);
  const join = after[0] as HTMLElement;
  expect(join).toHaveAttribute('data-variant', 'primary');
  // Seen at the page's foot all the same.
  const bar = join.closest('[data-page-action]')!;
  expect(bar.className).toMatch(/(^| )order-last( |$)/);
  expect(bar.className).toMatch(/(^| )sticky( |$)/);
  expect(after.slice(1).map((b) => b.textContent)).toEqual(['Ask my bandleader', 'Check again', 'Go to Home']);
});

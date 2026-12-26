import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ChatEventContextPane } from '../ChatEventContextPane';
import type { ChatEventContext } from '@/lib/chatEventContext';

const context = {
  id: 'e1',
  title: 'Rooftop Session',
  eventType: 'gig',
  day: '2099-11-15',
  when: 'later',
  time: { kind: 'loadIn', value: '17:00' },
  place: 'Aurora Rooftop',
  cancelled: false,
  details: { status: 'confirmed', venue: 'Aurora Rooftop' },
} as unknown as ChatEventContext;

describe('Chat event pane', () => {
  it('on the iPad the event pane starts below the status bar', () => {
    render(<ChatEventContextPane context={context} lineup={null} onlineCount={null} variant="tablet" />);
    const hero = screen.getByRole('region', { name: /Rooftop Session/ });
    expect(hero.style.paddingTop).toContain('--safe-top');
  });

  it('English reads the run of show on the 12-hour clock (U1.8)', () => {
    const times = { ...context, details: { ...context.details, loadIn: '17:00', soundcheck: '18:30', start: '21:00', end: '23:30' } } as ChatEventContext;
    render(<ChatEventContextPane context={times} lineup={null} onlineCount={null} variant="tablet" />);
    for (const t of ['5 PM', '6:30 PM', '11:30 PM']) expect(screen.getByText(t)).toBeInTheDocument();
    expect(screen.getAllByText(/9 PM/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/\b(17|18|21|23):\d\d\b/)).toBeNull();
  });

  it('a gig not confirmed yet is a "Possible gig", as on its page', () => {
    render(<ChatEventContextPane context={{ ...context, details: { status: 'tentative', venue: 'Aurora Rooftop' } } as ChatEventContext} lineup={null} onlineCount={null} />);
    expect(screen.getByText('Possible gig')).toBeInTheDocument();
    expect(screen.queryByText('Gig')).toBeNull();
    expect(screen.queryByText('Tentative')).toBeNull();
  });
});

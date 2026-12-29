import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen, cleanup } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { computePosture, updatePosture, LAPTOP_POSE_PREF, SETTLE_MS, setLaptopPoseEnabled } from '@/lib/posture';
import { FoldSplit } from '../FoldSplit';
import { BandDeskMode } from '../modes/BandDeskMode';
import { PlannerMode } from '../modes/PlannerMode';
import { FindADateMode } from '../modes/FindADateMode';
import { FloorWedgeMode } from '../modes/FloorWedgeMode';
import { QuoteDeskMode } from '../modes/QuoteDeskMode';

// Entering Laptop pose waits for the phone to settle (SETTLE_MS).
const tabletop = () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  act(() => {
    updatePosture(
      computePosture({ viewport: { w: 669, h: 900 }, division: { x: 0, y: 440, w: 669, h: 20 }, hinge: 'half-open' }),
    );
  });
  act(() => {
    vi.advanceTimersByTime(SETTLE_MS);
  });
  vi.useRealTimers();
};
const flat = () =>
  act(() => {
    updatePosture(computePosture({ viewport: { w: 393, h: 852 } }));
  });

afterEach(() => {
  cleanup();
  flat();
  localStorage.removeItem(LAPTOP_POSE_PREF);
});

describe('FoldSplit', () => {
  it('renders nothing outside Laptop pose', () => {
    flat();
    render(<FoldSplit display={<p>poster</p>} deck={<p>controls</p>} />);
    expect(screen.queryByText('poster')).toBeNull();
    expect(document.documentElement.hasAttribute('data-bw-posture')).toBe(false);
  });

  it('renders Display and Deck in Laptop pose and sets the posture attribute', () => {
    tabletop();
    render(<FoldSplit display={<p>poster</p>} deck={<p>controls</p>} />);
    expect(screen.getByText('poster')).toBeInTheDocument();
    expect(screen.getByText('controls')).toBeInTheDocument();
    expect(document.documentElement.getAttribute('data-bw-posture')).toBe('tabletop');
    expect(document.documentElement.style.getPropertyValue('--bw-deck-top')).toBe('472px');
  });

  it("keeps the wizard's colour: the portaled halves carry the caller's data-wizard-type and --wizard-accent", () => {
    tabletop();
    render(
      <div data-root>
        <div data-wizard-type="quote" style={{ '--wizard-accent': 'rgb(1, 2, 3)' } as React.CSSProperties}>
          <FoldSplit display={<p>poster</p>} deck={<p>controls</p>} />
        </div>
      </div>,
    );
    const split = screen.getByText('controls').closest('.bw-fold-split') as HTMLElement;
    // Portaled out of the wizard: without the scope, var(--wizard-accent) fell back to :root's rehearsal blue.
    expect(split.closest('[data-wizard-type="quote"]')).toBe(split);
    expect(split.style.getPropertyValue('--wizard-accent')).toBe('rgb(1, 2, 3)');
  });

  it('adds no wizard scope when the caller has none', () => {
    tabletop();
    render(<FoldSplit display={<p>poster</p>} deck={<p>controls</p>} />);
    const split = screen.getByText('controls').closest('.bw-fold-split') as HTMLElement;
    expect(split.hasAttribute('data-wizard-type')).toBe(false);
    expect(split.style.getPropertyValue('--wizard-accent')).toBe('');
  });

  it('honours the Settings switch', () => {
    tabletop();
    act(() => setLaptopPoseEnabled(false));
    render(<FoldSplit display={<p>poster</p>} deck={<p>controls</p>} />);
    expect(screen.queryByText('poster')).toBeNull();
  });
});

describe('Laptop pose modes render with real-shaped data and empty states', () => {
  it('BandDeskMode', () => {
    tabletop();
    const onGig = vi.fn();
    render(
      <BandDeskMode
        nextGig={{ title: 'Blue Note', date: '2030-01-05', venue: 'Blue Note', start: '21:00', lineup: ['Ana', 'Bo'], fee: 900 }}
        isAdmin
        actionItems={[{ id: 'a', title: 'Answer the poll', urgent: true }]}
        onCreateGig={onGig}
      />,
    );
    expect(screen.getByText('Blue Note', { selector: 'h1' })).toBeInTheDocument();
    expect(screen.getByText('Ana · Bo')).toBeInTheDocument();
    screen.getByLabelText('New gig').click();
    expect(onGig).toHaveBeenCalled();
    cleanup();
    render(<BandDeskMode nextGig={null} isAdmin={false} actionItems={[]} />);
    expect(screen.getByText('Nothing coming up')).toBeInTheDocument();
    cleanup();
    render(<BandDeskMode nextGig={{ kind: 'rehearsal', title: 'Band practice', date: '2030-01-03' }} isAdmin actionItems={[]} />);
    expect(screen.getByLabelText('Next rehearsal: Band practice')).toBeInTheDocument();
    // Without a handler the poster is not a button.
    expect(screen.queryByLabelText('Open Band practice')).toBeNull();
    cleanup();
    const onOpen = vi.fn();
    render(<BandDeskMode nextGig={{ title: 'Blue Note', date: '2030-01-05' }} isAdmin actionItems={[]} onOpenGig={onOpen} />);
    screen.getByLabelText('Open Blue Note').click();
    expect(onOpen).toHaveBeenCalled();
  });

  // UX audit 12-15 A-2 / A-3 / A-4: Home's own Your turn list on the desk, and
  // create buttons named after what they open for the role.
  it('BandDeskMode shows the Your turn list it gets, not its old action items', () => {
    tabletop();
    render(<BandDeskMode nextGig={null} isAdmin={false} actionItems={[{ id: 'a', title: 'Old row' }]} turn={<p>Your turn list</p>} />);
    expect(screen.getByText('Your turn list')).toBeInTheDocument();
    expect(screen.queryByText('Old row')).toBeNull();
    expect(screen.queryByText('Action items')).toBeNull();
  });

  it('BandDeskMode: a member reads Personal gig and Propose, an admin New gig and New rehearsal', () => {
    tabletop();
    const onGig = vi.fn();
    const onReh = vi.fn();
    render(<BandDeskMode nextGig={null} isAdmin={false} gigIsPersonal rehearsalIsProposal turn={null} onCreateGig={onGig} onCreateRehearsal={onReh} />);
    screen.getByLabelText('New personal gig').click();
    screen.getByLabelText('Propose rehearsal').click();
    expect(onGig).toHaveBeenCalled();
    expect(onReh).toHaveBeenCalled();
    expect(screen.queryByLabelText('New gig')).toBeNull();
    cleanup();
    render(<BandDeskMode nextGig={null} isAdmin turn={null} onCreateGig={() => {}} onCreateRehearsal={() => {}} />);
    expect(screen.getByLabelText('New gig')).toBeInTheDocument();
    expect(screen.getByLabelText('New rehearsal')).toBeInTheDocument();
  });

  it('PlannerMode', () => {
    tabletop();
    render(
      <PlannerMode
        events={[{ id: '1', title: 'Club', date: '2026-11-07', kind: 'gig', fee: 800 }]}
        isAdmin
        selectedDate="2026-11-07"
        onAddGig={() => {}}
      />,
    );
    expect(screen.getByText('November 2026')).toBeInTheDocument();
    expect(screen.getByText('Club')).toBeInTheDocument();
  });

  it('PlannerMode: the day of a member (82, 83 in the laptop pose), its time still to be set (72)', () => {
    tabletop();
    const onAddPersonalGig = vi.fn();
    const onProposeRehearsal = vi.fn();
    const onToggleBusy = vi.fn();
    render(
      <PlannerMode
        events={[{ id: '1', title: 'Club', date: '2090-11-07', kind: 'gig' }]}
        isAdmin={false}
        selectedDate="2090-11-07"
        onAddPersonalGig={onAddPersonalGig}
        onProposeRehearsal={onProposeRehearsal}
        isBusy={(d) => d === '2090-11-08'}
        onToggleBusy={onToggleBusy}
      />,
    );
    expect(screen.getByText(/Time TBD/)).toBeInTheDocument();
    screen.getByRole('button', { name: 'Personal gig' }).click();
    screen.getByRole('button', { name: 'Propose rehearsal' }).click();
    screen.getByRole('button', { name: "I can't make this day" }).click();
    expect(onAddPersonalGig).toHaveBeenCalledWith('2090-11-07');
    expect(onProposeRehearsal).toHaveBeenCalledWith('2090-11-07');
    expect(onToggleBusy).toHaveBeenCalledWith('2090-11-07');
  });

  it('FindADateMode', () => {
    tabletop();
    const onLock = vi.fn();
    const onClose = vi.fn();
    render(
      <FindADateMode
        poll={{
          id: 'p', band_id: 'b', created_by: 'u1', creator_role: 'admin', title: 'Rehearsal', status: 'polling',
          created_at: '', updated_at: '', total_members_count: 3,
          // Cy: none of these dates. It is an answer too, as in the Calendar (walk B9).
          unavailable: [{ user_id: 'u3' }],
          options: [
            { id: 'o1', poll_id: 'p', proposed_date: '2099-11-18', start_time: '19:00', created_at: '', vote_count: 2, has_voted: true,
              votes: [{ id: 'v1', poll_id: 'p', option_id: 'o1', user_id: 'u1', created_at: '' }, { id: 'v2', poll_id: 'p', option_id: 'o1', user_id: 'u2', created_at: '' }] },
            { id: 'o2', poll_id: 'p', proposed_date: '2099-11-19', start_time: '19:00', created_at: '', vote_count: 0, votes: [] },
          ],
        }}
        members={[{ id: 'u1', name: 'Me' }, { id: 'u2', name: 'Bo' }, { id: 'u3', name: 'Cy' }]}
        currentUserId="u1"
        isAdmin
        onToggleVote={() => {}}
        onLock={onLock}
        onClose={onClose}
      />,
    );
    expect(screen.getByText('3 of 3 answered')).toBeInTheDocument();
    screen.getByText(/^Lock /).closest('button')!.click();
    expect(onLock).toHaveBeenCalledWith('o1');
    // The sheet's own X is under the split, so admins close from the Deck.
    screen.getByRole('button', { name: 'Close' }).click();
    expect(onClose).toHaveBeenCalled();
  });

  // Trial, Dec 29: a poll still offered the day before.
  it('FindADateMode: a passed date is read, not tapped, and never the one to lock; with every date gone it says so', () => {
    const onLock = vi.fn();
    const at = (id: string, proposed_date: string, vote_count: number) => ({ id, poll_id: 'p', proposed_date, start_time: '19:00', created_at: '', vote_count, votes: [] });
    const mode = (options: ReturnType<typeof at>[]) => (
      <FindADateMode
        poll={{ id: 'p', band_id: 'b', created_by: 'u1', creator_role: 'admin', title: 'Rehearsal', status: 'polling', created_at: '', updated_at: '', total_members_count: 3, options }}
        currentUserId="u1" isAdmin onToggleVote={() => {}} onLock={onLock} onNoneWork={() => {}} onDetails={() => {}}
      />
    );
    tabletop();
    const { rerender } = render(mode([at('gone', '2020-11-18', 3), at('left', '2099-11-19', 1)]));
    const pads = () => screen.getAllByRole('button').filter((b) => /1[89]/.test(b.textContent ?? '') && b.hasAttribute('aria-pressed')) as HTMLButtonElement[];
    expect(pads().map((b) => b.disabled)).toEqual([true, false]);
    screen.getByText(/^Lock /).closest('button')!.click();
    expect(onLock).toHaveBeenCalledWith('left');
    rerender(mode([at('gone', '2020-11-18', 3)]));
    expect(screen.getByText('All the dates have passed')).toBeInTheDocument();
    expect(screen.getByText('Lock a date').closest('button')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'None of these dates' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Details' })).toBeInTheDocument();
  });

  // App 2.0: the Planner lists a poll as a row, so what its card had (another
  // date than the top pick, Delete poll, place and notes) opens from here.
  it.each([[true, 'Details · Lock in'], [false, 'Details']])('FindADateMode (admin %s) opens the rest of the poll', (isAdmin, name) => {
    tabletop();
    const onDetails = vi.fn();
    render(
      <FindADateMode
        poll={{
          id: 'p', band_id: 'b', created_by: 'u1', creator_role: 'admin', title: 'Rehearsal', status: 'polling',
          created_at: '', updated_at: '', total_members_count: 3,
          options: [{ id: 'o1', poll_id: 'p', proposed_date: '2099-11-18', start_time: '19:00', created_at: '', vote_count: 0, votes: [] }],
        }}
        currentUserId="u1"
        isAdmin={isAdmin}
        onToggleVote={() => {}}
        onDone={() => {}}
        onNoneWork={() => {}}
        onDetails={onDetails}
      />,
    );
    screen.getByRole('button', { name }).click();
    expect(onDetails).toHaveBeenCalled();
  });

  it('FloorWedgeMode keeps the screen awake while mounted', () => {
    tabletop();
    const { unmount } = render(
      <FloorWedgeMode songs={[{ title: 'Intro', key: 'Am', bpm: 120, duration: '3:00' }, { title: 'Outro' }]} />,
    );
    expect(screen.getByText('Intro')).toBeInTheDocument();
    expect(document.documentElement.dataset.bwKeepAwake).toBe('1');
    act(() => screen.getByLabelText('Next song').click());
    expect(screen.getByText('Outro', { selector: 'h1' })).toBeInTheDocument();
    unmount();
    expect(document.documentElement.dataset.bwKeepAwake).toBeUndefined();
  });

  it('QuoteDeskMode', () => {
    tabletop();
    const onQty = vi.fn();
    render(
      <QuoteDeskMode
        title="Wedding"
        lines={[{ id: 'l1', description: 'Band', quantity: 1, unitPrice: 1000 }]}
        vatRate={22}
        onQuantityChange={onQty}
        onSend={() => {}}
      />,
    );
    screen.getByLabelText('Increase').click();
    expect(onQty).toHaveBeenCalledWith('l1', 2);
    expect(screen.getAllByText('€1,220').length).toBeGreaterThan(0);
  });

  it('QuoteDeskMode: a New York band reads Sales tax, never IVA (the client billed in Italy or not) (follow-up 12-14)', () => {
    tabletop();
    render(
      <QuoteDeskMode
        title="Chen wedding"
        lines={[{ id: 'l1', description: 'Band', quantity: 1, unitPrice: 1600 }]}
        vatExempt
        taxCountry="US"
        billingCountry="IT"
        onQuantityChange={() => {}}
        onSend={() => {}}
      />,
    );
    expect(document.body.textContent).toContain('Sales tax exempt');
    expect(document.body.textContent).not.toMatch(/IVA|VAT/);
  });

  it('QuoteDeskMode: a band in Italy keeps IVA', () => {
    tabletop();
    render(<QuoteDeskMode title="Matrimonio" lines={[{ id: 'l1', description: 'Band', quantity: 1, unitPrice: 1000 }]} vatRate={22} taxCountry="IT" onQuantityChange={() => {}} onSend={() => {}} />);
    expect(document.body.textContent).toContain('IVA 22%');
  });

  it('QuoteDeskMode: while the band’s country is not known yet, the neutral Tax, never a guessed VAT (12-14)', () => {
    tabletop();
    render(<QuoteDeskMode title="Chen wedding" lines={[{ id: 'l1', description: 'Band', quantity: 1, unitPrice: 1000 }]} vatRate={21} taxCountry={null} taxKnown={false} onQuantityChange={() => {}} onSend={() => {}} />);
    expect(document.body.textContent).toContain('Tax 21%');
    expect(document.body.textContent).not.toMatch(/IVA|VAT/);
  });
});

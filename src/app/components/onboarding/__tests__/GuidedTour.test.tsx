/**
 * The first-run guided tour as a user meets it: a card next to a real
 * control, never modal, Back steps back, it waits under other layers, it
 * resumes where it was left and ends on a real first action.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/app/components/academy/AcademySheet', () => ({
  AcademySheet: ({ target, onClose }: { target?: { article: string }; onClose: () => void }) =>
    target ? (
      <div role="dialog" aria-modal="true" aria-label="Academy">
        {target.article}
        <button onClick={onClose}>close academy</button>
      </div>
    ) : null,
}));

import { GuidedTour } from '../GuidedTour';
import { handleBackFromStack } from '@/lib/backStack';
import { readTourProgress, resetTourRun, tourAutoStart, tourPending } from '@/lib/guidedTour';

const rect = (x: number, y: number, w: number, h: number) =>
  ({ x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON: () => ({}) }) as DOMRect;

/** A tab bar with the anchors the tour points at (jsdom: 1024×768). */
function TabBar({ onTab }: { onTab?: (k: string) => void }) {
  return (
    <nav data-tour-bar="">
      {['home', 'calendar', 'create', 'chat', 'settings'].map((k, i) => (
        <button
          key={k}
          data-tour={k}
          aria-label={`tab ${k}`}
          onClick={() => onTab?.(k)}
          ref={(el) => {
            if (el) el.getBoundingClientRect = () => rect(24 + i * 70, 690, 44, 44);
          }}
        />
      ))}
    </nav>
  );
}

const flush = () => act(() => vi.advanceTimersByTime(600));

beforeEach(() => {
  // The setup's ResizeObserver mock isn't constructible under vitest 4.
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  vi.useFakeTimers();
  localStorage.clear();
  resetTourRun();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const title = () => screen.getByRole('dialog').querySelector('h2')!.textContent;

describe('GuidedTour', () => {
  it('while it waits under a page, a tap on the ringed control is not the step done', async () => {
    const tour = (away: boolean) => <><TabBar /><GuidedTour role="admin" onClose={() => {}} away={away} /></>;
    const { rerender } = render(tour(false));
    await flush();
    const first = title();
    rerender(tour(true));
    fireEvent.click(screen.getByRole('button', { name: 'tab home' }));
    await flush();
    rerender(tour(false));
    await flush();
    expect(title()).toBe(first);
  });

  it('shows a non-modal card for the first step, with a ring on its control', async () => {
    render(<><TabBar /><GuidedTour role="admin" onClose={() => {}} /></>);
    await flush();
    const card = screen.getByRole('dialog');
    expect(card).toHaveAttribute('aria-modal', 'false');
    expect(card).toHaveAccessibleName('Home shows what needs you');
    expect(screen.getByText('Step 1 of 5')).toBeInTheDocument();
    // Walk 10 H3: large text on a small phone: the step's words give way, never the X (it was half off the screen).
    expect(screen.getByText('Step 1 of 5').closest('[data-chip]')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Close tour' })).toHaveClass('shrink-0');
    // Placed above the bar, not over the screen.
    expect(card).toHaveAttribute('data-tour-side', 'above');
    // Portaled to <body>, outside any hub.
    expect(card.closest('[data-guided-tour]')!.parentElement).toBe(document.body);
    expect(document.activeElement?.tagName).toBe('H2');
  });

  it('Next and Back move between steps; Android Back steps back, then closes', async () => {
    const onClose = vi.fn();
    render(<><TabBar /><GuidedTour role="member" onClose={onClose} /></>);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await flush();
    expect(title()).toBe('Talk to the band');
    act(() => {
      expect(handleBackFromStack()).toBe(true);
    });
    await flush();
    expect(title()).toBe('Your next gig, first');
    act(() => {
      expect(handleBackFromStack()).toBe(true);
    });
    expect(onClose).toHaveBeenCalled();
    // Not seen to the end: kept for the next launch.
    expect(tourPending('member')).toBe(true);
  });

  it('tapping the ringed control counts as the step done, and the app still gets the tap', async () => {
    const onTab = vi.fn();
    render(<><TabBar onTab={onTab} /><GuidedTour role="admin" onClose={() => {}} /></>);
    await flush();
    fireEvent.click(screen.getByLabelText('tab home'));
    await flush();
    expect(onTab).toHaveBeenCalledWith('home');
    expect(title()).toBe('Every date, every answer');
  });

  it('waits while another layer is open and comes back after', async () => {
    const { rerender } = render(<><TabBar /><GuidedTour role="admin" onClose={() => {}} /></>);
    await flush();
    const Sheet = () => (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Create"
        ref={(el) => {
          if (el) el.getClientRects = () => [rect(0, 400, 390, 400)] as unknown as DOMRectList;
        }}
      />
    );
    rerender(<><TabBar /><Sheet /><GuidedTour role="admin" onClose={() => {}} /></>);
    await flush();
    expect(screen.queryByText('Home shows what needs you')).toBeNull();
    // Back belongs to the sheet now, not the tour.
    expect(handleBackFromStack()).toBe(false);
    rerender(<><TabBar /><GuidedTour role="admin" onClose={() => {}} /></>);
    await flush();
    expect(title()).toBe('Home shows what needs you');
  });

  it.each([
    ['an invite (its card is not modal)', { role: 'dialog', 'aria-modal': 'false', 'aria-label': 'Band invite' }],
    ['a full page, New gig on a phone', { role: 'dialog', 'aria-modal': 'true', 'data-bw-page': 'added', className: 'bw-pane-detail' }],
    ['a page in the right column', { className: 'bw-pane-detail' }],
  ])('waits under what the person opened or was sent to: %s', async (_what, props) => {
    const Opened = () => (
      <div
        {...(props as object)}
        ref={(el) => {
          if (el) el.getClientRects = () => [rect(0, 0, 390, 700)] as unknown as DOMRectList;
        }}
      />
    );
    const { rerender } = render(<><TabBar /><Opened /><GuidedTour role="admin" onClose={() => {}} /></>);
    await flush();
    expect(screen.queryByText('Home shows what needs you')).toBeNull();
    rerender(<><TabBar /><GuidedTour role="admin" onClose={() => {}} /></>);
    await flush();
    expect(screen.getByText('Home shows what needs you')).toBeInTheDocument();
  });

  it('what the app shows by itself beside a list doesn’t hold it back', async () => {
    render(
      <>
        <TabBar />
        <div className="bw-pane-detail" data-bw-beside="resting" ref={(el) => { if (el) el.getClientRects = () => [rect(500, 0, 500, 700)] as unknown as DOMRectList; }} />
        <GuidedTour role="admin" onClose={() => {}} />
      </>,
    );
    await flush();
    expect(screen.getByText('Home shows what needs you')).toBeInTheDocument();
  });

  it('started while another layer is still closing: no card at all until it has gone (no flash)', async () => {
    // Settings › Show the tour again on the Duo laptop pose (CI #350): Settings
    // was still on screen when the tour mounted, the card showed for a frame,
    // then hid under it.
    const Sheet = () => (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        ref={(el) => {
          if (el) el.getClientRects = () => [rect(0, 400, 390, 400)] as unknown as DOMRectList;
        }}
      />
    );
    const added: string[] = [];
    const note = (records: MutationRecord[]) => {
      for (const r of records)
        for (const n of r.addedNodes) if (n instanceof HTMLElement && n.querySelector('h2')) added.push(n.querySelector('h2')!.textContent ?? '');
    };
    // Settings is on screen first, then the tour mounts.
    const { rerender } = render(<><TabBar /><Sheet /></>);
    const watch = new MutationObserver(note);
    watch.observe(document.body, { childList: true, subtree: true });
    rerender(<><TabBar /><Sheet /><GuidedTour role="admin" onClose={() => {}} /></>);
    await flush();
    note(watch.takeRecords());
    watch.disconnect();
    expect(added, 'the card was put on screen under Settings').not.toContain('Home shows what needs you');
    expect(screen.queryByText('Home shows what needs you')).toBeNull();
    rerender(<><TabBar /><GuidedTour role="admin" onClose={() => {}} /></>);
    await flush();
    expect(title()).toBe('Home shows what needs you');
  });

  it('resumes at the step it was left on', async () => {
    const first = render(<><TabBar /><GuidedTour role="solo" onClose={() => {}} /></>);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await flush();
    expect(readTourProgress('solo').step).toBe(1);
    first.unmount();
    render(<><TabBar /><GuidedTour role="solo" onClose={() => {}} /></>);
    await flush();
    expect(title()).toBe('All your dates');
  });

  it('Later, next to the X on every step, keeps the place for the next launch', async () => {
    const onClose = vi.fn();
    render(<><TabBar /><GuidedTour role="admin" onClose={onClose} /></>);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await flush();
    expect(screen.getByRole('button', { name: 'Close tour' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Later' }));
    expect(onClose).toHaveBeenCalled();
    expect(tourPending('admin')).toBe(true);
    expect(readTourProgress('admin').step).toBe(1);
    expect(tourAutoStart('admin')).toBe(false);
    resetTourRun();
    expect(tourAutoStart('admin')).toBe(true);
  });

  it('once the last step was seen, even the X ends it for good', async () => {
    render(<><TabBar /><GuidedTour role="deputy" onClose={() => {}} /></>);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Close tour' }));
    expect(tourPending('deputy')).toBe(false);
  });

  it('ends on the first real action', async () => {
    const onAction = vi.fn();
    const onClose = vi.fn();
    render(<><TabBar /><GuidedTour role="admin" onClose={onClose} onAction={onAction} /></>);
    await flush();
    for (let i = 0; i < 4; i++) {
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      await flush();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Create your first gig' }));
    expect(onAction).toHaveBeenCalledWith('create-gig');
    expect(onClose).toHaveBeenCalled();
  });

  it('Learn more opens the step’s Academy guide, and the tour waits under it', async () => {
    render(<><TabBar /><GuidedTour role="member" onClose={() => {}} /></>);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Learn more in the Academy' }));
    expect(screen.getByRole('dialog', { name: 'Academy' })).toHaveTextContent('home-screen');
    expect(screen.queryByText('Your next gig, first')).toBeNull();
    fireEvent.click(screen.getByText('close academy'));
    await flush();
    expect(title()).toBe('Your next gig, first');
  });

  it('without its control on screen, the card still shows, centred', async () => {
    render(<GuidedTour role="deputy" onClose={() => {}} />);
    await flush();
    expect(screen.getByRole('dialog')).toHaveAttribute('data-tour-side', 'center');
  });
});

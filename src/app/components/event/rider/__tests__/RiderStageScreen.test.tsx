import React from 'react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), confirm: vi.fn() } }));

import { RiderStageScreen } from '../RiderStage';
import type { EventStageState } from '../useEventStage';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const state = {
  stage: null,
  rider: null,
  isSuggestion: false,
  lineup: [],
  loading: false,
  error: null,
  save: vi.fn(),
  createRider: vi.fn(),
  shareRiderPdf: vi.fn(),
  shareRiderLink: vi.fn(),
} as unknown as EventStageState;

afterEach(cleanup);

describe('Rider & stage page', () => {
  it('nothing to share before there is a rider', () => {
    render(<RiderStageScreen state={state} isAdmin={false} eventTitle="Jazz Club Night" people={[]} canEditPlot={false} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /share/i })).toBeNull();
  });

  it('Back and Share stay at the top while the page scrolls, clear of the status bar', () => {
    render(
      <RiderStageScreen state={{ ...state, rider: { id: 'r1', version: 1, title: 'Rider' } } as unknown as EventStageState} isAdmin={false} eventTitle="Jazz Club Night" people={[]} canEditPlot={false} onClose={vi.fn()} />,
    );
    const share = screen.getByRole('button', { name: 'Share rider PDF' });
    const top = share.closest('.sticky');
    expect(top).not.toBeNull();
    expect(top?.className).toContain('top-0');
    expect(top?.className).toContain('bg-background');
    expect((top as HTMLElement).style.paddingTop).toContain('--safe-top');
  });

  it('no rider yet: Create rider is the page’s main button, at its foot, once', () => {
    const createRider = vi.fn(async () => ({ error: null }));
    render(<RiderStageScreen state={{ ...state, settled: true, stageRead: true, riderRead: true, createRider } as unknown as EventStageState} isAdmin eventTitle="Jazz Club Night" people={[]} canEditPlot onClose={vi.fn()} />);
    const create = screen.getAllByRole('button', { name: /^create rider$/i });
    expect(create).toHaveLength(1);
    expect(create[0].closest('[data-page-action]')).not.toBeNull();
    expect(create[0].getAttribute('data-variant')).toBe('primary');
    fireEvent.click(create[0]);
    expect(createRider).toHaveBeenCalled();
  });

  it('its bar keeps no room for the tab bar, which this page covers (iPad), and a member with nothing to do has none', () => {
    const { container } = render(<RiderStageScreen state={{ ...state, settled: true, stageRead: true, riderRead: true } as unknown as EventStageState} isAdmin={false} eventTitle="Jazz Club Night" people={[]} canEditPlot={false} onClose={vi.fn()} />);
    const bar = container.querySelector('[data-page-action]')!;
    // tablet.css gives .bw-sticky-cta the tab bar's room.
    expect(container.querySelector('.bw-sticky-cta')).toBeNull();
    expect(bar).toBeEmptyDOMElement();
    expect(bar.className).toMatch(/(^| )empty:hidden( |$)/);
  });

  // 12-26: scrolled, nothing said which page it was.
  it('scrolled, its name stays small beside Back', () => {
    render(<RiderStageScreen state={state} isAdmin={false} eventTitle="Jazz Club Night" people={[]} canEditPlot={false} onClose={vi.fn()} />);
    const title = screen.getByRole('heading', { level: 1 });
    const top = document.querySelector('.bw-rider-top') as HTMLElement;
    const small = screen.getByText('Rider & stage', { selector: 'span' });
    expect(top.contains(small)).toBe(true);
    const at = (bottom: number) => () => ({ bottom }) as DOMRect;
    top.getBoundingClientRect = at(100);
    title.getBoundingClientRect = at(180);
    fireEvent.scroll(top.closest('.overflow-y-auto') ?? window);
    fireEvent.scroll(window);
    expect(small.className).toContain('opacity-0');
    title.getBoundingClientRect = at(60);
    fireEvent.scroll(top.closest('.overflow-y-auto') ?? window);
    fireEvent.scroll(window);
    expect(small.className).toContain('opacity-100');
  });
});

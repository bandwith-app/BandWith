import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), confirm: vi.fn() } }));

import { RiderStageCard, RiderStatusCard, riderAnswerLine, shortDate } from '../RiderParts';
import { RiderStageScreen } from '../RiderStage';
import type { EventStageState } from '../useEventStage';
import type { EventRider } from '@/lib/services/eventStage';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

/**
 * Plan R8: the venue's answer from the rider page on the rider card.
 * "Approved by Jane D., production manager, Dec 1", or "Needs changes" with
 * the note; a sent rider with no answer on its version is waiting for the venue.
 */
const AT = '2026-12-01T15:00:00Z';
const sent: EventRider = { id: 'r1', title: 'Technical rider', version: 3, status: 'viewed', sentAt: '2026-11-20T15:00:00Z', viewedAt: '2026-11-21T15:00:00Z', answer: null };
const good: EventRider = { ...sent, answer: { answer: 'ok', version: 3, at: AT, name: 'Jane D.', role: 'production manager', note: null } };
const changes: EventRider = { ...sent, answer: { answer: 'changes', version: 3, at: AT, name: 'Jane D.', role: 'production manager', note: 'We only have two wedges.' } };
const t = ((s: string, v?: Record<string, unknown>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v?.[k] ?? ''))) as never;

describe("the venue's answer on the rider card", () => {
  it('one line: the answer, who gave it, the day', () => {
    expect(riderAnswerLine(good, t)).toBe(`Approved by Jane D., production manager, ${shortDate(AT)}`);
    expect(riderAnswerLine(changes, t)).toBe(`Changes asked by Jane D., production manager, ${shortDate(AT)}`);
    // A member gets the outcome without the venue contact.
    expect(riderAnswerLine({ ...sent, answer: { answer: 'ok', version: 3, at: AT } }, t)).toBe(`Approved by the venue, ${shortDate(AT)}`);
    expect(riderAnswerLine(sent, t)).toBe('Waiting for the venue');
    expect(riderAnswerLine({ ...sent, sentAt: null }, t)).toBeNull();
    expect(riderAnswerLine(null, t)).toBeNull();
  });

  it('the rider card says who approved it and who and when', () => {
    render(<RiderStatusCard rider={good} />);
    const box = screen.getByRole('group', { name: "The venue's answer" });
    expect(within(box).getByText(`Approved by Jane D., production manager, ${shortDate(AT)}`)).toBeTruthy();
    expect(screen.getByText(/ · LOOKS GOOD$/)).toBeTruthy();
  });

  it('"Needs changes" comes with the note', () => {
    render(<RiderStatusCard rider={changes} />);
    const box = screen.getByRole('group', { name: "The venue's answer" });
    expect(within(box).getByText(/Changes asked by Jane D\., production manager/)).toBeTruthy();
    expect(within(box).getByText('“We only have two wedges.”')).toBeTruthy();
    expect(screen.getByText(/ · NEEDS CHANGES$/)).toBeTruthy();
  });

  it('sent and not answered (or a new version since): waiting for the venue', () => {
    render(<RiderStatusCard rider={sent} />);
    expect(within(screen.getByRole('group', { name: "The venue's answer" })).getByText('Waiting for the venue')).toBeTruthy();
  });

  it('a rider not sent yet has no answer box', () => {
    render(<RiderStatusCard rider={{ ...sent, sentAt: null, status: 'draft' }} />);
    expect(screen.queryByRole('group', { name: "The venue's answer" })).toBeNull();
  });

  it('the gig screen card says it too', () => {
    render(<RiderStageCard rider={changes} stage={null} onOpen={vi.fn()} />);
    expect(screen.getByText(/Changes asked by Jane D\., production manager/)).toBeTruthy();
  });

  it('the Rider & stage page shows the answer on its rider card', () => {
    const state = {
      stage: null,
      rider: changes,
      isSuggestion: false,
      lineup: [],
      loading: false,
      error: null,
      save: vi.fn(),
      createRider: vi.fn(),
      shareRiderPdf: vi.fn(),
      shareRiderLink: vi.fn(),
    } as unknown as EventStageState;
    render(<RiderStageScreen state={state} isAdmin eventTitle="Hudson Valley Wedding" people={[]} canEditPlot={false} onClose={vi.fn()} />);
    expect(screen.getAllByText(/We only have two wedges\./).length).toBeGreaterThan(0);
  });

  it('a member is told, by the PDF button, that theirs has no requirements & notes', () => {
    const state = { stage: null, rider: sent, isSuggestion: false, lineup: [], loading: false, error: null, save: vi.fn(), createRider: vi.fn(), shareRiderPdf: vi.fn(), shareRiderLink: vi.fn() } as unknown as EventStageState;
    const line = 'Requirements & notes aren’t in your PDF. An admin’s PDF has them.';
    const page = (isAdmin: boolean) => <RiderStageScreen state={state} isAdmin={isAdmin} eventTitle="Hudson Valley Wedding" people={[]} canEditPlot={false} onClose={vi.fn()} />;
    const { unmount } = render(page(false));
    expect(screen.getAllByText(line).length).toBeGreaterThan(0);
    unmount();
    render(page(true));
    expect(screen.queryByText(line)).toBeNull();
  });
});

// @vitest-environment jsdom
/** A sub gig already played is past: it says so and takes no other answer (walk 12-30, C1). */
import React from 'react';
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
const svc = vi.hoisted(() => ({ gigs: [] as unknown[], answer: vi.fn() }));
vi.mock('@/lib/services/deputies', async (o) => ({ ...(await o<object>()), listMyDeputyGigs: async () => ({ data: { bands: [], gigs: svc.gigs }, error: null }), answerDeputyGig: svc.answer }));
import { DeputyGigCard } from '@/app/components/deputy/DeputyGigsList';
import { useMyDeputyGigs } from '@/app/components/deputy/DeputyGigsScreen';
import { subWaits } from '@/lib/subHome';

afterEach(cleanup);

const g = (id: string, event_date: string) => ({ id, band_name: 'V', event_title: id, event_type: 'gig', event_date, start_time: '19:00', end_time: '23:00', status: 'pending', changes: [], closed: false });

it('the played one is closed before the server says so; the one to come is not', async () => {
  svc.gigs = [g('past', '2001-03-12'), g('next', '2099-03-12')];
  const { result } = renderHook(() => useMyDeputyGigs(true));
  await waitFor(() => expect(result.current.data).toBeTruthy());
  const [past, next] = result.current.data!.gigs;
  expect([past.closed, next.closed]).toEqual([true, false]);
  expect([subWaits(past), subWaits(next)]).toEqual([null, 'answer']);
});

it('a page left open past the end sends no answer: it turns past', async () => {
  const changed = vi.fn();
  render(<DeputyGigCard gig={g('past', '2001-03-12') as never} onChanged={changed} />);
  fireEvent.click(screen.getByRole('button', { name: /in$/i }));
  await waitFor(() => expect(changed).toHaveBeenCalledWith(expect.objectContaining({ closed: true })));
  expect(svc.answer).not.toHaveBeenCalled();
});

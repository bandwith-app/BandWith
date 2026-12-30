/** Two columns with nothing to open: the right one says what the list says, and what to start with. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BandTodosView } from '../BandTodosView';
import { RidersView } from '../RidersView';
import { DeputyGigsBeside } from '@/app/components/deputy/DeputyGigsBeside';

vi.mock('@/lib/deviceRegions', async (orig) => {
  const real = await orig<typeof import('@/lib/deviceRegions')>();
  return { ...real, useRailLayout: () => ({ ...real.useRailLayout(), wide: true, rail: false, twoPane: true, navDock: 'left' as const }) };
});
vi.mock('@/app/components/duo/FoldSplit', () => ({ useLaptopPose: () => false }));
const h = vi.hoisted(() => ({ todos: {} as Record<string, unknown>, riders: null as unknown, front: false }));
vi.mock('@/lib/restingPane', async (orig) => ({ ...(await orig<typeof import('@/lib/restingPane')>()), useHubInFront: () => h.front }));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/services/bandTodos', () => ({ useBandTodos: () => h.todos }));
vi.mock('@/lib/services/gigTodos', () => ({ useGigTodos: () => ({ tasks: [] }), reloadGigTodos: vi.fn() }));
vi.mock('@/app/components/tasks/useBandLists', () => ({ useBandLists: () => [[], () => {}] }));
vi.mock('@/app/components/event/GigTodos', () => ({ GigTodos: () => null }));
vi.mock('@/lib/services/bandRiders', () => ({ listRiderGigs: vi.fn(() => h.riders) }));
vi.mock('@/lib/offline/keptCopy', () => ({ keptRead: (_n: string, _b: string, read: () => unknown) => Promise.resolve(read()) }));
vi.mock('@/app/hooks/useBackOnline', () => ({ useBackOnline: () => {} }));
vi.mock('@/app/components/event/rider/BandRider', () => ({ BandRiderScreen: () => <p>the band rider</p> }));
vi.mock('@/app/components/event/useEventMembers', () => ({ useEventMembers: () => ({ members: [], loading: false }) }));

afterEach(() => {
  cleanup();
  h.front = false;
});

const right = () => document.querySelector('[data-start-slot]') as HTMLElement | null;
/** Said on the page once, and announced once. */
const once = (words: RegExp) => expect(screen.getAllByText(words)).toHaveLength(1);
const oneAlert = () => expect(screen.getAllByRole('alert')).toHaveLength(1);

describe('To-dos', () => {
  const show = (state: Record<string, unknown>, canEdit = true) => {
    h.todos = { todos: null, savedAt: null, failed: false, reload: vi.fn(async () => {}), setDone: vi.fn(), ...state };
    const targets = [{ id: 'g1', title: 'Rooftop Session', date: '2099-01-05' }] as never;
    render(<BandTodosView onBack={() => {}} bandId="b1" userId="me" canEdit={canEdit} askWho="Ask Leo M." onOpenEvent={() => {}} onOpenLists={() => {}} people={[]} targets={targets} />);
    return h.todos;
  };

  it('none yet: the sentence and Add to-do, once on the page', () => {
    show({ todos: [] });
    expect(right()).toHaveTextContent('Nothing to do yet');
    expect(right()).toHaveTextContent('Write what a gig still needs');
    expect(within(right()!).getByRole('button', { name: 'Add to-do' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Add to-do' })).toHaveLength(1);
    once(/Nothing to do yet/);
    once(/Write what a gig still needs/);
  });

  it('none yet, for who can’t add: the sentence alone', () => {
    show({ todos: [] }, false);
    expect(right()).toHaveTextContent('The admins write it');
    expect(screen.queryByRole('button', { name: 'Add to-do' })).toBeNull();
  });

  it('not loaded: what the list says, with its retry', () => {
    const state = show({ failed: true });
    expect(right()).toHaveTextContent('Couldn’t load the to-dos');
    expect(right()).not.toHaveTextContent('Nothing to do yet');
    fireEvent.click(within(right()!).getByRole('button', { name: 'Try again' }));
    expect(state.reload).toHaveBeenCalled();
    once(/Couldn’t load the to-dos/);
    oneAlert();
  });

  it('still loading: no claim', () => {
    show({});
    expect(right()).toBeNull();
  });
});

describe('Riders & stage', () => {
  const show = (answer: unknown) => {
    h.riders = answer;
    render(<RidersView onBack={() => {}} band={{ id: 'b1', name: 'Velvet Static', members: [] } as never} isAdmin userId="me" askWho="Ask Leo M." onNewGig={() => {}} />);
  };

  it('no gigs: said on the right; the band rider stays in the list, once', async () => {
    show(Promise.resolve({ data: [], error: null }));
    await waitFor(() => expect(right()).toHaveTextContent('No gigs coming up'));
    expect(right()).toHaveTextContent('Each gig gets its own rider');
    once(/No gigs coming up/);
    once(/Each gig gets its own rider/);
    fireEvent.click(screen.getByRole('button', { name: /Band rider/ }));
    expect(await screen.findByText('the band rider')).toBeTruthy();
  });

  it('not loaded: said on the right only, with its retry', async () => {
    show(Promise.resolve({ data: [], error: new Error('x') }));
    await waitFor(() => expect(right()).toHaveTextContent('Couldn’t load the riders'));
    expect(right()).not.toHaveTextContent('No gigs coming up');
    expect(within(right()!).getByRole('button', { name: 'Try again' })).toBeTruthy();
    once(/Couldn’t load the riders/);
    oneAlert();
  });

  it('still loading: no claim', () => {
    show(new Promise(() => {}));
    expect(right()).toBeNull();
  });
});

describe('Sub gigs', () => {
  const none = { gigs: [], bands: [] };
  const show = (props: Partial<React.ComponentProps<typeof DeputyGigsBeside>>) =>
    render(<DeputyGigsBeside notices={null} data={null} error={false} onRetry={() => {}} onChanged={() => {}} onBack={() => {}} {...props} />);

  it('no requests: a calm sentence, nothing to press', () => {
    show({ data: none as never });
    expect(right()).toHaveTextContent('No requests right now.');
    expect(within(right()!).queryByRole('button')).toBeNull();
    once(/No requests right now\./);
  });

  it('no requests, a gig or a chat in front: the list says it', () => {
    h.front = true;
    show({ data: none as never });
    expect(right()).toBeNull();
    once(/No requests right now\./);
  });

  it('not loaded: what the list says, with its retry', () => {
    const onRetry = vi.fn();
    show({ error: true, onRetry });
    expect(right()).toHaveTextContent('Couldn’t load your sub gigs');
    expect(right()).not.toHaveTextContent('No requests right now.');
    fireEvent.click(within(right()!).getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
    once(/Couldn’t load your sub gigs/);
    oneAlert();
  });

  it('still loading: no claim', () => {
    show({});
    expect(right()).toBeNull();
  });
});

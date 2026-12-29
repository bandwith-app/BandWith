/** N2: one page that can't be drawn took the whole app down. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const report = vi.hoisted(() => vi.fn());
vi.mock('@/lib/crashReports', () => ({ reportClientError: report }));

import { ErrorBoundary } from '../ErrorBoundary';
import { guardLayer } from '../LayerBoundary';

let broken = false;
const Quote = guardLayer(({ name }: { name: string; onClose: () => void }) => {
  if (broken) throw new Error('a bad row');
  return <p>{name}</p>;
});
const expected = (e: ErrorEvent) => e.preventDefault();
beforeEach(() => {
  window.addEventListener('error', expected);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  window.removeEventListener('error', expected);
  vi.restoreAllMocks();
  report.mockClear();
  broken = false;
});
const app = (onClose = vi.fn()) => (
  <ErrorBoundary fallback="app">
    <nav>Home</nav>
    <Quote name="Harbor Lights" onClose={onClose} />
  </ErrorBoundary>
);

describe('a large layer that breaks', () => {
  it('only it says so, the rest stays; it is reported; Try again draws it', () => {
    broken = true;
    render(app());
    expect(screen.getByText('Home')).toBeTruthy();
    expect(screen.getByText('Something went wrong')).toBeTruthy();
    expect(document.querySelector('[data-bw-app-stopped]')).toBeNull();
    expect(report).toHaveBeenCalledWith('render', expect.any(Error));
    broken = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('Harbor Lights')).toBeTruthy();
  });

  it('Go back is its own close', () => {
    broken = true;
    const onClose = vi.fn();
    render(app(onClose));
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

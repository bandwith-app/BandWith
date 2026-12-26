import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { Metric } from '../Metric';

afterEach(cleanup);

// 2.0 browser tests, iPad: the card's button was read "ACTIVE QUOTES ACTIVE QUOTES: 3 ACTIVE QUOTES".
describe('a dot card that opens a page', () => {
  it('says what it counts and how many, once', () => {
    render(<Metric label="ACTIVE QUOTES" value={3} fill={0.3} onClick={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'ACTIVE QUOTES: 3' })).toBeInTheDocument();
  });
});

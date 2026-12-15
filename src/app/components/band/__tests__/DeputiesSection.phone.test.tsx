import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// Audit 12-15 D-19: the Add sub form showed an Italian phone number as its
// example to a US band. US English shows a New Jersey number.

const list = vi.fn();
const unlink = vi.fn();
const revoke = vi.fn();
const getOne = vi.fn();
vi.mock('@/lib/services/deputies', () => ({
  listDeputies: (...a: unknown[]) => list(...a),
  getDeputy: (...a: unknown[]) => getOne(...a),
  unlinkDeputy: (...a: unknown[]) => unlink(...a),
  revokeDeputyLinks: (...a: unknown[]) => revoke(...a),
  saveDeputy: vi.fn(),
  deleteDeputy: vi.fn(),
  deputiesUnavailable: () => false,
}));

import { DeputiesSection } from '../DeputiesSection';

const base = { band_id: 'b1', instrument: 'bass', phone: '+1 212 555 0100', email: null, notes: null, default_fee: null };

describe('DeputiesSection: the phone example (D-19)', () => {
  it('is a US number in English', async () => {
    list.mockResolvedValue({ data: [], error: null });
    render(<DeputiesSection bandId="b1" />);
    fireEvent.click((await screen.findAllByRole('button', { name: /Add sub/ }))[0]);
    const phone = await screen.findByPlaceholderText('(201) 555-0142');
    expect(phone).toBeTruthy();
    expect(screen.queryByPlaceholderText(/\+39/)).toBeNull();
  });
});

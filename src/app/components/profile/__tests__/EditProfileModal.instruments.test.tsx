import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// UX audit 12-15, E-8: Edit profile keeps every instrument onboarding saved
// (several, plus free text), and says who sees the phone.
const profile = { id: 'me', full_name: 'Mike Rivera', phone: '', instrument: 'guitar, vocals, Accordion', bio: '' };
const update = vi.fn((_row: Record<string, unknown>) => ({ eq: () => ({ select: async () => ({ data: [{ id: 'me' }], error: null }) }) }));

vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'me', email: 'mike@example.com' }, profile, refreshProfile: vi.fn(async () => {}) }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => ({ update }) }, isDemoMode: false }));
vi.mock('@/lib/avatarUpload', () => ({ uploadAvatar: vi.fn() }));

import { EditProfileModal, instrumentParts } from '@/app/components/profile/EditProfileModal';

beforeEach(() => update.mockClear());

describe('Edit profile: instruments and phone (E-8)', () => {
  it('reads every stored instrument: known ones as chips, free text kept as typed', () => {
    expect(instrumentParts('guitar, vocals, Accordion')).toEqual(['Guitar', 'Vocals', 'Accordion']);
    expect(instrumentParts('Keyboard,keys, saxophone')).toEqual(['Keys', 'Sax']);
  });

  it('one more tap adds an instrument instead of replacing them, and Other… adds free text', async () => {
    render(<EditProfileModal isOpen onClose={() => {}} />);
    expect(screen.getByRole('button', { name: /Guitar/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /Vocals/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Remove Accordion' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Bass/ }));
    fireEvent.click(screen.getByRole('button', { name: /Other…/ }));
    fireEvent.change(screen.getByPlaceholderText('Enter instrument…'), { target: { value: 'Banjo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    fireEvent.click(screen.getByRole('button', { name: /Save/ }));
    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(update.mock.calls[0][0].instrument).toBe('Guitar, Vocals, Accordion, Bass, Banjo');
  });

  it('the phone says the bands see it, with a US example', () => {
    render(<EditProfileModal isOpen onClose={() => {}} />);
    expect(screen.getByText('Your bands see your phone and bio.')).toBeTruthy();
    expect(screen.getByPlaceholderText('(201) 555-0123')).toBeTruthy();
  });
});

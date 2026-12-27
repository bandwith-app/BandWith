/** 2.0, one system: a contract's main way out is at the bottom, as a quote's and Final balance's: Send, and who receives it. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/lib/offline/useOnline', () => ({ useOnline: () => true }));
vi.mock('@/lib/nativeFiles', () => ({ shareFile: vi.fn(), openFile: vi.fn(), openExternal: vi.fn() }));
import { ContractSendSheet } from '../ContractSendSheet';

afterEach(cleanup);
const contract = { id: 'c-1', band_id: 'b-1', title: 'Wedding agreement', type: 'contract', status: 'draft' as const, client_name: 'Emma Parker', client_email: 'emma@example.com', created_at: '2026-11-01T10:00:00Z' };
const emailContract = vi.fn(async () => ({ ok: true }));
const show = (over = {}) =>
  render(
    <ContractSendSheet contract={{ ...contract, ...over }} bandName="Velvet Static" onClose={() => {}} makePdf={vi.fn()} checkSend={async () => 'ok'} markSent={async () => null}
      contractLink={async () => ({ data: 'https://example.com/c', error: null })} emailContract={emailContract} />,
  );
const bar = () => document.querySelector<HTMLElement>('[data-bottom-action]')!;

describe('ContractSendSheet: the main way out', () => {
  it('Send at the bottom with the address beside it; the other ways are outlined, in the page', async () => {
    show();
    const send = await screen.findByRole('button', { name: 'Send by email' });
    expect(bar().contains(send)).toBe(true);
    expect(bar().textContent).toBe('By email to emma@example.comSend');
    expect([...document.querySelectorAll('button[data-variant="primary"]')]).toEqual([send]);
    expect(screen.queryByRole('button', { name: 'Email' })).toBeNull();
    for (const way of ['WhatsApp', 'Copy link']) expect(screen.getByRole('button', { name: way }).dataset.variant).toBe('outline');
    fireEvent.click(send);
    await waitFor(() => expect(emailContract).toHaveBeenCalledTimes(1));
    expect((emailContract.mock.calls[0] as unknown[])[1]).toBe('emma@example.com');
  });

  it('the address changed in the page: the button follows it; with none, it says what is missing', async () => {
    show({ client_email: null });
    await screen.findByRole('button', { name: 'Send by email' });
    expect(bar().textContent).toContain('Enter the client email address.');
    emailContract.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Send by email' }));
    await screen.findByRole('alert');
    expect(emailContract).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Client email'), { target: { value: 'office@example.com' } });
    expect(bar().textContent).toContain('By email to office@example.com');
  });
});

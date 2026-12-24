/** Case 13 (offline, Dec 24): sending a contract needs internet, and the screen says so before the tap. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const net = vi.hoisted(() => ({ online: false }));
vi.mock('@/lib/offline/useOnline', () => ({ useOnline: () => net.online }));
vi.mock('@/lib/nativeFiles', () => ({ shareFile: vi.fn(), openFile: vi.fn(), openExternal: vi.fn() }));
import { ContractSendSheet } from '../ContractSendSheet';

afterEach(cleanup);
const contract = { id: 'c-1', band_id: 'b-1', title: 'Wedding agreement', type: 'contract', status: 'draft' as const, client_name: 'Emma Parker', client_email: 'emma@example.com', created_at: '2026-11-01T10:00:00Z' };
const show = () => render(<ContractSendSheet contract={contract} bandName="Velvet Static" onClose={() => {}} makePdf={vi.fn()} checkSend={async () => 'ok'} markSent={async () => null} />);

describe('ContractSendSheet with no signal', () => {
  it('says why, and no way of sending can be tapped', async () => {
    net.online = false;
    show();
    expect((await screen.findByTestId('contract-send-offline')).textContent).toContain('Sending needs internet');
    expect((screen.getByRole('button', { name: 'WhatsApp' }) as HTMLButtonElement).disabled).toBe(true);
  });
  it('online: nothing changes', async () => {
    net.online = true;
    show();
    expect((await screen.findByRole('button', { name: 'WhatsApp' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByTestId('contract-send-offline')).toBeNull();
  });
});

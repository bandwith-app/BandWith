/**
 * 12-20 block 6 review L1: an address typed half-way (not valid) never goes
 * into the PDF or the message sent by WhatsApp: the contract's own address does.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('@/lib/nativeFiles', () => ({
  shareFile: vi.fn(async () => 'downloaded'),
  openFile: vi.fn(async () => 'downloaded'),
  openExternal: vi.fn(async () => undefined),
}));

import { ContractSendSheet } from '../ContractSendSheet';
import { openExternal } from '@/lib/nativeFiles';

vi.setConfig({ testTimeout: 30000 });
afterEach(cleanup);

const contract = {
  id: 'c-1',
  band_id: 'b-1',
  title: 'Wedding agreement',
  type: 'contract',
  status: 'draft' as const,
  client_name: 'Emma Parker',
  client_email: 'emma@example.com',
  event_name: 'Hudson Valley Wedding',
  event_date: '2026-11-21',
  created_at: '2026-11-01T10:00:00Z',
};

describe('ContractSendSheet · L1', () => {
  it('WhatsApp with a half-typed email: the PDF keeps the contract\'s address', async () => {
    window.open = vi.fn(() => null) as unknown as typeof window.open;
    const makePdf = vi.fn(async () => new Blob(['%PDF'], { type: 'application/pdf' }));
    render(
      <ContractSendSheet
        contract={contract}
        bandName="Velvet Static"
        onClose={() => {}}
        makePdf={makePdf}
        checkSend={async () => 'ok'}
        markSent={async () => null}
      />,
    );
    fireEvent.change(await screen.findByLabelText('Client email'), { target: { value: 'emma@' } });
    fireEvent.click(screen.getByRole('button', { name: 'WhatsApp' }));
    await waitFor(() => expect(makePdf).toHaveBeenCalled());
    expect((makePdf.mock.calls[0] as unknown[])[0]).toMatchObject({ client_email: 'emma@example.com' });
    // WhatsApp on a computer opened, with the message.
    await waitFor(() => expect(openExternal).toHaveBeenCalled());
  });
});

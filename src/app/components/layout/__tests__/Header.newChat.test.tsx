import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { Header } from '../Header';

/** Walk 11, K4: a gig opened beside the chat list has the lime button; "New chat" is outlined there, lime on its own. */
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ profile: { full_name: 'Lea Moretti' } }) }));
afterEach(cleanup);

const band = { id: 'b1', name: 'Velvet Static', role: 'ADMIN' } as never;
const newChat = (pageBeside?: boolean) =>
  render(
    <Header activeTab="Chat" selectedBand={band} bands={[band]} onOpenBandSwitcher={() => {}} filteredEventsCount={0} totalEventsCount={0} pageBeside={pageBeside}
      eventView="calendar" setEventView={() => {}} onCreateEvent={() => {}} onOpenIdentity={() => {}} unreadCount={0} isHidden={false} />,
  ).container.querySelector('[data-new-chat]')!;

it('New chat is outlined only while a page with its own action is open beside the list', () => {
  expect(newChat().className).toMatch(/\bbg-accent\b/);
  cleanup();
  const beside = newChat(true);
  expect(beside.className).not.toMatch(/\bbg-accent\b/);
  expect(beside.className).toMatch(/\bborder/);
});

// APK → Google Play (docs/plans/apk-to-play.md): the farewell takeover of the
// last sideloaded APK. Step 1 sends to Google Play; once the Play app is on
// the phone (seen on resume) step 2 offers to remove this old version, but
// only when nothing made on this device is still waiting to be sent.
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, act } from '@testing-library/react';

const fw = vi.hoisted(() => ({
  build: true,
  installed: false,
  pending: { changes: 0, messages: 0, edits: 0, drafts: 0 },
  afterSend: null as null | { changes: number; messages: number; edits: number; drafts: number },
  resume: [] as (() => void)[],
  openPlayListing: vi.fn(async () => {}),
  openPlayApp: vi.fn(async () => true),
  removeThisApp: vi.fn(async () => true),
  sendPending: vi.fn(),
}));

vi.mock('@/lib/apkFarewell', async (orig) => {
  const actual = await orig<typeof import('@/lib/apkFarewell')>();
  return {
    ...actual,
    isApkFarewellBuild: () => fw.build,
    playAppInstalled: async () => fw.installed,
    countPending: async () => ({ ...fw.pending }),
    sendPending: async (...args: unknown[]) => {
      fw.sendPending(...args);
      if (fw.afterSend) fw.pending = fw.afterSend;
      return { ...fw.pending };
    },
    openPlayListing: () => fw.openPlayListing(),
    openPlayApp: () => fw.openPlayApp(),
    removeThisApp: () => fw.removeThisApp(),
  };
});
vi.mock('@/lib/appResume', () => ({
  onAppResume: (cb: () => void) => {
    fw.resume.push(cb);
    return () => {
      fw.resume = fw.resume.filter((c) => c !== cb);
    };
  },
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, isAuthenticated: true, signOut: vi.fn() }) }));
vi.mock('@/lib/minVersion', () => ({ useMinVersion: () => ({ status: 'blocked', platform: 'android', info: { minVersion: '1.0.30', latestVersion: null, storeUrl: null } }) }));

import { ApkFarewell } from '../ApkFarewell';
import { UpdateRequired } from '../UpdateRequired';

const resume = async () => {
  await act(async () => {
    fw.resume.forEach((cb) => cb());
  });
};

beforeEach(() => {
  fw.build = true;
  fw.installed = false;
  fw.pending = { changes: 0, messages: 0, edits: 0, drafts: 0 };
  fw.afterSend = null;
  fw.resume = [];
  vi.clearAllMocks();
  document.body.innerHTML = '<div id="root"></div>';
});
afterEach(cleanup);

describe('ApkFarewell', () => {
  it('shows nothing outside the farewell APK (Play build, iOS, web)', () => {
    fw.build = false;
    render(<ApkFarewell />);
    expect(screen.queryByTestId('apk-farewell')).toBeNull();
  });

  it('step 1: BandWith is now on Google Play, the button opens the Play listing', async () => {
    render(<ApkFarewell />);
    expect(await screen.findByText('BandWith is now on Google Play')).toBeTruthy();
    expect(document.getElementById('root')?.hasAttribute('inert')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Download: Get it on Google Play' }));
    expect(fw.openPlayListing).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Remove the old version' })).toBeNull();
  });

  it('step 2 on resume: the Play app is there and nothing waits → remove or open the new app', async () => {
    render(<ApkFarewell />);
    await screen.findByText('BandWith is now on Google Play');
    fw.installed = true;
    await resume();
    expect(await screen.findByText('Done! Remove the old version')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove the old version' }));
    expect(fw.removeThisApp).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Open the new BandWith' }));
    expect(fw.openPlayApp).toHaveBeenCalled();
  });

  it('never offers removal while changes still wait; Send now sends them first', async () => {
    fw.installed = true;
    fw.pending = { changes: 2, messages: 1, edits: 0, drafts: 0 };
    render(<ApkFarewell />);
    expect(await screen.findByText('Almost done: 3 changes still on this device')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove the old version' })).toBeNull();
    fw.afterSend = { changes: 0, messages: 0, edits: 0, drafts: 0 };
    fireEvent.click(screen.getByRole('button', { name: 'Send now' }));
    expect(await screen.findByText('Done! Remove the old version')).toBeTruthy();
    expect(fw.sendPending).toHaveBeenCalledWith('u1');
  });

  it('waits while Stage / Live is on screen', async () => {
    const stage = document.createElement('div');
    stage.className = 'bw-stage';
    document.body.appendChild(stage);
    render(<ApkFarewell />);
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByTestId('apk-farewell')).toBeNull();
    expect(document.getElementById('root')?.hasAttribute('inert')).toBe(false);
  });

  it('the Update screen steps aside in the farewell APK (its update would be this same APK)', async () => {
    render(<UpdateRequired />);
    await waitFor(() => expect(screen.queryByTestId('update-required')).toBeNull());
    fw.build = false;
    cleanup();
    document.body.innerHTML = '<div id="root"></div>';
    render(<UpdateRequired />);
    expect(await screen.findByTestId('update-required')).toBeTruthy();
  });
});
